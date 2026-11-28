"""Canal WhatsApp (Cloud API da Meta): o ACS manda áudio ou texto, escolhe o paciente numa lista e a visita
entra na fila da UBS pelo mesmo fluxo do app. Nada de dado de saúde volta para a conversa."""

import hashlib
import hmac
import json
import logging
import os
import re
import secrets
import threading
import time
from collections import OrderedDict
from typing import Iterator, Optional

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field

from ia import AudioInvalido, extrair_paciente, remover_identificadores, transcrever, transcricao_local
from registro import paciente_do_relato, registrar_visita
from schemas import Paciente, RegistroAudio
from seguranca import LimiteRequisicoes, Usuario, auditar, exigir
from sinais import normalizar
from storage import load_db

log = logging.getLogger(__name__)
router = APIRouter(prefix="/whatsapp", tags=["whatsapp"])

MAX_AUDIO_BYTES = 10 * 1024 * 1024
MAX_RELATO_CHARS = 5000
MAX_WEBHOOK_BYTES = 1024 * 1024
PENDENTE_TTL_S = 30 * 60
MAX_LINHAS_LISTA = 10
NOVO_PACIENTE = "novo"
ROTULO_NOVO_PACIENTE = "Cadastrar novo paciente"
GRUPO_LABEL = {
    "idoso_acamado": "idoso(a) acamado(a)",
    "cronico": "doença crônica",
    "gestante": "gestante",
    "vulnerabilidade_social": "vulnerabilidade social",
    "geral": "acompanhamento geral",
}
AJUDA = (
    "Olá! Envie um áudio ou um texto com o relato da visita. Em seguida eu pergunto de qual paciente é. "
    "Para desistir de um relato, envie *cancelar*."
)


LISTA_ANTIGA = object()
ESPERA_TRANSCRICAO_S = 180
SEM_RELATO = "Não há relato aguardando. Envie primeiro o áudio ou o texto da visita."


class AcsWhatsApp(BaseModel):
    numero: str
    microarea: str
    nome: str


def normalizar_numero(numero: str) -> str:
    """Só dígitos; celular brasileiro sem o 9 (como o WhatsApp às vezes entrega) ganha o 9 depois do DDD."""
    digitos = re.sub(r"\D", "", numero)
    if digitos.startswith("55") and len(digitos) == 12 and digitos[4] in "6789":
        digitos = digitos[:4] + "9" + digitos[4:]
    return digitos


def acs_cadastrados() -> dict[str, AcsWhatsApp]:
    """WHATSAPP_ACS = 'numero|microarea|nome;...' (nome opcional)."""
    acs: dict[str, AcsWhatsApp] = {}
    for item in filter(None, (i.strip() for i in os.getenv("WHATSAPP_ACS", "").split(";"))):
        partes = [p.strip() for p in item.split("|")]
        if len(partes) not in (2, 3) or not partes[0] or not partes[1]:
            raise RuntimeError("WHATSAPP_ACS mal formatado: use numero|microarea|nome separados por ';'")
        numero = normalizar_numero(partes[0])
        nome = partes[2] if len(partes) == 3 and partes[2] else f"ACS {partes[1]}"
        acs[numero] = AcsWhatsApp(numero=numero, microarea=partes[1], nome=nome)
    return acs


def assinatura_valida(corpo: bytes, cabecalho: str) -> bool:
    segredo = os.getenv("WHATSAPP_APP_SECRET", "")
    if not segredo or not cabecalho.startswith("sha256="):
        return False
    esperado = hmac.new(segredo.encode(), corpo, hashlib.sha256).hexdigest()
    return hmac.compare_digest(esperado, cabecalho.removeprefix("sha256="))


