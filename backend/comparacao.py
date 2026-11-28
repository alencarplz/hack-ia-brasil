import re
from typing import Optional

from schemas import Alerta, Comparacao, FichaIA, VisitaRegistro
from sinais import normalizar

NAO_INFORMADO = "não informado"
CAMPOS = ["sintomas", "adesao_medicacao", "mobilidade", "necessidade_relatada"]


_REMEDIOS = r"insulina|metformina|losartana|captopril|enalapril|glibenclamida|hidroclorotiazida|anlodipino|atenolol|sinvastatina"


def _categoria(valor: str) -> str:
    """Tira as citações do relato que as regras locais anexam, como 'Relato de falta do medicamento (“…”)'."""
    return normalizar(re.sub(r"\s*\((“[^”]*”(;\s*)?)+\)", "", valor))


def _mudou_adesao(agora: str, antes: str) -> bool:
    """Mesma categoria ainda é mudança se os dois relatos nomeiam remédios diferentes (losartana -> insulina)."""
    remedios_agora, remedios_antes = set(re.findall(_REMEDIOS, normalizar(agora))), set(re.findall(_REMEDIOS, normalizar(antes)))
    return _categoria(agora) != _categoria(antes) or bool(remedios_agora and remedios_antes and remedios_agora != remedios_antes)


def _informado(valor: str) -> bool:
    return bool(valor) and normalizar(valor) != normalizar(NAO_INFORMADO)


def comparar_visitas(atual: FichaIA, anterior: Optional[VisitaRegistro]) -> tuple[Optional[Comparacao], list[Alerta]]:
    if anterior is None:
        return None, []
    antes_ficha = anterior.ficha
    antes = {c: getattr(antes_ficha, c) for c in CAMPOS}
    agora = {c: getattr(atual, c) for c in CAMPOS}

    sintomas_antes = {normalizar(s) for s in antes_ficha.sintomas}
    sintomas_agora = {normalizar(s) for s in atual.sintomas}
    novos = [s for s in atual.sintomas if normalizar(s) not in sintomas_antes]
    ausentes = [s for s in antes_ficha.sintomas if normalizar(s) not in sintomas_agora] if atual.sintomas else []

    diferencas = [f"Novo sintoma: {s}" for s in novos]
    diferencas += [f"Sintoma ausente agora: {s}" for s in ausentes]

    mudou_adesao = (
        _informado(atual.adesao_medicacao)
        and _informado(antes_ficha.adesao_medicacao)
        and _mudou_adesao(atual.adesao_medicacao, antes_ficha.adesao_medicacao)
    )
    if mudou_adesao:
        diferencas.append(f"Mudança na adesão: '{antes_ficha.adesao_medicacao}' -> '{atual.adesao_medicacao}'")
    if _informado(atual.mobilidade) and _informado(antes_ficha.mobilidade) and _categoria(atual.mobilidade) != _categoria(antes_ficha.mobilidade):
        diferencas.append(f"Mudança na mobilidade: '{antes_ficha.mobilidade}' -> '{atual.mobilidade}'")
    if _informado(atual.necessidade_relatada) and _categoria(atual.necessidade_relatada) != _categoria(antes_ficha.necessidade_relatada):
        diferencas.append(f"Nova necessidade: {atual.necessidade_relatada}")

    alertas: list[Alerta] = []
    if novos and mudou_adesao:
        alertas.append(Alerta(categoria="revisao_prioritaria", motivo="novo sintoma + mudança relatada na adesão", trecho=", ".join(novos), origem="comparacao"))
    elif novos:
        alertas.append(Alerta(categoria="atencao", motivo="novo sintoma desde a visita anterior", trecho=", ".join(novos), origem="comparacao"))
    elif mudou_adesao:
        alertas.append(Alerta(categoria="atencao", motivo="mudança relatada na adesão desde a visita anterior", trecho=atual.adesao_medicacao, origem="comparacao"))

    return Comparacao(visita_anterior_id=anterior.id, antes=antes, agora=agora, diferencas=diferencas), alertas
