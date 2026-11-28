import logging
import os
import re
from typing import Optional

from schemas import FichaIA
from sinais import normalizar

log = logging.getLogger(__name__)

NAO_INFORMADO = "não informado"
CAMPOS_OPCIONAIS = ["mobilidade", "sintomas", "adesao_medicacao", "necessidade_relatada", "proximo_acompanhamento"]
MODELO = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
TIMEOUT_MS = 20_000

PROMPT_SISTEMA = """
Você organiza relatos de visitas domiciliares de Agentes Comunitários de Saúde (ACS) em uma ficha estruturada.
Regras obrigatórias:
1. Use SOMENTE informações ditas explicitamente no relato. Não deduza, não complete, não invente.
2. Se uma informação não aparecer, escreva exatamente "não informado" e inclua o nome do campo em campos_ausentes. Para sintomas, use lista vazia e inclua "sintomas" em campos_ausentes.
3. NÃO faça diagnóstico, NÃO sugira medicamento, dose, tratamento ou prazo de atendimento.
4. NÃO inclua nomes, CPF, endereço, telefone ou qualquer identificador pessoal na ficha.
5. sintomas: lista curta, com as palavras do relato e a duração quando dita (ex.: "tontura desde ontem").
6. mobilidade: como o relato descreve (ex.: "acamada (relato)").
7. adesao_medicacao: o que foi relatado sobre tomar/conseguir remédios (ex.: "relato de esquecimento").
8. necessidade_relatada: dificuldades de acesso a insumos, medicamentos ou serviços.
9. proximo_acompanhamento: só se o ACS mencionar; senão "não informado".
10. resumo: até 2 frases neutras, em português, sem nomes, terminando com "Pendente de revisão profissional."
Responda apenas com o JSON no schema fornecido.
""".strip()

PROMPT_TRANSCRICAO = "Transcreva literalmente este áudio em português do Brasil. Responda apenas com a transcrição, sem comentários."

_PADROES_PII = [
    (r"\b\d{3}[\s.]?\d{4}[\s.]?\d{4}[\s.]?\d{4}\b", "[CNS REMOVIDO]"),
    (r"\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b", "[CPF REMOVIDO]"),
    (r"\b\d{5}-?\d{3}\b", "[CEP REMOVIDO]"),
    (r"(\(?\d{2}\)?\s?)?9?\d{4}-?\d{4}\b", "[TELEFONE REMOVIDO]"),
    (
        r"\b(rua|r\.|avenida|av\.|travessa|tv\.)\s+(\d+\s+)?(d[aeo]s?\s+)?[^\W\d]+"
        r"(\s+(?!(e|mas|com|que|onde|tem|teve|ela|ele|esta|segue)\b)[^\W\d]+){0,3}(,?\s*(n[º°o.]?\s*)?\d+)?",
        "[ENDEREÇO REMOVIDO]",
    ),
]


def anonimizar(texto: str) -> str:
    for padrao, troca in _PADROES_PII:
        texto = re.sub(padrao, troca, texto, flags=re.IGNORECASE)
    return texto


def _modo_mock() -> bool:
    return os.getenv("IA_MOCK") == "1" or not os.getenv("GEMINI_API_KEY")


def _client():
    from google import genai
    from google.genai import types

    return genai.Client(api_key=os.environ["GEMINI_API_KEY"], http_options=types.HttpOptions(timeout=TIMEOUT_MS))


def _com_retry(fn):
    try:
        return fn()
    except Exception:
        log.warning("Falha na chamada ao Gemini, tentando novamente")
        return fn()


def _normalizar_ficha(ficha: FichaIA) -> FichaIA:
    ausentes = [
        c for c in CAMPOS_OPCIONAIS
        if (c == "sintomas" and not ficha.sintomas) or (c != "sintomas" and normalizar(getattr(ficha, c)) == normalizar(NAO_INFORMADO))
    ]
    return ficha.model_copy(update={"campos_ausentes": ausentes})