class _Conversas:
    """Relato aguardando a escolha do paciente (em memória, expira em 30 min) e ids já processados."""

    def __init__(self):
        self._lock = threading.Lock()
        self._pendentes: dict[str, tuple[float, dict]] = {}
        self._vistos: OrderedDict[str, None] = OrderedDict()
        self._transcrevendo: dict[str, int] = {}

    def transcricao(self, numero: str, iniciou: bool) -> None:
        with self._lock:
            n = self._transcrevendo.get(numero, 0) + (1 if iniciou else -1)
            self._transcrevendo[numero] = max(n, 0)

    def transcrevendo(self, numero: str) -> bool:
        with self._lock:
            return self._transcrevendo.get(numero, 0) > 0

    def nova(self, msg_id: str) -> bool:
        with self._lock:
            if not msg_id or msg_id in self._vistos:
                return False
            self._vistos[msg_id] = None
            while len(self._vistos) > 1000:
                self._vistos.popitem(last=False)
            return True

    def guardar(self, numero: str, relato: dict) -> dict:
        relato.setdefault("lista", secrets.token_hex(4))
        with self._lock:
            self._pendentes[numero] = (time.monotonic() + PENDENTE_TTL_S, relato)
        return relato

    def retirar(self, numero: str, lista: Optional[str] = None):
        """Tira o relato pendente; devolve LISTA_ANTIGA (sem tirar) se a escolha veio de outra lista."""
        agora = time.monotonic()
        with self._lock:
            expira, relato = self._pendentes.get(numero, (0.0, None))
            if relato is None or expira <= agora:
                self._pendentes.pop(numero, None)
                return None
            if lista is not None and lista != relato["lista"]:
                return LISTA_ANTIGA
            del self._pendentes[numero]
            return relato

    def devolver(self, numero: str, relato: dict) -> None:
        """Repõe o relato só se nenhum relato mais novo chegou nesse meio-tempo."""
        agora = time.monotonic()
        with self._lock:
            expira, _ = self._pendentes.get(numero, (0.0, None))
            if expira <= agora:
                self._pendentes[numero] = (agora + PENDENTE_TTL_S, relato)

    def limpar(self) -> None:
        with self._lock:
            self._pendentes.clear()
            self._vistos.clear()


conversas = _Conversas()
limite_whatsapp = LimiteRequisicoes(int(os.getenv("LIMITE_VISITAS_POR_MINUTO", "10")), 60)
limite_audio = LimiteRequisicoes(int(os.getenv("LIMITE_AUDIOS_POR_MINUTO", "10")), 60)


def _graph(caminho: str) -> str:
    return f"https://graph.facebook.com/{os.getenv('WHATSAPP_API_VERSION', 'v21.0')}/{caminho}"


def _auth() -> dict[str, str]:
    return {"Authorization": f"Bearer {os.getenv('WHATSAPP_TOKEN', '')}"}


def _enviar(numero: str, conteudo: dict) -> None:
    numero_id = os.getenv("WHATSAPP_PHONE_NUMBER_ID")
    if not numero_id or not os.getenv("WHATSAPP_TOKEN"):
        log.warning("WHATSAPP_TOKEN/WHATSAPP_PHONE_NUMBER_ID ausentes: resposta não enviada")
        return
    corpo = {"messaging_product": "whatsapp", "recipient_type": "individual", "to": numero, **conteudo}
    r = httpx.post(_graph(f"{numero_id}/messages"), headers=_auth(), json=corpo, timeout=15)
    if r.is_error:
        log.warning("WhatsApp recusou o envio (%s): %s", r.status_code, r.text[:300])


def enviar_texto(numero: str, texto: str) -> None:
    _enviar(numero, {"type": "text", "text": {"body": texto}})


