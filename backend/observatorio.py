"""Liga o que o ACS viu na casa aos indicadores do município no Observatório da Saúde Pública (dados fixos, fonte citada)."""

import json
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


def _achados(paciente: Paciente, alertas: list[Alerta]) -> list[tuple[str, str]]:
    motivos = {a.motivo for a in alertas}
    descompensa = sorted(m for m in motivos if m in MOTIVOS_DESCOMPENSACAO or "medicação" in m)
    pares: list[tuple[str, str]] = []
    if descompensa and (_tem(paciente, "hipertens") or _tem(paciente, "diabet")):
        pares.append(("icsap", f"Condição crônica com {descompensa[0].replace('relato de ', '')}: é o tipo de caso que vira internação evitável quando não é acompanhado."))
    if _tem(paciente, "diabet") and descompensa:
        pares.append(("internacao_diabetes", "Pessoa com diabetes e sinal de descompensação no relato."))
    if _tem(paciente, "hipertens") and descompensa:
        pares.append(("mortalidade_circulatorio", "Pessoa com hipertensão e sinal de descompensação no relato."))
    if paciente.grupo == "gestante":
        pares.append(("prenatal_7", "Gestante acompanhada pelo ACS: cada visita ajuda a completar as consultas de pré-natal."))
    if paciente.idade < 1:
        pares.append(("mortalidade_infantil", "Criança menor de 1 ano acompanhada em casa."))
    if "necessidade social: insegurança alimentar" in motivos:
        pares.append(("internacao_desnutricao", "Relato de falta de comida em casa."))
    return pares


def contexto_visita(paciente: Paciente, alertas: list[Alerta]) -> list[ContextoMunicipal]:
    return [ContextoMunicipal(indicador=INDICADORES[i], por_que=p, municipio=MUNICIPIO) for i, p in _achados(paciente, alertas)]


def resumo_territorio(pacientes: list[Paciente], visitas: list[VisitaRegistro]) -> dict:
    ultima: dict[str, VisitaRegistro] = {}
    for v in sorted(visitas, key=lambda v: v.data):
        ultima[v.paciente_id] = v
    contagem: dict[str, list[str]] = {}
    for p in pacientes:
        v = ultima.get(p.id)
        for indicador, _ in _achados(p, v.alertas if v else []):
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
