import re
import unicodedata

from schemas import ORDEM_PRIORIDADE, Alerta, FichaIA, Paciente, Prioridade

REGRAS: list[dict] = [
    {"categoria": "revisao_prioritaria", "motivo": "sinal de atenção relatado: tontura/desmaio", "padroes": [r"tontura", r"tont[oa]s?\b", r"desmai", r"vertigem"]},
    {"categoria": "revisao_prioritaria", "motivo": "relato de dor no peito", "padroes": [r"dor\w*(?: (?!sem\b(?! parar)|nao\b|nem\b|nunca\b)\w+){0,3} no peito", r"aperto no peito", r"dor\w* no coracao", r"peito (doendo|apertado)"]},
    {"categoria": "revisao_prioritaria", "motivo": "relato de convulsão", "padroes": [r"convuls", r"ataque epilep", r"crise epilep", r"(teve|deu) (uma )?crise e (ficou|se) (se )?debat"]},
    {"categoria": "revisao_prioritaria", "motivo": "sinal de AVC relatado (boca torta, fala enrolada ou fraqueza de um lado)", "padroes": [r"boca torta", r"fala enrolada", r"falando enrolado", r"fraqueza (de|em|num|no) (um|uma) lado", r"(um|uma) lado do corpo (dormente|paralisad|fraco|sem forca)", r"rosto torto"]},
    {"categoria": "revisao_prioritaria", "motivo": "pessoa desacordada ou sem responder", "padroes": [r"desacordad", r"inconscien", r"desfalec", r"nao acorda direito", r"nao (reage|responde)( direito| bem)? (a |aos |ao )?(estimulo|voz|nada|toque(?! d[oa] (interfone|telefone|celular|campainha|whatsapp|zap))|dor|belisc)", r"nao (reage|responde)( direito| bem)? (a |aos |ao )?chamados?\b(?! (\w+ ){0,2}(whatsapp|zap|telefone|celular|mensagem|ligac|porta(?! do quarto)|portao|interfone))", r"nao (acorda|responde|reage) quando (\w+ ){0,3}cham\w*\b(?! (\w+ ){0,2}(whatsapp|zap|telefone|celular|mensagem|ligac|porta(?! do quarto)|portao|interfone))", r"nao acorda(\s*$|\s*[,.;!]| mais(\s*$|\s*[,.;!]| (?:nem|mesmo|pra nada|para nada|de jeito|e nao (?:reage|responde)))| de jeito)"]},
    {"categoria": "revisao_prioritaria", "motivo": "relato de queda", "padroes": [r"\bqueda\b", r"\bcaiu\b", r"levou um tombo"]},
    {"categoria": "revisao_prioritaria", "motivo": "relato de falta de ar", "padroes": [r"falta de ar", r"cansaco forte", r"dificuldade (para|de|em) respirar", r"problemas? (de|na|para|pra) respira", r"nao consegue respirar", r"respirando mal"]},
    {"categoria": "revisao_prioritaria", "motivo": "relato de tosse com sangue", "padroes": [r"tosse\w*,? com sangue", r"tossindo (com )?sangue", r"escarr\w* (com )?sangue", r"sangue no (catarro|escarro)", r"catarro (com )?sangue"]},
    {"categoria": "revisao_prioritaria", "motivo": "ACS relata caso grave/urgente", "padroes": [r"\bgrave\b", r"\bgravissim", r"\burgen(te|cia|temente)\b", r"\bemergencia\b"]},
    {"categoria": "revisao_prioritaria", "motivo": "relato de sangramento", "padroes": [r"sangr"]},
    {"categoria": "revisao_prioritaria", "motivo": "relato de febre alta", "padroes": [r"febre alta"]},
    {"categoria": "atencao", "motivo": "relato de febre", "padroes": [r"\bfebre\b"]},
    {"categoria": "atencao", "motivo": "relato de diarreia/vômito", "padroes": [r"diarreia", r"vomit"]},
    {"categoria": "atencao", "motivo": "relato de manchas na pele", "padroes": [r"\bmanchas? (vermelhas? )?(na pele|no corpo|pelo corpo)", r"\bmanchas vermelhas\b"]},
    {"categoria": "revisao_prioritaria", "motivo": "relato de confusão/desorientação", "padroes": [r"confus", r"desorientad"]},
    {"categoria": "atencao", "motivo": "relato de dificuldade com medicação", "padroes": [r"esque(ceu|cendo|ce)", r"parou de tomar", r"nao (esta|ta) tomando", r"sem tomar", r"acabou (o |a )?(remedio|insulina|medicacao)", r"parou (o |a )?(remedio|insulina|medicacao)", r"(remedio|insulina) acabou(?! de (?!novo\b))", r"sem (o |a )?(medicacao|remedio)", r"nao tinha no posto"]},
    {"categoria": "atencao", "motivo": "relato de sofrimento emocional", "padroes": [r"\btriste", r"\bchora", r"depress", r"\bisolad\w*\b(?! (por|pel[oa]|devido|com)\b)", r"ansios"]},
    {"categoria": "atencao", "motivo": "necessidade de insumo/curativo", "padroes": [r"curativo", r"ferida", r"insumo", r"fralda"]},
    {"categoria": "atencao", "motivo": "dificuldade de acesso ao serviço", "padroes": [r"nao conseguiu (marcar )?consulta", r"faltou (a|na) consulta", r"perdeu a consulta"]},
    {"categoria": "atencao", "motivo": "relato de piora", "padroes": [r"\bpior(ou|a|ando)\b"]},
    {"categoria": "atencao", "motivo": "relato de dor", "padroes": [r"\bdor(es)?\b"]},
    {"categoria": "atencao", "motivo": "relato de tosse", "padroes": [r"tosse", r"tossindo"]},
    {"categoria": "acompanhamento", "motivo": "pessoa acamada/mobilidade reduzida", "padroes": [r"acamad", r"mobilidade reduzida", r"nao anda", r"cadeira de rodas"]},
    {"categoria": "acompanhamento", "motivo": "pessoa mora sozinha", "padroes": [r"mora (so|sozinh)", r"vive sozinh"]},
]

