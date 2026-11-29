import logging
import os
import hmac
import re
import time
import uuid
from datetime import datetime, timedelta
from schemas import agora_local
from typing import Literal, Optional

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

load_dotenv()
logging.basicConfig(level=logging.INFO, format="%(levelname)s:     %(name)s: %(message)s")
os.environ.setdefault("TZ", "America/Sao_Paulo")  # horas gravadas sem fuso = hora local da equipe
if hasattr(time, "tzset"):
    time.tzset()

from acs import MeuDia  # noqa: E402
from acs import meu_dia as calcular_meu_dia  # noqa: E402
from comparacao import comparar_visitas  # noqa: E402
from ia import NAO_INFORMADO, AudioInvalido, estruturar_relato, normalizar_ficha, remover_identificadores, transcricao_local  # noqa: E402
from schemas import (  # noqa: E402
    VisitaEdicao,
    ContextoMunicipal,
    ORDEM_PRIORIDADE,
    ItemBuscaAtiva,
    MicroareaRadar,
    Paciente,
    PacienteNovo,
    Prioridade,
    RegistroAudio,
    RevisaoLog,
    Status,
    Tarefa,
    TarefaUpdate,
    ValidacaoInput,
    VisitaFila,
    VisitaRegistro,
)
from seguranca import (  # noqa: E402
    COOKIE,
    HEADER_CSRF,
    Usuario,
    abrir_sessao,
    auditar,
    conferir_senha,
    contas,
    exigir,
    gerar_hash,
    fechar_sessao,
    limite_login,
    limite_visitas,
    login_obrigatorio,
    sessoes,
)
from observatorio import UFS, ObservatorioIndisponivel, contexto_visita, dados_municipio, municipios, resumo_territorio  # noqa: E402
from sinais import normalizar, calcular_prioridade, detectar_sinais  # noqa: E402
from decisoes import sugerir_decisoes  # noqa: E402
from storage import db_lock, load_db, save_db  # noqa: E402
from territorio import busca_ativa as calcular_busca_ativa  # noqa: E402
from territorio import radar as calcular_radar  # noqa: E402
from territorio import mapa_calor as calcular_mapa_calor  # noqa: E402
from territorio import COORDENADAS as COORDENADAS_MICROAREAS  # noqa: E402
from whatsapp import router as whatsapp_router  # noqa: E402

MAX_AUDIO_BYTES = 10 * 1024 * 1024
MAX_RELATO_CHARS = 5000
MIMES_AUDIO = {"audio/webm", "audio/ogg", "audio/mpeg", "audio/mp4", "audio/wav", "audio/x-wav", "audio/aac", "audio/flac", "audio/x-m4a", "audio/m4a", "audio/mp3", "audio/x-flac", "audio/3gpp", "audio/amr"}
qualquer_perfil = exigir("acs", "ubs")
contas()  # falha ao iniciar se USUARIOS estiver mal formatado

app = FastAPI(title="Copiloto de Visita Domiciliar ACS")

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(","),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH"],
    allow_headers=["Content-Type", HEADER_CSRF],
)
app.include_router(whatsapp_router)


@app.middleware("http")
async def tunel_so_webhook_sem_login(request: Request, call_next):
    """Pelo túnel do cloudflared (cabeçalho Cf-Connecting-Ip) e sem USUARIOS, só o webhook do WhatsApp fica aberto (o simulador exige a rede local)."""
    if "cf-connecting-ip" in request.headers and not login_obrigatorio() and request.url.path != "/whatsapp/webhook":
        return JSONResponse({"detail": "Acesso pelo túnel exige login (defina USUARIOS no .env)"}, status_code=403)
    return await call_next(request)


def _agora() -> str:
    return agora_local().isoformat(timespec="seconds")


REGISTRO_OFFLINE_MAX_DIAS = 30


def _data_registro(registrada_em: Optional[str]) -> str:
    if not registrada_em:
        return _agora()
    try:
        dt = datetime.fromisoformat(registrada_em.strip().replace("Z", "+00:00"))
    except ValueError as e:
        raise HTTPException(422, "registrada_em inválida") from e
    if dt.tzinfo is not None:
        dt = dt.astimezone().replace(tzinfo=None)
    agora = agora_local()
    if dt > agora + timedelta(minutes=5) or dt < agora - timedelta(days=REGISTRO_OFFLINE_MAX_DIAS):
        raise HTTPException(422, f"registrada_em deve estar nos últimos {REGISTRO_OFFLINE_MAX_DIAS} dias")
    return dt.isoformat(timespec="seconds")


