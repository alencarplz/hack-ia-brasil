# STUB: Pessoa 2 substitui pela integração com o Gemini.
from typing import Optional

from schemas import FichaIA

NAO_INFORMADO = "não informado"


def estruturar_relato(
    relato_texto: Optional[str], audio_bytes: Optional[bytes], mime: Optional[str]
) -> tuple[str, FichaIA]:
    transcricao = relato_texto or "[transcrição de áudio indisponível no stub]"
    ficha = FichaIA(
        mobilidade=NAO_INFORMADO,
        sintomas=[],
        adesao_medicacao=NAO_INFORMADO,
        necessidade_relatada=NAO_INFORMADO,
        proximo_acompanhamento=NAO_INFORMADO,
        resumo=f"{transcricao[:160]} Pendente de revisão profissional.",
        campos_ausentes=["mobilidade", "sintomas", "adesao_medicacao", "necessidade_relatada", "proximo_acompanhamento"],
    )
    return transcricao, ficha
