import re
import uuid
from datetime import datetime
from typing import Optional

from comparacao import comparar_visitas
from ia import DadosPaciente, estruturar_relato
from schemas import Canal, Paciente, RegistroAudio, VisitaRegistro
from sinais import calcular_prioridade, detectar_sinais, normalizar
from storage import db_lock, load_db, save_db


def agora() -> str:
    return datetime.now().isoformat(timespec="seconds")


def visitas_do_paciente(db: dict, paciente_id: str) -> list[VisitaRegistro]:
    visitas = [VisitaRegistro(**v) for v in db["visitas"] if v["paciente_id"] == paciente_id]
    return sorted(visitas, key=lambda v: v.data, reverse=True)


def registrar_visita(
    paciente: Paciente, relato_texto: str, canal: Canal = "app", audio: Optional[RegistroAudio] = None
) -> VisitaRegistro:
    """Grava a visita de um relato já em texto (o WhatsApp transcreve o áudio antes, para achar o paciente)."""
    resultado = estruturar_relato(relato_texto, None, None, [paciente.nome_ficticio])
    alertas = detectar_sinais(resultado.texto, resultado.ficha, paciente)
    with db_lock:
        db = load_db()
        anterior = next(iter(visitas_do_paciente(db, paciente.id)), None)
        comparacao, alertas_comp = comparar_visitas(resultado.ficha, anterior)
        alertas += alertas_comp
        data = agora()
        visita = VisitaRegistro(
            id=f"v-{uuid.uuid4().hex[:8]}",
            paciente_id=paciente.id,
            data=data,
            relato_original=resultado.texto,
            ficha=resultado.ficha,
            alertas=alertas,
            prioridade=calcular_prioridade(alertas),
            comparacao=comparacao,
            recebida_em=data,
            origem_relato="audio" if audio else "texto",
            audio=audio,
            ficha_por=resultado.estruturado_por,
            canal=canal,
        )
        db["visitas"].append(visita.model_dump())
        save_db(db)
    return visita


_FORA_DO_NOME = {"seu", "sr", "senhor", "dona", "sra", "senhora", "ficticio", "ficticia", "de", "da", "do", "dos", "das"}


def _partes_nome(nome: str) -> list[str]:
    return [p for p in re.findall(r"[a-z]+", normalizar(nome)) if len(p) > 1 and p not in _FORA_DO_NOME]


def _mesmo_nome(citado: list[str], cadastrado: list[str]) -> bool:
    if not citado or not cadastrado or citado[0] != cadastrado[0]:
        return False
    resto = iter(cadastrado[1:])
    return all(p in resto for p in citado[1:])


def paciente_do_relato(
    dados: DadosPaciente, microarea: str, *, confirmar_novo: bool = False,
) -> tuple[Optional[Paciente], bool, list[Paciente]]:
    """Encontra ou cadastra o paciente, ou devolve os homônimos que exigem confirmação."""
    alvo = _partes_nome(dados.nome or "")
    if not alvo:
        return None, False, []
    with db_lock:
        db = load_db()
        homonimos = [
            Paciente(**p) for p in db["pacientes"]
            if p["microarea"] == microarea and _mesmo_nome(alvo, _partes_nome(p["nome_ficticio"]))
        ]
        iguais = [p for p in homonimos if dados.idade is None or p.idade == dados.idade]
        if iguais:
            return (iguais[0], False, []) if len(iguais) == 1 and not confirmar_novo else (None, False, [])
        if dados.idade is None:
            return None, False, []
        idade = dados.idade
        proximos = [p for p in homonimos if abs(p.idade - idade) == 1]
        if bool(proximos) != confirmar_novo:
            return None, False, proximos
        novo = Paciente(
            id=f"p-{uuid.uuid4().hex[:8]}", nome_ficticio=dados.nome, idade=dados.idade, grupo=dados.grupo or "geral",
            condicoes=dados.condicoes, microarea=microarea,
        )
        db["pacientes"].append(novo.model_dump())
        save_db(db)
    return novo, True, []