def _visita_por_id_local(db: dict, paciente_id: str, id_local: Optional[str]) -> Optional[dict]:
    if not id_local:
        return None
    v = next((v for v in db["visitas"] if v.get("id_local") == id_local), None)
    if v is not None and v["paciente_id"] != paciente_id:
        raise HTTPException(409, "id_local já usado para outro paciente")
    return v


def _get_paciente(db: dict, paciente_id: str) -> Paciente:
    for p in db["pacientes"]:
        if p["id"] == paciente_id:
            return Paciente(**p)
    raise HTTPException(404, "Paciente não encontrado")


def _visitas_do_paciente(db: dict, paciente_id: str) -> list[VisitaRegistro]:
    visitas = [VisitaRegistro(**v) for v in db["visitas"] if v["paciente_id"] == paciente_id]
    return sorted(visitas, key=lambda v: v.data, reverse=True)


def _com_decisoes(db: dict, visita: VisitaRegistro | dict) -> VisitaRegistro:
    v = visita if isinstance(visita, VisitaRegistro) else VisitaRegistro(**visita)
    paciente = next((Paciente(**p) for p in db["pacientes"] if p["id"] == v.paciente_id), None)
    return v.model_copy(update={"decisoes_sugeridas": sugerir_decisoes(v, paciente)})


def _index_visita(db: dict, visita_id: str) -> int:
    for i, v in enumerate(db["visitas"]):
        if v["id"] == visita_id:
            return i
    raise HTTPException(404, "Visita não encontrada")


class Sessao(BaseModel):
    login_obrigatorio: bool
    usuario: Optional[Usuario]


class LoginInput(BaseModel):
    login: str
    senha: str


_HASH_FALSO = "scrypt$" + "00" * 16 + "$" + "00" * 64


@app.get("/sessao", response_model=Sessao)
def sessao_atual(request: Request):
    return Sessao(login_obrigatorio=login_obrigatorio(), usuario=sessoes.obter(request.cookies.get(COOKIE, "")))


@app.post("/login", response_model=Usuario)
def login(body: LoginInput, request: Request, response: Response):
    if not login_obrigatorio():
        raise HTTPException(400, "Nenhum usuário cadastrado ainda: crie um cadastro ou entre no modo demo")
    limite_login.registrar(f"{request.client.host if request.client else '?'}:{body.login}")
    conta = contas().get(body.login)
    senha_ok = conferir_senha(body.senha, conta.senha_hash if conta else _HASH_FALSO)
    if not conta or not senha_ok:
        auditar(None, "login_falhou", body.login)
        raise HTTPException(401, "Usuário ou senha inválidos")
    abrir_sessao(response, conta.usuario)
    auditar(conta.usuario, "login")
    return conta.usuario


class CadastroInput(BaseModel):
    nome: str = Field(min_length=3, max_length=80)
    login: str = Field(min_length=3, max_length=40, pattern=r"^[A-Za-z0-9._-]+$")
    papel: Literal["acs", "ubs"]
    microarea: Optional[str] = None
    senha: str = Field(min_length=8, max_length=128)
    codigo: Optional[str] = None


@app.get("/microareas", response_model=list[str])
def listar_microareas():
    return list(COORDENADAS_MICROAREAS)


@app.post("/cadastro", response_model=Usuario, status_code=201)
def cadastrar(body: CadastroInput, request: Request, response: Response):
    """Cadastro do ACS ou da equipe da UBS. A UBS sempre exige CODIGO_CADASTRO_UBS; o ACS exige CODIGO_CADASTRO quando definido."""
    limite_login.registrar(f"{request.client.host if request.client else '?'}:cadastro")
    if body.papel == "ubs":
        codigo = os.getenv("CODIGO_CADASTRO_UBS", "")
        if not codigo or not hmac.compare_digest(body.codigo or "", codigo):
            raise HTTPException(403, "Cadastro da equipe UBS exige o código da equipe (CODIGO_CADASTRO_UBS)")
    else:
        codigo = os.getenv("CODIGO_CADASTRO", "")
        if codigo and not hmac.compare_digest(body.codigo or "", codigo):
            raise HTTPException(403, "Código da unidade inválido")
    if body.papel == "acs" and body.microarea not in COORDENADAS_MICROAREAS:
        raise HTTPException(422, "Escolha a microárea do ACS")
    usuario = Usuario(nome=body.nome.strip(), papel=body.papel, login=body.login.lower(),
                      microarea=body.microarea if body.papel == "acs" else None)
    with db_lock:
        if usuario.login in contas():
            raise HTTPException(409, "Este usuário já existe")
        db = load_db()
        db.setdefault("usuarios", []).append({"login": usuario.login, "usuario": usuario.model_dump(), "senha_hash": gerar_hash(body.senha)})
        save_db(db)
    abrir_sessao(response, usuario)
    auditar(usuario, "cadastro")
    return usuario