def enviar_lista_pacientes(acs: AcsWhatsApp, pacientes: list[Paciente], lista: str, oferecer_novo: bool = False) -> None:
    limite = MAX_LINHAS_LISTA - int(oferecer_novo)
    linhas = [
        {
            "id": f"{lista}:{p.id}",
            "title": f"{p.id.upper()} · {p.microarea}"[:24],
            "description": f"{GRUPO_LABEL.get(p.grupo, p.grupo)}, {p.idade} anos"[:72],
        }
        for p in pacientes[:limite]
    ]
    texto = "Relato recebido. De qual paciente é?"
    if oferecer_novo:
        texto = "Há um cadastro com nome e idade parecidos. Selecione o paciente ou escolha cadastrar um novo."
        linhas.append({"id": f"{lista}:{NOVO_PACIENTE}", "title": ROTULO_NOVO_PACIENTE})
    if len(pacientes) > limite:
        texto += " Se não estiver na lista, responda com o código (ex.: P12)."
    _enviar(acs.numero, {
        "type": "interactive",
        "interactive": {
            "type": "list",
            "body": {"text": texto},
            "action": {"button": "Escolher paciente", "sections": [{"title": acs.microarea[:24], "rows": linhas}]},
        },
    })


def baixar_midia(media_id: str) -> tuple[bytes, str]:
    info = httpx.get(_graph(media_id), headers=_auth(), timeout=15)
    info.raise_for_status()
    dados = info.json()
    if int(dados.get("file_size") or 0) > MAX_AUDIO_BYTES:
        raise AudioInvalido(413, "Áudio maior que 10 MB")
    conteudo = bytearray()
    with httpx.stream("GET", dados["url"], headers=_auth(), timeout=30) as r:
        r.raise_for_status()
        for parte in r.iter_bytes():
            conteudo += parte
            if len(conteudo) > MAX_AUDIO_BYTES:
                raise AudioInvalido(413, "Áudio maior que 10 MB")
    return bytes(conteudo), (dados.get("mime_type") or "audio/ogg").split(";")[0].strip().lower()


def _pacientes_da_microarea(microarea: str) -> list[Paciente]:
    pacientes = [Paciente(**p) for p in load_db()["pacientes"] if p["microarea"] == microarea]
    return sorted(pacientes, key=lambda p: (len(p.id), p.id))


def _priorizar_pacientes(pacientes: list[Paciente], proximos: list[Paciente]) -> list[Paciente]:
    sugestoes = {p.id for p in proximos}
    return sorted(pacientes, key=lambda p: p.id not in sugestoes)


def _registrar(acs: AcsWhatsApp, paciente_id: str, lista: Optional[str] = None) -> None:
    relato = conversas.retirar(acs.numero, lista)
    esperou = False
    limite = time.monotonic() + ESPERA_TRANSCRICAO_S
    while relato is None and conversas.transcrevendo(acs.numero) and time.monotonic() < limite:
        esperou = True
        time.sleep(0.5)  # código digitado enquanto o áudio anterior ainda é transcrito
        relato = conversas.retirar(acs.numero, lista)
    if esperou and isinstance(relato, dict) and "audio" not in relato:
        conversas.devolver(acs.numero, relato)
        enviar_texto(acs.numero, "Chegou outro relato antes do áudio terminar. Envie o código de novo para o relato certo.")
        return
    if relato is None:
        enviar_texto(acs.numero, SEM_RELATO)
        return
    if relato is LISTA_ANTIGA:
        enviar_texto(acs.numero, "Essa lista é de um relato anterior. Escolha o paciente na lista mais recente.")
        return
    if paciente_id == NOVO_PACIENTE and lista is not None and "dados_novo" in relato:
        _gravar(acs, None, relato)
        return
    paciente = next((p for p in _pacientes_da_microarea(acs.microarea) if p.id == paciente_id.lower()), None)
    if paciente is None:
        conversas.devolver(acs.numero, relato)
        enviar_texto(acs.numero, "Paciente não encontrado na sua microárea. Escolha na lista ou envie o código.")
        return
    _gravar(acs, paciente, relato)


