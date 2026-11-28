import uuid
from datetime import datetime
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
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
from sinais import calcular_prioridade, detectar_sinais  # noqa: E402
from storage import db_lock, load_db, save_db  # noqa: E402

MAX_AUDIO_BYTES = 10 * 1024 * 1024

app = FastAPI(title="Copiloto de Visita Domiciliar ACS")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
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


@app.get("/pacientes", response_model=list[Paciente])
def listar_pacientes():
    return load_db()["pacientes"]


@app.get("/pacientes/{paciente_id}/visitas", response_model=list[VisitaRegistro])
def listar_visitas_paciente(paciente_id: str):
    db = load_db()
    _get_paciente(db, paciente_id)
    return _visitas_do_paciente(db, paciente_id)


@app.get("/fila-ubs", response_model=list[VisitaFila])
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


@app.post("/visitas", response_model=VisitaRegistro)
async def criar_visita(
    paciente_id: str = Form(...),
    relato_texto: Optional[str] = Form(None),
    audio: Optional[UploadFile] = File(None),
):
    if not relato_texto and audio is None:
        raise HTTPException(422, "Envie relato_texto ou audio")
    db = load_db()
    paciente = _get_paciente(db, paciente_id)

    audio_bytes = await audio.read(MAX_AUDIO_BYTES + 1) if audio else None
    if audio_bytes is not None and len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(413, "Áudio maior que 10 MB")
    mime = audio.content_type if audio else None
    transcricao, ficha = await run_in_threadpool(estruturar_relato, relato_texto, audio_bytes, mime)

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


@app.get("/visitas/{visita_id}", response_model=VisitaRegistro)
def obter_visita(visita_id: str):
    db = load_db()
    return db["visitas"][_index_visita(db, visita_id)]


@app.patch("/visitas/{visita_id}/validacao", response_model=VisitaRegistro)
def validar_visita(visita_id: str, body: ValidacaoInput):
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