@app.post("/logout", status_code=204)
def logout(request: Request, response: Response):
    auditar(sessoes.obter(request.cookies.get(COOKIE, "")), "logout")
    fechar_sessao(request, response)


@app.get("/pacientes", response_model=list[Paciente], dependencies=[Depends(qualquer_perfil)])
def listar_pacientes():
    return load_db()["pacientes"]


def _grupo(condicoes: list[str], gestante: bool) -> str:
    texto = normalizar(" ".join(condicoes))
    if gestante or any(t in texto for t in ("gestan", "gravid", "gestacao", "pre-natal")):
        return "gestante"
    if "acamad" in texto:
        return "idoso_acamado"
    return "cronico" if condicoes else "geral"


@app.post("/pacientes", response_model=Paciente, status_code=201)
def cadastrar_paciente(body: PacienteNovo, usuario: Optional[Usuario] = Depends(qualquer_perfil)):
    condicoes = [c.strip() for c in body.condicoes if c.strip()]
    if body.gestante and _grupo(condicoes, False) != "gestante":
        condicoes.append("gestante")
    paciente = Paciente(
        id=f"p-{uuid.uuid4().hex[:8]}",
        nome_ficticio=" ".join(body.nome.split()),
        idade=body.idade,
        grupo=_grupo(condicoes, body.gestante),
        condicoes=condicoes,
        microarea=body.microarea,
        endereco=body.endereco.strip() or None,
    )
    with db_lock:
        db = load_db()
        db["pacientes"].append(paciente.model_dump())
        save_db(db)
    auditar(usuario, "cadastrar_paciente", paciente.id)
    return paciente


@app.get("/pacientes/{paciente_id}/visitas", response_model=list[VisitaRegistro])
def listar_visitas_paciente(paciente_id: str, usuario: Optional[Usuario] = Depends(qualquer_perfil)):
    db = load_db()
    _get_paciente(db, paciente_id)
    auditar(usuario, "ver_historico", paciente_id)
    return _visitas_do_paciente(db, paciente_id)


@app.get("/fila-ubs", response_model=list[VisitaFila])
def fila_ubs(
    prioridade: Optional[Prioridade] = None,
    status: Optional[Status] = None,
    canal: Optional[str] = None,
    usuario: Optional[Usuario] = Depends(qualquer_perfil),
):
    db = load_db()
    auditar(usuario, "ver_fila")
    nomes = {p["id"]: p["nome_ficticio"] for p in db["pacientes"]}
    ultimas: dict[str, dict] = {}
    for v in db["visitas"]:
        if canal and v.get("canal") != canal:
            continue
        atual = ultimas.get(v["paciente_id"])
        if atual is None or v["data"] > atual["data"]:
            ultimas[v["paciente_id"]] = v
    fila = [VisitaFila(**_com_decisoes(db, v).model_dump(), nome_ficticio=nomes.get(v["paciente_id"], "?")) for v in ultimas.values()]
    if prioridade:
        fila = [v for v in fila if v.prioridade == prioridade]
    if status:
        fila = [v for v in fila if v.status == status]
    fila.sort(key=lambda v: v.data, reverse=True)
    fila.sort(key=lambda v: ORDEM_PRIORIDADE[v.prioridade], reverse=True)
    return fila


def _recomparar_seguinte(db: dict, nova: VisitaRegistro) -> None:
    """Visita offline que chega depois de uma mais recente: a seguinte passa a ser comparada com ela."""
    seguintes = [v for v in _visitas_do_paciente(db, nova.paciente_id) if v.data > nova.data]
    if not seguintes:
        return
    seguinte = seguintes[-1]
    comparacao, alertas_comp = comparar_visitas(seguinte.ficha, nova)
    seguinte.comparacao = comparacao
    seguinte.alertas = [a for a in seguinte.alertas if a.origem != "comparacao"] + alertas_comp
    if seguinte.status == "pendente":
        seguinte.prioridade = calcular_prioridade(seguinte.alertas)
    db["visitas"][_index_visita(db, seguinte.id)] = seguinte.model_dump()