def transcrever_audio(audio_bytes: bytes, mime: str) -> str:
    from google.genai import types

    client = _client()
    resp = _com_retry(lambda: client.models.generate_content(
        model=MODELO,
        contents=[PROMPT_TRANSCRICAO, types.Part.from_bytes(data=audio_bytes, mime_type=mime)],
        config=types.GenerateContentConfig(temperature=0),
    ))
    texto = (resp.text or "").strip()
    if not texto:
        raise ValueError("Transcrição vazia")
    return texto


def estruturar_texto(relato: str) -> FichaIA:
    from google.genai import types

    client = _client()
    resp = _com_retry(lambda: client.models.generate_content(
        model=MODELO,
        contents=relato,
        config=types.GenerateContentConfig(
            system_instruction=PROMPT_SISTEMA,
            response_mime_type="application/json",
            response_schema=FichaIA,
            temperature=0,
        ),
    ))
    return _normalizar_ficha(FichaIA.model_validate_json(resp.text))


def ficha_falha() -> FichaIA:
    return FichaIA(
        mobilidade=NAO_INFORMADO, sintomas=[], adesao_medicacao=NAO_INFORMADO,
        necessidade_relatada=NAO_INFORMADO, proximo_acompanhamento=NAO_INFORMADO,
        resumo="Falha na IA, preencher manualmente. Pendente de revisão profissional.",
        campos_ausentes=list(CAMPOS_OPCIONAIS),
    )


_MOCK_SINTOMAS = ["tontura", "desmaio", "falta de ar", "febre", "dor de cabeça", "dor", "inchaço", "sangramento", "tosse", "cansaço", "confusão"]


def estruturar_mock(relato: str) -> FichaIA:
    norm = normalizar(relato)
    frases = [f.strip() for f in re.split(r"[.!?,;]\s*|\s+e\s+", relato) if f.strip()]

    def frase_com(*termos: str) -> Optional[str]:
        return next((f.rstrip(".,") for f in frases if any(normalizar(t) in normalizar(f) for t in termos)), None)

    sintomas = []
    for s in _MOCK_SINTOMAS:
        m = re.search(rf"{normalizar(s)}[^,.;]*", norm)
        if m and not any(normalizar(s) in normalizar(x) for x in sintomas):
            sintomas.append(m.group(0).strip())
    ficha = FichaIA(
        mobilidade="acamada (relato)" if "acamad" in norm else NAO_INFORMADO,
        sintomas=sintomas,
        adesao_medicacao=frase_com("esquec", "remédio", "medicação", "parou de tomar") or NAO_INFORMADO,
        necessidade_relatada=frase_com("curativo", "insumo", "fralda", "não tinha no posto", "dificuldade") or NAO_INFORMADO,
        proximo_acompanhamento=frase_com("próxima consulta", "retorno", "agendad", "marcad") or NAO_INFORMADO,
        resumo=f"[modo simulado] {relato[:180]} Pendente de revisão profissional.",
        campos_ausentes=[],
    )
    return _normalizar_ficha(ficha)


def estruturar_relato(
    relato_texto: Optional[str], audio_bytes: Optional[bytes], mime: Optional[str]
) -> tuple[str, FichaIA]:
    if _modo_mock():
        transcricao = relato_texto or "[áudio recebido; a transcrição exige GEMINI_API_KEY]"
        return transcricao, estruturar_mock(anonimizar(transcricao))
    try:
        transcricao = relato_texto or transcrever_audio(audio_bytes or b"", mime or "audio/webm")
    except Exception:
        log.exception("Falha na transcrição")
        return "[falha na transcrição do áudio; registrar o relato por texto]", ficha_falha()
    texto = anonimizar(transcricao)
    try:
        return texto, estruturar_texto(texto)
    except Exception:
        log.exception("Falha na estruturação")
        return texto, ficha_falha()