def _gravar(acs: AcsWhatsApp, paciente: Optional[Paciente], relato: dict, novo: bool = False) -> None:
    try:
        limite_whatsapp.registrar(f"wa:{acs.numero}")
    except HTTPException:
        conversas.devolver(acs.numero, relato)
        enviar_texto(acs.numero, "Muitos registros em pouco tempo. Aguarde um minuto e confirme a escolha novamente.")
        return
    if paciente is None:
        paciente, novo, _ = paciente_do_relato(relato["dados_novo"], acs.microarea, confirmar_novo=True)
        if paciente is None:
            enviar_texto(acs.numero, "O cadastro mudou desde a escolha. Envie o relato novamente.")
            return
    audio = RegistroAudio(**relato["audio"]) if relato.get("audio") else None
    visita = registrar_visita(paciente, relato["texto"], canal="whatsapp", audio=audio)
    usuario = Usuario(nome=f"{acs.nome} (WhatsApp)", papel="acs")
    if novo:
        auditar(usuario, "criar_paciente", paciente.id)
    auditar(usuario, "registrar_visita", visita.id)
    prefixo = "Paciente novo cadastrado" if novo else "Paciente"
    enviar_texto(
        acs.numero,
        f"{prefixo} {paciente.id.upper()}. Visita registrada (#{visita.id.removeprefix('v-')}). "
        "A equipe da UBS vai revisar. Você já pode apagar esta conversa.",
    )


def processar_mensagem(msg: dict) -> None:
    if not conversas.nova(msg.get("id", "")):
        return
    acs = acs_cadastrados().get(normalizar_numero(msg.get("from", "")))
    if acs is None:
        log.info("Mensagem de número não cadastrado em WHATSAPP_ACS ignorada")
        return
    tipo = msg.get("type")
    if tipo == "audio":
        conversas.transcricao(acs.numero, iniciou=True)
    try:
        if tipo == "interactive" and msg.get("interactive", {}).get("type") == "list_reply":
            lista, _, paciente_id = msg["interactive"]["list_reply"]["id"].rpartition(":")
            _registrar(acs, paciente_id, lista)
            return
        if tipo == "audio":
            relato = {"media_id": msg["audio"]["id"]}
        elif tipo == "text":
            texto = msg["text"]["body"].strip()
            if normalizar(texto).strip(" .!") in {"cancelar", "cancela"}:
                conversas.retirar(acs.numero)
                enviar_texto(acs.numero, "Relato descartado.")
                return
            if re.fullmatch(r"[pP]\d+|[pP]-[0-9a-fA-F]{8}", texto):
                _registrar(acs, texto)
                return
            if normalizar(texto).strip(" .!") in {"oi", "ola", "ajuda", "menu"}:
                enviar_texto(acs.numero, AJUDA)
                return
            if len(texto) > MAX_RELATO_CHARS:
                enviar_texto(acs.numero, f"Relato maior que {MAX_RELATO_CHARS} caracteres. Divida em partes.")
                return
            relato = {"texto": texto}
        else:
            enviar_texto(acs.numero, AJUDA)
            return
        if "media_id" in relato:
            if not transcricao_local() and os.getenv("ENVIAR_AUDIO_IA", "1") == "0":
                enviar_texto(acs.numero, "O envio de áudio está desativado. Mande o relato por texto.")
                return
            try:
                limite_audio.registrar(f"wa-audio:{acs.numero}")
            except HTTPException:
                enviar_texto(acs.numero, "Muitos áudios em pouco tempo. Aguarde um minuto e envie de novo.")
                return
            try:
                audio_bytes, mime = baixar_midia(relato["media_id"])
                texto, duracao, transcrito_por = transcrever(audio_bytes, mime)
                relato = {"texto": texto, "audio": RegistroAudio(
                    origem="gravacao", formato=mime.split(";")[0].strip(), tamanho_kb=max(1, round(len(audio_bytes) / 1024)),
                    duracao_s=duracao, transcricao=remover_identificadores(texto), transcrito_por=transcrito_por,
                ).model_dump()}
            except AudioInvalido as e:
                log.warning("Áudio do WhatsApp recusado: %s", e.detalhe)
                enviar_texto(acs.numero, f"Não consegui usar o áudio ({e.detalhe}). Envie de novo ou mande por texto.")
                return
        dados = extrair_paciente(relato["texto"])
        paciente, novo, proximos = paciente_do_relato(dados, acs.microarea)
        if paciente is not None:
            _gravar(acs, paciente, relato, novo)
            return
        if dados.nome and dados.idade is None:
            enviar_texto(acs.numero, "Se for paciente novo, diga também a idade no relato. Ou escolha o paciente na lista.")
        pacientes = _pacientes_da_microarea(acs.microarea)
        if not pacientes:
            enviar_texto(acs.numero, f"Nenhum paciente cadastrado na microárea {acs.microarea}.")
            return
        if proximos:
            relato["dados_novo"] = dados
        relato = conversas.guardar(acs.numero, relato)
        enviar_lista_pacientes(acs, _priorizar_pacientes(pacientes, proximos), relato["lista"], bool(proximos))
    except Exception:
        log.exception("Falha ao processar mensagem do WhatsApp")
        try:
            enviar_texto(acs.numero, "Não consegui registrar agora. Tente de novo em instantes.")
        except Exception:
            log.exception("Falha ao avisar o ACS")
    finally:
        if tipo == "audio":
            conversas.transcricao(acs.numero, iniciou=False)