@app.post("/visitas", response_model=VisitaRegistro, dependencies=[Depends(limite_visitas)])
async def criar_visita(
    paciente_id: str = Form(...),
    relato_texto: Optional[str] = Form(None),
    audio: Optional[UploadFile] = File(None),
    id_local: Optional[str] = Form(None, pattern=r"^[A-Za-z0-9-]{8,64}$"),
    registrada_em: Optional[str] = Form(None),
    origem_audio: Optional[Literal["gravacao", "arquivo"]] = Form(None),
    usuario: Optional[Usuario] = Depends(qualquer_perfil),
):
    data = _data_registro(registrada_em)
    existente = _visita_por_id_local(load_db(), paciente_id, id_local)
    if existente is not None:
        return existente
    if not relato_texto and audio is None:
        raise HTTPException(422, "Envie relato_texto ou audio")
    if relato_texto and len(relato_texto) > MAX_RELATO_CHARS:
        raise HTTPException(413, f"Relato maior que {MAX_RELATO_CHARS} caracteres")
    mime = (audio.content_type or "").split(";")[0].strip().lower() if audio else None
    if audio is not None:
        if not transcricao_local() and os.getenv("ENVIAR_AUDIO_IA", "1") == "0":
            raise HTTPException(422, "Envio de áudio à IA desativado; registre o relato por texto")
        if mime not in MIMES_AUDIO:
            raise HTTPException(415, "Formato de áudio não suportado")
    db = load_db()
    paciente = _get_paciente(db, paciente_id)

    audio_bytes = await audio.read(MAX_AUDIO_BYTES + 1) if audio else None
    if audio_bytes is not None and len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(413, "Áudio maior que 10 MB")
    try:
        resultado = await run_in_threadpool(
            estruturar_relato, relato_texto, audio_bytes, mime, [paciente.nome_ficticio]
        )
    except AudioInvalido as e:
        raise HTTPException(e.status_code, e.detalhe) from e
    transcricao, ficha = resultado.texto, resultado.ficha
    registro_audio = None
    if audio is not None and audio_bytes is not None:
        nome = audio.filename or ""
        origem = origem_audio or ("arquivo" if nome and nome != "relato.webm" else "gravacao")
        extensao = re.sub(r"[^a-z0-9]", "", os.path.splitext(nome)[1].lower())[:5]
        registro_audio = RegistroAudio(
            origem=origem,
            nome_arquivo=f"arquivo.{extensao}" if origem == "arquivo" and extensao else None,
            formato=mime or "",
            tamanho_kb=max(1, round(len(audio_bytes) / 1024)),
            duracao_s=resultado.duracao_s,
            transcricao=resultado.transcricao,
            transcrito_por=resultado.transcrito_por,
        )
    usou_audio = bool(resultado.transcricao)
    origem_relato = ("audio_e_texto" if relato_texto else "audio") if usou_audio else "texto"

    alertas = detectar_sinais(transcricao, ficha, paciente)

    with db_lock:
        db = load_db()
        existente = _visita_por_id_local(db, paciente_id, id_local)
        if existente is not None:
            return _com_decisoes(db, existente)
        anterior = next((v for v in _visitas_do_paciente(db, paciente_id) if v.data <= data), None)
        comparacao, alertas_comp = comparar_visitas(ficha, anterior)
        alertas += alertas_comp
        visita = VisitaRegistro(
            id=f"v-{uuid.uuid4().hex[:8]}",
            paciente_id=paciente_id,
            data=data,
            relato_original=transcricao,
            ficha=ficha,
            alertas=alertas,
            prioridade=calcular_prioridade(alertas),
            comparacao=comparacao,
            id_local=id_local,
            recebida_em=_agora(),
            origem_relato=origem_relato,
            audio=registro_audio,
            ficha_por=resultado.estruturado_por,
        )
        db["visitas"].append(visita.model_dump())
        _recomparar_seguinte(db, visita)
        save_db(db)
    auditar(usuario, "registrar_visita", visita.id)
    return _com_decisoes(db, visita)


