# STUB: Pessoa 3 substitui pelas regras de sinais de atenção.
from schemas import ORDEM_PRIORIDADE, Alerta, FichaIA, Paciente, Prioridade


def detectar_sinais(relato: str, ficha: FichaIA, paciente: Paciente) -> list[Alerta]:
    return []


def calcular_prioridade(alertas: list[Alerta]) -> Prioridade:
    if not alertas:
        return "acompanhamento"
    return max(alertas, key=lambda a: ORDEM_PRIORIDADE[a.categoria]).categoria
