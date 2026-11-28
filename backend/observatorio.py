"""Liga o que o ACS viu na casa aos indicadores do município no Observatório da Saúde Pública (dados fixos, fonte citada)."""

import json
import re
from pathlib import Path

from schemas import Alerta, ContextoMunicipal, IndicadorMunicipal, Paciente, VisitaRegistro

DADOS = json.loads((Path(__file__).parent / "data" / "observatorio.json").read_text(encoding="utf-8"))
INDICADORES = {i["id"]: IndicadorMunicipal(**i) for i in DADOS["indicadores"]}
MUNICIPIO = DADOS["municipio"]

MOTIVOS_DESCOMPENSACAO = {
    "relato de dificuldade com medicação", "sinal de atenção relatado: tontura/desmaio", "relato de falta de ar",
    "relato de piora", "dificuldade de acesso ao serviço", "relato de confusão/desorientação",
}


def _tem(paciente: Paciente, termo: str) -> bool:
    return any(termo in c.lower() for c in paciente.condicoes)


TERMOS_CONDICAO = {
    "diabet": ("diabet", "insulina", "metformina", "glicemia", "açúcar"),
    "hipertens": ("pressão", "hipertens", "losartana", "captopril", "enalapril"),
}

PROBLEMA = r"acab|falt|n[ãa]o (?:tinha|tem|h[áa]|havia)\b|em falta|\bsem\b|parou|esquec|n[ãa]o (?:est[áa] )?tom|atras|dificuldade|n[ãa]o consegu|deixou de"
REMEDIO = r"rem[ée]dio|medica|insulina|comprimido|metformina|losartana|captopril|enalapril|glibenclamida|hidroclorotiazida"


def _sinais(alertas: list[Alerta], condicao: str, relato: str) -> list[str]:
    """Motivos de descompensação que valem para a condição; falta de remédio só não conta quando o relato liga o remédio só a outra condição."""
    texto = relato.lower() or " ".join(a.trecho.lower() for a in alertas)
    oracoes = [o for o in re.split(r"[,;.!?\n]|\bmas\b", texto) if re.search(REMEDIO, o) and re.search(PROBLEMA, o)]
    citadas = {c for c, termos in TERMOS_CONDICAO.items() for o in oracoes if any(t in o for t in termos)}
    sinais = set()
    for a in alertas:
        if a.motivo not in MOTIVOS_DESCOMPENSACAO and "medicação" not in a.motivo:
            continue
        if "medicação" in a.motivo and citadas and condicao not in citadas:
            continue
        sinais.add(a.motivo)
    return sorted(sinais)

def _achados(paciente: Paciente, alertas: list[Alerta], relato: str = "") -> list[tuple[str, str]]:
    motivos = {a.motivo for a in alertas}
    diabetes = _sinais(alertas, "diabet", relato) if _tem(paciente, "diabet") else []
    hipertensao = _sinais(alertas, "hipertens", relato) if _tem(paciente, "hipertens") else []
    descompensa = sorted(set(diabetes) | set(hipertensao))
    pares: list[tuple[str, str]] = []
    if descompensa:
        pares.append(("icsap", f"Condição crônica com {descompensa[0].replace('relato de ', '')}: é o tipo de caso que vira internação evitável quando não é acompanhado."))
    if diabetes:
        pares.append(("internacao_diabetes", "Pessoa com diabetes e sinal de descompensação no relato."))
    if hipertensao:
        pares.append(("mortalidade_circulatorio", "Pessoa com hipertensão e sinal de descompensação no relato."))
    if paciente.grupo == "gestante":
        pares.append(("prenatal_7", "Gestante acompanhada pelo ACS: cada visita ajuda a completar as consultas de pré-natal."))
    if paciente.idade < 1:
        pares.append(("mortalidade_infantil", "Criança menor de 1 ano acompanhada em casa."))
    if "necessidade social: insegurança alimentar" in motivos:
        pares.append(("internacao_desnutricao", "Relato de falta de comida em casa."))
    return pares


def contexto_visita(paciente: Paciente, alertas: list[Alerta], relato: str = "") -> list[ContextoMunicipal]:
    return [ContextoMunicipal(indicador=INDICADORES[i], por_que=p, municipio=MUNICIPIO) for i, p in _achados(paciente, alertas, relato)]


def resumo_territorio(pacientes: list[Paciente], visitas: list[VisitaRegistro]) -> dict:
    ultima: dict[str, VisitaRegistro] = {}
    for v in sorted(visitas, key=lambda v: v.data):
        ultima[v.paciente_id] = v
    contagem: dict[str, list[str]] = {}
    for p in pacientes:
        v = ultima.get(p.id)
        for indicador, _ in _achados(p, v.alertas, v.relato_original) if v else []:
            contagem.setdefault(indicador, []).append(p.nome_ficticio)
    return {
        "municipio": MUNICIPIO,
        "uf": DADOS["uf"],
        "capital": DADOS["capital"],
        "fonte": DADOS["fonte_geral"],
        "url": DADOS["url"],
        "indicadores": [
            {"indicador": INDICADORES[i].model_dump(), "pacientes_no_territorio": contagem.get(i, [])} for i in INDICADORES
        ],
    }