@app.get("/visitas/{visita_id}", response_model=VisitaRegistro)
def obter_visita(visita_id: str, usuario: Optional[Usuario] = Depends(qualquer_perfil)):
    db = load_db()
    visita = db["visitas"][_index_visita(db, visita_id)]
    auditar(usuario, "ver_visita", visita_id)
    return _com_decisoes(db, visita)


@app.patch("/visitas/{visita_id}", response_model=VisitaRegistro)
def editar_visita(visita_id: str, body: VisitaEdicao, usuario: Optional[Usuario] = Depends(qualquer_perfil)):
    with db_lock:
        db = load_db()
        i = _index_visita(db, visita_id)
        visita = VisitaRegistro(**db["visitas"][i])
        if visita.status != "pendente":
            raise HTTPException(409, "A UBS já validou esta visita; ela não pode mais ser editada")
        paciente = _get_paciente(db, visita.paciente_id)
        texto = lambda v: remover_identificadores(v.strip()) or NAO_INFORMADO
        relato = remover_identificadores(body.relato.strip())
        ficha = normalizar_ficha(visita.ficha.model_copy(update={
            "mobilidade": texto(body.mobilidade),
            "sintomas": [remover_identificadores(s.strip()) for s in body.sintomas if s.strip()],
            "adesao_medicacao": texto(body.adesao_medicacao),
            "necessidade_relatada": texto(body.necessidade_relatada),
            "proximo_acompanhamento": texto(body.proximo_acompanhamento),
            "resumo": remover_identificadores(body.resumo.strip()),
            **({} if body.informacoes_adicionais is None else {
                "informacoes_adicionais": [remover_identificadores(i.strip()) for i in body.informacoes_adicionais if i.strip()],
            }),
        }))
        alertas = detectar_sinais(relato, ficha, paciente)
        anterior = next((v for v in _visitas_do_paciente(db, visita.paciente_id) if v.data <= visita.data and v.id != visita.id), None)
        comparacao, alertas_comp = comparar_visitas(ficha, anterior)
        alertas += alertas_comp
        visita = visita.model_copy(update={
            "relato_original": relato,
            "ficha": ficha,
            "alertas": alertas,
            "prioridade": calcular_prioridade(alertas),
            "comparacao": comparacao,
            "editada_em": _agora(),
            "editada_por": usuario.nome if usuario else "ACS",
        })
        db["visitas"][i] = visita.model_dump()
        _recomparar_seguinte(db, visita)
        save_db(db)
    auditar(usuario, "editar_visita", visita_id)
    return _com_decisoes(db, visita)


IBGE = Query(None, pattern=r"^\d{7}$")


def _dados_municipio(ibge: Optional[str]) -> dict:
    try:
        return dados_municipio(ibge)
    except LookupError:
        raise HTTPException(404, "Município não encontrado")
    except ObservatorioIndisponivel as e:
        raise HTTPException(502, str(e))


@app.get("/localidades/estados")
def estados():
    return [{"sigla": s, "nome": n} for s, (_, n, _) in sorted(UFS.items(), key=lambda x: x[1][1])]


@app.get("/localidades/estados/{uf}/municipios")
def municipios_da_uf(uf: str):
    if uf not in UFS:
        raise HTTPException(404, "Estado não encontrado")
    try:
        return municipios(uf)
    except ObservatorioIndisponivel as e:
        raise HTTPException(502, str(e))


@app.get("/visitas/{visita_id}/contexto-municipal", response_model=list[ContextoMunicipal])
def contexto_municipal(visita_id: str, ibge: Optional[str] = IBGE, usuario: Optional[Usuario] = Depends(qualquer_perfil)):
    dados = _dados_municipio(ibge)
    db = load_db()
    visita = VisitaRegistro(**db["visitas"][_index_visita(db, visita_id)])
    paciente = next((Paciente(**p) for p in db["pacientes"] if p["id"] == visita.paciente_id), None)
    auditar(usuario, "ver_contexto_municipal", visita_id)
    return contexto_visita(paciente, visita.alertas, visita.relato_original, dados) if paciente else []


@app.get("/observatorio")
def observatorio(ibge: Optional[str] = IBGE, usuario: Optional[Usuario] = Depends(qualquer_perfil)):
    dados = _dados_municipio(ibge)
    db = load_db()
    auditar(usuario, "ver_observatorio")
    return resumo_territorio([Paciente(**p) for p in db["pacientes"]], [VisitaRegistro(**v) for v in db["visitas"]], dados)


