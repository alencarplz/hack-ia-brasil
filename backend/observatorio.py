"""Liga o que o ACS viu na casa aos indicadores do município no Observatório da Saúde Pública (fonte citada).

João Pessoa/PB vem de um retrato salvo; outros municípios são consultados no Observatório e ficam em memória."""

import json
import re
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

from schemas import Alerta, ContextoMunicipal, IndicadorMunicipal, Paciente, VisitaRegistro

SNAPSHOT_PATH = Path(__file__).parent / "data" / "observatorio.json"
SNAPSHOT = json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))
API = "https://observatoriosaudepublica.com.br/api/municipio/"
URL = "https://observatoriosaudepublica.com.br/menu-municipio/"
URL_IBGE = "https://servicodados.ibge.gov.br/api/v1/localidades/estados/{uf}/municipios"
ANO = "2024"
TIMEOUT_S = 45

UFS = {
    "AC": ("12", "Acre", "Rio Branco"), "AL": ("27", "Alagoas", "Maceió"), "AP": ("16", "Amapá", "Macapá"),
    "AM": ("13", "Amazonas", "Manaus"), "BA": ("29", "Bahia", "Salvador"), "CE": ("23", "Ceará", "Fortaleza"),
    "DF": ("53", "Distrito Federal", "Brasília"), "ES": ("32", "Espírito Santo", "Vitória"), "GO": ("52", "Goiás", "Goiânia"),
    "MA": ("21", "Maranhão", "São Luís"), "MT": ("51", "Mato Grosso", "Cuiabá"), "MS": ("50", "Mato Grosso do Sul", "Campo Grande"),
    "MG": ("31", "Minas Gerais", "Belo Horizonte"), "PA": ("15", "Pará", "Belém"), "PB": ("25", "Paraíba", "João Pessoa"),
    "PR": ("41", "Paraná", "Curitiba"), "PE": ("26", "Pernambuco", "Recife"), "PI": ("22", "Piauí", "Teresina"),
    "RJ": ("33", "Rio de Janeiro", "Rio de Janeiro"), "RN": ("24", "Rio Grande do Norte", "Natal"),
    "RS": ("43", "Rio Grande do Sul", "Porto Alegre"), "RO": ("11", "Rondônia", "Porto Velho"), "RR": ("14", "Roraima", "Boa Vista"),
    "SC": ("42", "Santa Catarina", "Florianópolis"), "SP": ("35", "São Paulo", "São Paulo"), "SE": ("28", "Sergipe", "Aracaju"),
    "TO": ("17", "Tocantins", "Palmas"),
}
UF_POR_CODIGO = {cod: sigla for sigla, (cod, _, _) in UFS.items()}

# id no Observatório -> (id no app, título, tema); a ordem é a dos cartões
INDICADORES_OBS = {
    71: ("icsap", "Internações por condições sensíveis à APS", "Atenção primária"),
    42: ("internacao_diabetes", "Internações por diabetes", "Diabetes"),
    21: ("mortalidade_diabetes", "Mortalidade por diabetes", "Diabetes"),
    43: ("internacao_hipertensao", "Internações por hipertensão", "Hipertensão"),
    1518: ("mortalidade_circulatorio", "Mortalidade por doenças do aparelho circulatório", "Hipertensão"),
    29: ("prenatal_7", "Nascidos vivos com 7 ou mais consultas de pré-natal", "Gestação"),
    26: ("mortalidade_infantil", "Mortalidade infantil (menores de 1 ano)", "Infância"),
    41: ("internacao_desnutricao", "Internações por desnutrição", "Social"),
    40: ("internacao_depressao", "Internações por depressão", "Saúde mental"),
    13: ("suicidio", "Mortalidade por suicídio", "Saúde mental"),
    33: ("cobertura_esf", "Cobertura da Estratégia Saúde da Família", "Atenção primária"),
}
UNIDADES_QUADRO = {29: "%", 26: "por 1 mil nascidos vivos", 33: "% da população"}
FONTES_QUADRO = {29: "DATASUS - SINASC", 26: "DATASUS - SIM", 13: "DATASUS - SIM", 33: "E-Gestor AB"}
GRUPOS_DADOS_ATUAIS = ("0", "2")
REPETIR_PARCIAL_S = 300

_cache_dados: dict[str, tuple[dict, float]] = {}
_cache_municipios: dict[str, list[dict]] = {}


class ObservatorioIndisponivel(Exception):
    pass


def _baixar(url: str, corpo: dict | None = None):
    req = urllib.request.Request(
        url,
        data=json.dumps(corpo).encode() if corpo is not None else None,
        headers={"Content-Type": "application/json", "User-Agent": "Mozilla/5.0 PortaAporta"},
    )
    with urllib.request.urlopen(req, timeout=TIMEOUT_S) as r:
        return json.loads(r.read())


def municipios(uf: str) -> list[dict]:
    if uf not in _cache_municipios:
        try:
            lista = _baixar(URL_IBGE.format(uf=uf))
        except Exception as e:
            raise ObservatorioIndisponivel("Não foi possível carregar a lista de municípios do IBGE agora") from e
        _cache_municipios[uf] = sorted(({"ibge": str(m["id"]), "nome": m["nome"]} for m in lista), key=lambda m: m["nome"])
    return _cache_municipios[uf]


def _numero(v) -> float | None:
    return round(float(v), 1) if isinstance(v, (int, float)) else None


