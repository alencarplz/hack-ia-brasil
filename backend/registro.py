import uuid
from datetime import datetime
from typing import Optional

from comparacao import comparar_visitas
from ia import estruturar_relato
from schemas import Canal, Paciente, VisitaRegistro
from sinais import calcular_prioridade, detectar_sinais
from storage import db_lock, load_db, save_db


def agora() -> str:
    return datetime.now().isoformat(timespec="seconds")


def visitas_do_paciente(db: dict, paciente_id: str) -> list[VisitaRegistro]:
    visitas = [VisitaRegistro(**v) for v in db["visitas"] if v["paciente_id"] == paciente_id]
    return sorted(visitas, key=lambda v: v.data, reverse=True)


def registrar_visita(
    paciente: Paciente,
    relato_texto: Optional[str],
    audio_bytes: Optional[bytes],
    mime: Optional[str],
    canal: Canal = "app",
) -> VisitaRegistro:
    """Transcreve/estrutura o relato, aplica as regras e grava a visita. Pode levantar ia.AudioInvalido."""
    transcricao, ficha = estruturar_relato(relato_texto, audio_bytes, mime, [paciente.nome_ficticio])
    alertas = detectar_sinais(transcricao, ficha, paciente)

    with db_lock:
        db = load_db()
        anterior = next(iter(visitas_do_paciente(db, paciente.id)), None)
        comparacao, alertas_comp = comparar_visitas(ficha, anterior)
        alertas += alertas_comp
        visita = VisitaRegistro(
            id=f"v-{uuid.uuid4().hex[:8]}",
            paciente_id=paciente.id,
            data=agora(),
            relato_original=transcricao,
            ficha=ficha,
            alertas=alertas,
            prioridade=calcular_prioridade(alertas),
            comparacao=comparacao,
            canal=canal,
        )
        db["visitas"].append(visita.model_dump())
        save_db(db)
    return visita