@app.patch("/visitas/{visita_id}/validacao", response_model=VisitaRegistro)
def validar_visita(visita_id: str, body: ValidacaoInput, usuario: Optional[Usuario] = Depends(exigir("ubs"))):
    if usuario is not None:
        body = body.model_copy(update={"revisor": usuario.nome})
    with db_lock:
        db = load_db()
        i = _index_visita(db, visita_id)
        visita = VisitaRegistro(**db["visitas"][i])
        visita.historico_revisao.append(RevisaoLog(data=_agora(), **body.model_dump(exclude={"tarefas_acs"})))
        visita.status = body.status
        visita.prioridade = body.prioridade_final
        if not visita.confirmada_ubs_em:
            visita.confirmada_ubs_em, visita.confirmada_ubs_por = _agora(), body.revisor
        visita.ciente_acs_em = visita.ciente_acs_por = None
        db["visitas"][i] = visita.model_dump()
        for descricao in body.tarefas_acs:
            descricao = descricao.strip()
            if descricao:
                tarefa = Tarefa(
                    id=f"t-{uuid.uuid4().hex[:8]}",
                    paciente_id=visita.paciente_id,
                    visita_id=visita.id,
                    descricao=descricao,
                    criada_em=_agora(),
                    criada_por=body.revisor,
                )
                db.setdefault("tarefas", []).append(tarefa.model_dump())
        save_db(db)
    auditar(usuario, f"validar:{body.status}", visita_id)
    return _com_decisoes(db, visita)


@app.post("/visitas/{visita_id}/recebimento", response_model=VisitaRegistro)
def confirmar_recebimento(visita_id: str, usuario: Optional[Usuario] = Depends(exigir("ubs"))):
    """Recibo da UBS: um profissional confirma que viu a visita. O ACS acompanha em Meu dia."""
    with db_lock:
        db = load_db()
        i = _index_visita(db, visita_id)
        visita = VisitaRegistro(**db["visitas"][i])
        if not visita.confirmada_ubs_em:
            visita.confirmada_ubs_em, visita.confirmada_ubs_por = _agora(), usuario.nome if usuario else "Equipe UBS"
            db["visitas"][i] = visita.model_dump()
            save_db(db)
    auditar(usuario, "confirmar_recebimento", visita_id)
    return _com_decisoes(db, visita)


@app.post("/visitas/{visita_id}/ciente", response_model=VisitaRegistro)
def acs_ciente(visita_id: str, decidida_em: Optional[str] = None, usuario: Optional[Usuario] = Depends(qualquer_perfil)):
    """O ACS confirma que leu a decisão da UBS (a de `decidida_em`); a UBS vê o retorno fechado."""
    if usuario and usuario.papel != "acs":
        raise HTTPException(403, "Só o ACS confirma a leitura do retorno")
    with db_lock:
        db = load_db()
        i = _index_visita(db, visita_id)
        visita = VisitaRegistro(**db["visitas"][i])
        if visita.status == "pendente" or not visita.historico_revisao:
            raise HTTPException(409, "A UBS ainda não decidiu esta visita")
        if decidida_em and decidida_em != visita.historico_revisao[-1].data:
            raise HTTPException(409, "A UBS registrou uma decisão nova: leia antes de confirmar")
        if not visita.ciente_acs_em:
            visita.ciente_acs_em, visita.ciente_acs_por = _agora(), usuario.nome if usuario else "ACS"
            db["visitas"][i] = visita.model_dump()
            save_db(db)
    auditar(usuario, "acs_ciente", visita_id)
    return _com_decisoes(db, visita)


def _tarefas(db: dict) -> list[Tarefa]:
    return [Tarefa(**t) for t in db.get("tarefas", [])]


@app.get("/pacientes/{paciente_id}/tarefas", response_model=list[Tarefa])
def listar_tarefas(paciente_id: str, usuario: Optional[Usuario] = Depends(qualquer_perfil)):
    db = load_db()
    _get_paciente(db, paciente_id)
    auditar(usuario, "ver_tarefas", paciente_id)
    return sorted((t for t in _tarefas(db) if t.paciente_id == paciente_id), key=lambda t: t.criada_em, reverse=True)