# Determinantes sociais: não são clínicos; sugerem que a equipe avalie acionar a rede (CRAS/assistência social).
REGRAS_SOCIAIS: list[dict] = [
    {"motivo": "necessidade social: insegurança alimentar", "padroes": [r"falta(ndo)? (de )?comida", r"sem comida", r"passando fome", r"nao tem (o )?que comer", r"\bpass(a|am|ando|ado|ou|aram) fome"]},
    {"motivo": "necessidade social: cuidador sem apoio", "padroes": [r"cuida sozinh", r"sem ninguem (para|pra) ajudar", r"cuidador(a)?\b.{0,20}cansad", r"sobrecarregad"]},
    {"motivo": "necessidade social: dificuldade de transporte", "padroes": [r"(sem|nao tem) dinheiro (para|pra) (o |a )?(onibus|passagem|transporte)", r"sem transporte", r"nao tem como ir"]},
    {"motivo": "necessidade social: condição de moradia", "padroes": [r"sem agua", r"sem luz", r"casa (alagou|alagada)", r"despej"]},
]

# Na dúvida, "e/mas/porém com" encerra a negação: um alerta a mais é mais seguro que um sintoma perdido.
NEGACAO = re.compile(r"\b(?:nao|nunca) $|\bnem (?:(?:teve|tem|sentiu|sente|apresenta|houve|esta|ta)(?: com)? )?$|\b(nega|negou|negando|sem|nao (tem|teve|sente|sentiu|apresenta|relata|e|esta|ta|ha|houve))\b(?: \w+(?:ar|er|ir)\b(?:(?!\b(e|mas|porem) com\b)[^,;]){0,30}|(?:(?!\b(e|so|mas|porem|apenas) com\b)[^,;]){0,30})$")
NEGACAO_NECESSIDADE = re.compile(r"\b(nega|negou|negando|nao (precisa|precisou|necessita|relata|relatou))\b[^,;]{0,30}$|\bnao $")
NEGACAO_SOCIAL = re.compile(r"\b(nega|negou|nao|nunca|jamais)( \w+){0,2}\s*$")
MOTIVOS_NECESSIDADE = {"relato de dificuldade com medicação", "necessidade de insumo/curativo", "dificuldade de acesso ao serviço"}

SINAIS_GESTANTE = [r"dor de cabeca forte", r"inchac", r"perda de liquido", r"sangr", r"nao sente o bebe mexer", r"(bebe|nenem) (esta |ta )?mexendo menos", r"(bebe|nenem) parou de mexer"]


def normalizar(texto: str) -> str:
    sem_acento = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return sem_acento.lower()


def _frases(relato: str) -> list[str]:
    return [f.strip() for f in re.split(r"(?<=[.!?])\s+", relato) if f.strip()]


def _afirmado(norm: str, padrao: str, negacao: re.Pattern) -> bool:
    if padrao.startswith("nao "):  # o próprio padrão já é a negação ("não consegue respirar", "não anda")
        return re.search(padrao, norm) is not None
    for m in re.finditer(padrao, norm):
        prefixo = re.split(r"\b(?:mas|porem|so que|entretanto|contudo)\b|\bnao (?:esta|ta|anda|se sente|e) (?:muito )?bem\b", norm[: m.start()])[-1]
        if not negacao.search(prefixo):
            return True
    return False


def _primeiro_trecho(frases: list[str], padroes: list[str], negacao: re.Pattern = NEGACAO) -> str | None:
    for frase in frases:
        norm = normalizar(frase)
        if any(_afirmado(norm, p, negacao) for p in padroes):
            return frase
    return None


def detectar_sinais(relato: str, ficha: FichaIA, paciente: Paciente) -> list[Alerta]:
    frases = _frases(relato or "")
    alertas: list[Alerta] = []
    for regra in REGRAS:
        negacao = NEGACAO_NECESSIDADE if regra["motivo"] in MOTIVOS_NECESSIDADE else NEGACAO
        trecho = _primeiro_trecho(frases, regra["padroes"], negacao)
        if trecho:
            alertas.append(Alerta(categoria=regra["categoria"], motivo=regra["motivo"], trecho=trecho, origem="regra"))

    for regra in REGRAS_SOCIAIS:
        trecho = _primeiro_trecho(frases, regra["padroes"], NEGACAO_SOCIAL)
        if trecho:
            alertas.append(Alerta(categoria="atencao", motivo=regra["motivo"], trecho=trecho, origem="social"))

    motivos = {a.motivo for a in alertas}
    if paciente.grupo == "gestante":
        trecho = _primeiro_trecho(frases, SINAIS_GESTANTE)
        if trecho:
            alertas.append(Alerta(categoria="revisao_prioritaria", motivo="gestante com sinal de atenção relatado", trecho=trecho, origem="regra"))
    if paciente.grupo == "idoso_acamado" and "necessidade de insumo/curativo" in motivos:
        trecho = next(a.trecho for a in alertas if a.motivo == "necessidade de insumo/curativo")
        alertas.append(Alerta(categoria="atencao", motivo="pessoa acamada + dificuldade com insumo", trecho=trecho, origem="regra"))
    return alertas


def calcular_prioridade(alertas: list[Alerta]) -> Prioridade:
    if not alertas:
        return "acompanhamento"
    return max(alertas, key=lambda a: ORDEM_PRIORIDADE[a.categoria]).categoria
