# STUB: Pessoa 3 substitui pela comparação longitudinal.
from typing import Optional

from schemas import Alerta, Comparacao, FichaIA, VisitaRegistro


def comparar_visitas(atual: FichaIA, anterior: Optional[VisitaRegistro]) -> tuple[Optional[Comparacao], list[Alerta]]:
    return None, []