@app.patch("/tarefas/{tarefa_id}", response_model=Tarefa)
def concluir_tarefa(tarefa_id: str, body: TarefaUpdate, usuario: Optional[Usuario] = Depends(exigir("acs"))):
    with db_lock:
        db = load_db()
        tarefas = db.get("tarefas", [])
        i = next((i for i, t in enumerate(tarefas) if t["id"] == tarefa_id), None)
        if i is None:
            raise HTTPException(404, "Tarefa não encontrada")
        tarefa = Tarefa(**tarefas[i])
        tarefa = tarefa.model_copy(
            update={
                "status": body.status,
                "observacao": body.observacao.strip() or tarefa.observacao,
                "concluida_em": _agora(),
                "concluida_por": usuario.nome if usuario else "ACS (modo demo)",
            }
        )
        tarefas[i] = tarefa.model_dump()
        save_db(db)
    auditar(usuario, f"tarefa:{body.status}", tarefa_id)
    return tarefa


@app.get("/radar", response_model=list[MicroareaRadar])
def radar(usuario: Optional[Usuario] = Depends(qualquer_perfil)):
    db = load_db()
    auditar(usuario, "ver_radar")
    return calcular_radar(
        [Paciente(**p) for p in db["pacientes"]], [VisitaRegistro(**v) for v in db["visitas"]], agora_local()
    )


@app.get("/territorio/mapa-calor")
def mapa_calor(usuario: Optional[Usuario] = Depends(qualquer_perfil)):
    db = load_db()
    auditar(usuario, "ver_mapa_calor")
    return calcular_mapa_calor([Paciente(**p) for p in db["pacientes"]], [VisitaRegistro(**v) for v in db["visitas"]])


@app.get("/meu-dia", response_model=MeuDia)
def meu_dia(microarea: Optional[str] = None, usuario: Optional[Usuario] = Depends(qualquer_perfil)):
    """Roteiro do ACS: a microárea do ACS logado, ou a escolhida (UBS e modo demo)."""
    alvo = (usuario.microarea if usuario and usuario.papel == "acs" and usuario.microarea else None) or microarea
    if alvo not in COORDENADAS_MICROAREAS:
        raise HTTPException(422, "Escolha a microárea")
    db = load_db()
    auditar(usuario, "ver_meu_dia", alvo)
    return calcular_meu_dia(
        [Paciente(**p) for p in db["pacientes"]], [VisitaRegistro(**v) for v in db["visitas"]], _tarefas(db), alvo, agora_local(),
        _acs_por_microarea(db).get(alvo, []),
    )


def _acs_por_microarea(db: dict) -> dict[str, list[str]]:
    por_area: dict[str, list[str]] = {}
    for c in db.get("usuarios", []):
        u = c.get("usuario", {})
        if u.get("papel") == "acs" and u.get("microarea"):
            por_area.setdefault(u["microarea"], []).append(u["nome"])
    return por_area


@app.get("/roteiros", response_model=list[MeuDia])
def roteiros_dos_acs(usuario: Optional[Usuario] = Depends(qualquer_perfil)):
    """Visão da UBS: a agenda do dia de cada microárea com pacientes ou ACS, cruzando o cadastro com os ACS de cada área."""
    if usuario and usuario.papel != "ubs":
        raise HTTPException(403, "Só a equipe da UBS vê os roteiros de todos os ACS")
    db = load_db()
    auditar(usuario, "ver_roteiros")
    pacientes = [Paciente(**p) for p in db["pacientes"]]
    visitas, tarefas, hoje, acs = [VisitaRegistro(**v) for v in db["visitas"]], _tarefas(db), agora_local(), _acs_por_microarea(db)
    areas = [m for m in COORDENADAS_MICROAREAS if m in acs or any(p.microarea == m for p in pacientes)]
    dias = [calcular_meu_dia(pacientes, visitas, tarefas, m, hoje, acs.get(m, [])) for m in areas]
    return sorted(dias, key=lambda d: (-d.numeros.pedidos_abertos, -len(d.roteiro), d.microarea))


@app.get("/busca-ativa", response_model=list[ItemBuscaAtiva])
def busca_ativa(usuario: Optional[Usuario] = Depends(qualquer_perfil)):
    db = load_db()
    auditar(usuario, "ver_busca_ativa")
    return calcular_busca_ativa(
        [Paciente(**p) for p in db["pacientes"]],
        [VisitaRegistro(**v) for v in db["visitas"]],
        _tarefas(db),
        agora_local(),
    )