def _mensagens(dados: dict) -> Iterator[dict]:
    for entrada in dados.get("entry", []):
        for mudanca in entrada.get("changes", []):
            if mudanca.get("field") == "messages":
                yield from mudanca.get("value", {}).get("messages", [])


def _status_com_erro(dados: dict) -> Iterator[str]:
    for entrada in dados.get("entry", []):
        for mudanca in entrada.get("changes", []):
            for st in mudanca.get("value", {}).get("statuses", []):
                if st.get("status") == "failed":
                    yield "; ".join(f"{e.get('code')} {e.get('title')}" for e in st.get("errors", []))


@router.get("/webhook", response_class=PlainTextResponse)
def verificar_webhook(request: Request):
    q = request.query_params
    token = os.getenv("WHATSAPP_VERIFY_TOKEN", "")
    if token and q.get("hub.mode") == "subscribe" and hmac.compare_digest(q.get("hub.verify_token", ""), token):
        return q.get("hub.challenge", "")
    raise HTTPException(403, "Token de verificação inválido")


@router.post("/webhook")
async def receber_webhook(request: Request, tarefas: BackgroundTasks):
    if not os.getenv("WHATSAPP_APP_SECRET"):
        raise HTTPException(503, "WhatsApp não configurado (WHATSAPP_APP_SECRET)")
    if int(request.headers.get("content-length") or 0) > MAX_WEBHOOK_BYTES:
        raise HTTPException(413, "Corpo grande demais")
    corpo = bytearray()
    async for parte in request.stream():
        corpo += parte
        if len(corpo) > MAX_WEBHOOK_BYTES:
            raise HTTPException(413, "Corpo grande demais")
    corpo = bytes(corpo)
    if not assinatura_valida(corpo, request.headers.get("X-Hub-Signature-256", "")):
        raise HTTPException(401, "Assinatura inválida")
    try:
        dados = json.loads(corpo)
    except ValueError as e:
        raise HTTPException(400, "JSON inválido") from e
    mensagens = list(_mensagens(dados))
    log.info("Webhook do WhatsApp: %d mensagem(ns)", len(mensagens))
    for status in _status_com_erro(dados):
        log.warning("WhatsApp não entregou uma resposta: %s", status)
    for msg in mensagens:
        tarefas.add_task(processar_mensagem, msg)
    return {"ok": True}


class SimulacaoWhatsApp(BaseModel):
    texto: str = Field(min_length=1, max_length=MAX_RELATO_CHARS)
    microarea: str = Field(min_length=1, max_length=80)
    paciente_id: Optional[str] = Field(default=None, max_length=40)


