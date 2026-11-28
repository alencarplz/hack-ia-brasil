import os
import uuid
from datetime import datetime
from typing import Optional

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool

load_dotenv()

from comparacao import comparar_visitas  # noqa: E402
from ia import estruturar_relato  # noqa: E402
from schemas import (  # noqa: E402
    ORDEM_PRIORIDADE,
    Paciente,
    Prioridade,
    RevisaoLog,
    Status,
    ValidacaoInput,
    VisitaFila,
    VisitaRegistro,
)
from seguranca import Usuario, exigir, limite_visitas, usuario_atual  # noqa: E402
from sinais import calcular_prioridade, detectar_sinais  # noqa: E402
from storage import db_lock, load_db, save_db  # noqa: E402

MAX_AUDIO_BYTES = 10 * 1024 * 1024
MAX_RELATO_CHARS = 5000
MIMES_AUDIO = {"audio/webm", "audio/ogg", "audio/mpeg", "audio/mp4", "audio/wav", "audio/x-wav", "audio/aac", "audio/flac"}
qualquer_perfil = exigir("acs", "ubs")

app = FastAPI(title="Copiloto de Visita Domiciliar ACS")

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(","),
    allow_methods=["GET", "POST", "PATCH"],
    allow_headers=["Authorization", "Content-Type"],
)


def _agora() -> str:
    return datetime.now().isoformat(timespec="seconds")


def _get_paciente(db: dict, paciente_id: str) -> Paciente:
    for p in db["pacientes"]:
        if p["id"] == paciente_id:
            return Paciente(**p)
    raise HTTPException(404, "Paciente não encontrado")


def _visitas_do_paciente(db: dict, paciente_id: str) -> list[VisitaRegistro]:
    visitas = [VisitaRegistro(**v) for v in db["visitas"] if v["paciente_id"] == paciente_id]
    return sorted(visitas, key=lambda v: v.data, reverse=True)


def _index_visita(db: dict, visita_id: str) -> int:
    for i, v in enumerate(db["visitas"]):
        if v["id"] == visita_id:
            return i
    raise HTTPException(404, "Visita não encontrada")


@app.get("/me", response_model=Optional[Usuario])
def quem_sou(usuario: Optional[Usuario] = Depends(usuario_atual)):
    return usuario


@app.get("/pacientes", response_model=list[Paciente], dependencies=[Depends(qualquer_perfil)])
def listar_pacientes():
    return load_db()["pacientes"]


@app.get("/pacientes/{paciente_id}/visitas", response_model=list[VisitaRegistro], dependencies=[Depends(qualquer_perfil)])
def listar_visitas_paciente(paciente_id: str):
    db = load_db()
    _get_paciente(db, paciente_id)
    return _visitas_do_paciente(db, paciente_id)


@app.get("/fila-ubs", response_model=list[VisitaFila], dependencies=[Depends(qualquer_perfil)])
def fila_ubs(prioridade: Optional[Prioridade] = None, status: Optional[Status] = None):
    db = load_db()
    nomes = {p["id"]: p["nome_ficticio"] for p in db["pacientes"]}
    ultimas: dict[str, dict] = {}
    for v in db["visitas"]:
        atual = ultimas.get(v["paciente_id"])
        if atual is None or v["data"] > atual["data"]:
            ultimas[v["paciente_id"]] = v
    fila = [VisitaFila(**v, nome_ficticio=nomes.get(v["paciente_id"], "?")) for v in ultimas.values()]
    if prioridade:
        fila = [v for v in fila if v.prioridade == prioridade]
    if status:
        fila = [v for v in fila if v.status == status]
    fila.sort(key=lambda v: v.data, reverse=True)
    fila.sort(key=lambda v: ORDEM_PRIORIDADE[v.prioridade], reverse=True)
    return fila


@app.post("/visitas", response_model=VisitaRegistro, dependencies=[Depends(exigir("acs", "ubs")), Depends(limite_visitas)])
async def criar_visita(
    paciente_id: str = Form(...),
    relato_texto: Optional[str] = Form(None),
    audio: Optional[UploadFile] = File(None),
):
    if not relato_texto and audio is None:
        raise HTTPException(422, "Envie relato_texto ou audio")
    if relato_texto and len(relato_texto) > MAX_RELATO_CHARS:
        raise HTTPException(413, f"Relato maior que {MAX_RELATO_CHARS} caracteres")
    mime = (audio.content_type or "").split(";")[0].strip().lower() if audio else None
    if audio is not None and not relato_texto:
        if os.getenv("ENVIAR_AUDIO_IA", "1") == "0":
            raise HTTPException(422, "Envio de áudio à IA desativado; registre o relato por texto")
        if mime not in MIMES_AUDIO:
            raise HTTPException(415, "Formato de áudio não suportado")
    db = load_db()
    paciente = _get_paciente(db, paciente_id)

    audio_bytes = await audio.read(MAX_AUDIO_BYTES + 1) if audio and not relato_texto else None
    if audio_bytes is not None and len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(413, "Áudio maior que 10 MB")
    transcricao, ficha = await run_in_threadpool(
        estruturar_relato, relato_texto, audio_bytes, mime, [paciente.nome_ficticio]
    )

    alertas = detectar_sinais(transcricao, ficha, paciente)

    with db_lock:
        db = load_db()
        anterior = next(iter(_visitas_do_paciente(db, paciente_id)), None)
        comparacao, alertas_comp = comparar_visitas(ficha, anterior)
        alertas += alertas_comp
        visita = VisitaRegistro(
            id=f"v-{uuid.uuid4().hex[:8]}",
            paciente_id=paciente_id,
            data=_agora(),
            relato_original=transcricao,
            ficha=ficha,
            alertas=alertas,
            prioridade=calcular_prioridade(alertas),
            comparacao=comparacao,
        )
        db["visitas"].append(visita.model_dump())
        save_db(db)
    return visita


@app.get("/visitas/{visita_id}", response_model=VisitaRegistro, dependencies=[Depends(qualquer_perfil)])
def obter_visita(visita_id: str):
    db = load_db()
    return db["visitas"][_index_visita(db, visita_id)]


@app.patch("/visitas/{visita_id}/validacao", response_model=VisitaRegistro)
def validar_visita(visita_id: str, body: ValidacaoInput, usuario: Optional[Usuario] = Depends(exigir("ubs"))):
    if usuario is not None:
        body = body.model_copy(update={"revisor": usuario.nome})
    with db_lock:
        db = load_db()
        i = _index_visita(db, visita_id)
        visita = VisitaRegistro(**db["visitas"][i])
        visita.historico_revisao.append(RevisaoLog(data=_agora(), **body.model_dump()))
        visita.status = body.status
        visita.prioridade = body.prioridade_final
        db["visitas"][i] = visita.model_dump()
        save_db(db)
    return visita