def _montar(ibge: str, uf: str, nome: str, quadro: list, grupos: list[dict]) -> dict:
    achados: dict[int, dict] = {}
    for q in quadro:
        oid = q.get("id_indicador")
        if oid in INDICADORES_OBS and _numero(q.get("metrica")) is not None:
            achados[oid] = {
                "valor": _numero(q["metrica"]), "ano": int(q.get("date") or ANO),
                "unidade": UNIDADES_QUADRO.get(oid, "por 100 mil hab."),
                "fonte": FONTES_QUADRO.get(oid) or q.get("fonte") or "DATASUS",
            }
    for g in grupos:
        for tema in (g.get("data") or {}).values():
            for linha in tema.get("data") or []:
                oid = linha[0]
                if oid in INDICADORES_OBS and _numero(linha[3]) is not None:
                    achados[oid] = {
                        "valor": _numero(linha[3]), "ano": int(linha[8]), "unidade": linha[9].replace("habitantes", "hab."),
                        "fonte": linha[10], "capital": _numero(linha[5]), "estado": _numero(linha[6]), "brasil": _numero(linha[7]),
                    }
    if not achados:
        raise ObservatorioIndisponivel(f"O Observatório não tem indicadores para {nome}/{uf}")
    return {
        "municipio": nome, "uf": uf, "codigo_ibge": ibge, "capital": UFS[uf][2],
        "fonte_geral": "Observatório da Saúde Pública (Umane), diagnóstico por município", "url": URL,
        "consultado_em": date.today().isoformat(),
        "indicadores": [
            {"id": app_id, "titulo": titulo, "tema": tema, **achados[oid]}
            for oid, (app_id, titulo, tema) in INDICADORES_OBS.items() if oid in achados
        ],
    }


def baixar_municipio(ibge: str) -> tuple[dict, bool]:
    uf = UF_POR_CODIGO.get(ibge[:2])
    nome = next((m["nome"] for m in municipios(uf) if m["ibge"] == ibge), None) if uf else None
    if not nome:
        raise LookupError("Município não encontrado")
    base = {"uf": ibge[:2], "ufName": uf, "municipio": ibge, "municipioName": nome}
    comp = {"ufComp": ibge[:2], "ufCompName": uf, "municipioComp": ibge, "municipioCompName": nome}
    pedidos = [{**base, "type": "quadro resumo"}] + [
        {**base, **comp, "grupoTematico": g, "ano": ANO, "type": "dados atuais"} for g in GRUPOS_DADOS_ATUAIS
    ]
    with ThreadPoolExecutor(len(pedidos)) as ex:
        futuros = [ex.submit(_baixar, API, p) for p in pedidos]
    respostas = []
    for f in futuros:
        try:
            respostas.append(f.result())
        except Exception:
            respostas.append(None)
    if all(r is None for r in respostas):
        raise ObservatorioIndisponivel(f"Não foi possível consultar o Observatório para {nome}/{uf} agora")
    quadro, *grupos = respostas
    dados = _montar(ibge, uf, nome, quadro if isinstance(quadro, list) else [], [g for g in grupos if isinstance(g, dict)])
    return dados, all(r is not None for r in respostas)


def dados_municipio(ibge: str | None = None) -> dict:
    if not ibge or ibge == SNAPSHOT["codigo_ibge"]:
        return SNAPSHOT
    guardado = _cache_dados.get(ibge)
    if guardado and guardado[1] > time.monotonic():
        return guardado[0]
    dados, completo = baixar_municipio(ibge)
    # consulta com parte da fonte fora do ar é refeita depois de alguns minutos
    _cache_dados[ibge] = (dados, float("inf") if completo else time.monotonic() + REPETIR_PARCIAL_S)
    return dados


def _indicadores(dados: dict) -> dict[str, IndicadorMunicipal]:
    return {i["id"]: IndicadorMunicipal(**i) for i in dados["indicadores"]}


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


def contexto_visita(paciente: Paciente, alertas: list[Alerta], relato: str = "", dados: dict = SNAPSHOT) -> list[ContextoMunicipal]:
    indicadores = _indicadores(dados)
    return [
        ContextoMunicipal(indicador=indicadores[i], por_que=p, municipio=dados["municipio"], uf=dados["uf"], capital=dados["capital"])
        for i, p in _achados(paciente, alertas, relato) if i in indicadores
    ]


def resumo_territorio(pacientes: list[Paciente], visitas: list[VisitaRegistro], dados: dict = SNAPSHOT) -> dict:
    indicadores = _indicadores(dados)
    ultima: dict[str, VisitaRegistro] = {}
    for v in sorted(visitas, key=lambda v: v.data):
        ultima[v.paciente_id] = v
    contagem: dict[str, list[str]] = {}
    for p in pacientes:
        v = ultima.get(p.id)
        for indicador, _ in _achados(p, v.alertas, v.relato_original) if v else []:
            contagem.setdefault(indicador, []).append(p.nome_ficticio)
    return {
        "municipio": dados["municipio"],
        "uf": dados["uf"],
        "codigo_ibge": dados["codigo_ibge"],
        "capital": dados["capital"],
        "fonte": dados["fonte_geral"],
        "url": dados["url"],
        "consultado_em": dados["consultado_em"],
        "indicadores": [
            {"indicador": ind.model_dump(), "pacientes_no_territorio": contagem.get(i, [])} for i, ind in indicadores.items()
        ],
    }