_token_checado: dict[str, tuple[float, bool]] = {}


def _token_valido() -> bool:
    """Pergunta à Meta se o token ainda vale (o temporário expira em 24 h). Guarda a resposta por 5 minutos."""
    token, numero = os.getenv("WHATSAPP_TOKEN", ""), os.getenv("WHATSAPP_PHONE_NUMBER_ID", "")
    chave = hashlib.sha256(f"{token}|{numero}".encode()).hexdigest()
    if (c := _token_checado.get(chave)) and time.monotonic() - c[0] < 300:
        return c[1]
    try:
        ok = httpx.get(_graph(numero), headers={"Authorization": f"Bearer {token}"}, timeout=5).status_code == 200
    except httpx.HTTPError:
        ok = False
    _token_checado[chave] = (time.monotonic(), ok)
    return ok


@router.get("/status", dependencies=[Depends(exigir("acs", "ubs"))])
def status_whatsapp():
    configurado = all(os.getenv(k) for k in ("WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_APP_SECRET"))
    return {
        "configurado": configurado,
        "token_valido": configurado and _token_valido(),
        "acs_autorizados": len(acs_cadastrados()),
    }


@router.post("/simular")
def simular_conversa(body: SimulacaoWhatsApp, usuario: Optional[Usuario] = Depends(exigir("acs", "ubs"))):
    """Mesma conversa do webhook, sem a Meta: para demonstrar e treinar o ACS. Grava a visita com canal WhatsApp."""
    pacientes = _pacientes_da_microarea(body.microarea)
    novo = False
    proximos = []
    chave_limite = f"wa-sim:{usuario.login if usuario else 'demo'}"
    if body.paciente_id == NOVO_PACIENTE:
        limite_whatsapp.registrar(chave_limite)
        paciente, novo, _ = paciente_do_relato(extrair_paciente(body.texto), body.microarea, confirmar_novo=True)
        if paciente is None:
            raise HTTPException(409, "Cadastro não requer mais confirmação. Envie o relato novamente.")
    elif body.paciente_id:
        paciente = next((p for p in pacientes if p.id == body.paciente_id), None)
        if paciente is None:
            raise HTTPException(404, "Paciente não encontrado nesta microárea")
    else:
        paciente, novo, proximos = paciente_do_relato(extrair_paciente(body.texto), body.microarea)
    if paciente is None:
        if not pacientes:
            return {"respostas": [f"Nenhum paciente cadastrado na microárea {body.microarea}."], "pacientes": []}
        limite = MAX_LINHAS_LISTA - int(bool(proximos))
        opcoes = [
            {"id": p.id, "titulo": p.nome_ficticio, "descricao": f"{GRUPO_LABEL.get(p.grupo, p.grupo)}, {p.idade} anos"}
            for p in _priorizar_pacientes(pacientes, proximos)[:limite]
        ]
        if proximos:
            opcoes.append({"id": NOVO_PACIENTE, "titulo": ROTULO_NOVO_PACIENTE, "descricao": ""})
        return {"respostas": ["Relato recebido. De qual paciente é?"], "pacientes": opcoes}
    if body.paciente_id != NOVO_PACIENTE:
        limite_whatsapp.registrar(chave_limite)
    visita = registrar_visita(paciente, body.texto.strip(), canal="whatsapp")
    if novo:
        auditar(usuario, "criar_paciente", paciente.id)
    auditar(usuario, "registrar_visita_whatsapp_simulado", visita.id)
    prefixo = "Paciente novo cadastrado" if novo else "Paciente"
    return {
        "respostas": [f"{prefixo} {paciente.id.upper()}. Visita registrada (#{visita.id.removeprefix('v-')}). "
                      "A equipe da UBS vai revisar. Você já pode apagar esta conversa."],
        "visita_id": visita.id,
        "prioridade": visita.prioridade,
    }
