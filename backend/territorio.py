"""Visão do território: radar por microárea e busca ativa de quem ficou sem acompanhamento."""

import re
from collections import defaultdict
from datetime import datetime, timedelta
from typing import get_args

from schemas import ORDEM_PRIORIDADE, ItemBuscaAtiva, MicroareaRadar, Paciente, Microarea, SinalColetivo, Tarefa, VisitaRegistro

JANELA_RADAR_DIAS = 14
JANELA_SINAL_DIAS = 7
MIN_CASAS_SINAL = 3
# Motivos que, repetidos em várias casas da mesma microárea, interessam à vigilância ou à rede social.
MOTIVOS_COLETIVOS = {"relato de febre", "relato de diarreia/vômito", "relato de manchas na pele"}

RETORNO_MAX_DIAS = {"revisao_prioritaria": 7, "atencao": 15, "acompanhamento": 30}
ENCAMINHADO_SEM_VISITA_DIAS = 7
TAREFA_ABERTA_DIAS = 7
from sinais import normalizar


def _data(iso: str) -> datetime:
    return datetime.fromisoformat(iso)


def _ultimas(visitas: list[VisitaRegistro]) -> dict[str, VisitaRegistro]:
    ultimas: dict[str, VisitaRegistro] = {}
    for v in visitas:
        if v.paciente_id not in ultimas or v.data > ultimas[v.paciente_id].data:
            ultimas[v.paciente_id] = v
    return ultimas


def _coletivo(motivo: str) -> bool:
    return motivo in MOTIVOS_COLETIVOS or motivo.startswith("necessidade social:")


def radar(pacientes: list[Paciente], visitas: list[VisitaRegistro], hoje: datetime) -> list[MicroareaRadar]:
    por_area: dict[str, list[Paciente]] = defaultdict(list)
    for p in pacientes:
        por_area[p.microarea].append(p)
    ultimas = _ultimas(visitas)
    inicio_radar = hoje - timedelta(days=JANELA_RADAR_DIAS)
    inicio_sinal = hoje - timedelta(days=JANELA_SINAL_DIAS)

    resultado = []
    for area, membros in por_area.items():
        ids = {p.id for p in membros}
        nomes = {p.id: p.nome_ficticio for p in membros}
        janela = [v for v in visitas if v.paciente_id in ids and inicio_radar <= _data(v.data) <= hoje]
        motivos: dict[str, set[str]] = defaultdict(set)
        casas_sinal: dict[str, dict[str, list[str]]] = defaultdict(lambda: defaultdict(list))
        for v in janela:
            for a in v.alertas:
                if a.origem == "comparacao":
                    continue
                motivos[a.motivo].add(v.paciente_id)
                if _coletivo(a.motivo) and _data(v.data) >= inicio_sinal:
                    casas_sinal[a.motivo][v.paciente_id].append(v.data)
        sinais = [
            SinalColetivo(
                motivo=m,
                casas=len(casas),
                pacientes=sorted(nomes[pid] for pid in casas),
                desde=min(min(d) for d in casas.values()),
                ate=max(max(d) for d in casas.values()),
            )
            for m, casas in casas_sinal.items()
            if len(casas) >= MIN_CASAS_SINAL
        ]
        sinais.sort(key=lambda s: s.casas, reverse=True)
        ultimas_area = [ultimas[i] for i in ids if i in ultimas]
        resultado.append(
            MicroareaRadar(
                microarea=area,
                pacientes=len(membros),
                visitas_janela=len(janela),
                prioritarios=sum(v.prioridade == "revisao_prioritaria" for v in ultimas_area),
                pendentes=sum(v.status == "pendente" for v in ultimas_area),
                motivos=dict(sorted(((m, len(p)) for m, p in motivos.items()), key=lambda x: -x[1])),
                sinais_coletivos=sinais,
            )
        )
    resultado.sort(key=lambda r: (-len(r.sinais_coletivos), -r.prioritarios, r.microarea))
    return resultado


def busca_ativa(
    pacientes: list[Paciente], visitas: list[VisitaRegistro], tarefas: list[Tarefa], hoje: datetime
) -> list[ItemBuscaAtiva]:
    ultimas = _ultimas(visitas)
    itens = []
    for p in pacientes:
        v = ultimas.get(p.id)
        motivos: list[str] = []
        gravidade = "acompanhamento"
        dias = (hoje - _data(v.data)).days if v else None
        if v is None:
            motivos.append("Nenhuma visita registrada")
            gravidade = "atencao"
        else:
            limite = RETORNO_MAX_DIAS[v.prioridade]
            if hoje - _data(v.data) > timedelta(days=limite):
                motivos.append(f"Última visita há {dias} dias; a prioridade dela pede retorno em até {limite} dias")
                gravidade = max(v.prioridade, "atencao", key=ORDEM_PRIORIDADE.get)
            if v.status == "encaminhado" and v.historico_revisao:
                decorrido = hoje - _data(v.historico_revisao[-1].data)
                desde = decorrido.days
                if decorrido > timedelta(days=ENCAMINHADO_SEM_VISITA_DIAS):
                    motivos.append(f"Encaminhado pela UBS há {desde} dias, sem nova visita")
                    gravidade = max(gravidade, "atencao", key=ORDEM_PRIORIDADE.get)
        for t in tarefas:
            if t.paciente_id != p.id:
                continue
            aberta_ha = hoje - _data(t.criada_em)
            idade = aberta_ha.days
            if t.status == "aberta" and aberta_ha > timedelta(days=TAREFA_ABERTA_DIAS):
                motivos.append(f"Pedido da UBS aberto há {idade} dias: {t.descricao}")
            elif t.status == "nao_feita":
                motivos.append(f"Pedido da UBS não cumprido: {t.descricao}" + (f" ({t.observacao})" if t.observacao else ""))
            else:
                continue
            gravidade = max(gravidade, "atencao", key=ORDEM_PRIORIDADE.get)
        if motivos:
            itens.append(
                ItemBuscaAtiva(
                    paciente_id=p.id,
                    nome_ficticio=p.nome_ficticio,
                    microarea=p.microarea,
                    grupo=p.grupo,
                    dias_sem_visita=dias,
                    ultima_visita_id=v.id if v else None,
                    gravidade=gravidade,
                    motivos=motivos,
                )
            )
    itens.sort(key=lambda i: (-ORDEM_PRIORIDADE[i.gravidade], -(10**6 if i.dias_sem_visita is None else i.dias_sem_visita)))
    return itens


# Centro aproximado de cada bairro de João Pessoa, só para posicionar o mapa.
COORDENADAS = {
    "Mangabeira": (-7.1720, -34.8370),
    "Cruz das Armas": (-7.1420, -34.8920),
    "Bairro dos Estados": (-7.1110, -34.8550),
    "Valentina": (-7.2050, -34.8400),
    "José Américo": (-7.1640, -34.8600),
    "Bancários": (-7.1500, -34.8400),
    "Cristo Redentor": (-7.1560, -34.8780),
    "Torre": (-7.1200, -34.8660),
    "Mandacaru": (-7.0950, -34.8760),
    "Alto do Mateus": (-7.1360, -34.9120),
    "Oitizeiro": (-7.1520, -34.9020),
    "Jaguaribe": (-7.1290, -34.8810),
    "Manaíra": (-7.0970, -34.8330),
    "Tambaú": (-7.1150, -34.8240),
    "Bessa": (-7.0780, -34.8350),
    "Altiplano": (-7.1280, -34.8300),
    "Castelo Branco": (-7.1360, -34.8450),
    "Água Fria": (-7.1580, -34.8550),
    "Ernesto Geisel": (-7.1820, -34.8700),
    "Gramame": (-7.2200, -34.8650),
    "Centro": (-7.1190, -34.8830),
    "Roger": (-7.1080, -34.8880),
    "Bairro das Indústrias": (-7.1900, -34.9200),
    "Costa e Silva": (-7.1700, -34.8850),
}
CATEGORIAS_CALOR = [
    ("alarme", "Sinais de alarme"),
    ("hipertensao", "Hipertensão"),
    ("diabetes", "Diabetes"),
    ("gestacao", "Gestação"),
    ("acamados", "Acamados"),
    ("febre_respiratorio", "Febre ou sintoma respiratório"),
    ("quedas", "Quedas"),
    ("saude_mental", "Saúde mental"),
    ("social", "Necessidades sociais"),
    ("arboviroses", "Dengue, zika ou chikungunya"),
    ("tosse_prolongada", "Tosse prolongada"),
    ("falta_medicacao", "Falta ou atraso de medicação"),
    ("vacinacao", "Vacinação atrasada"),
    ("idoso_sozinho", "Idoso morando sozinho"),
    ("alimentar", "Insegurança alimentar"),
    ("moradia", "Moradia precária"),
    ("dor_cronica", "Dor crônica"),
]


# A negação vale até "mas/porém/porque" ou até um "e" que abre outra oração: "Nega tristeza e ansiedade" nega as duas,
# "Sem febre e ontem caiu" não nega a queda.
_NEGA_NO_MAPA = (
    r"\b(nao|nega|negou|sem|nenhum\w*|nunca)\b"
    r"(?:(?!\b(?:mas|porem|porque)\b|\be (?!(?:muit\w*|pouc\w*|alguma?|um\w*|[ao]s?|de|da|do|qualquer|tambem)\b)\S+ |\be tambem (?!(?:muit\w*|pouc\w*|alguma?|um\w*|[ao]s?|qualquer|nenhum\w*)\b)\S+ )[^.;,]){0,30}$"
)
_SO_RISCO = r"\b(medo|risco|receio)\s+de\s+(\S+\s+){0,3}$|\bevitar\s+(\S+\s+){0,2}$"


def _cita(padrao: str, texto: str, fora: str = _NEGA_NO_MAPA) -> bool:
    """Há menção afirmativa: 'Não teve nenhuma queda' e 'Nega ansiedade' não contam; 'Sem febre e ontem caiu' conta."""
    return any(not re.search(fora, texto[: m.start()]) for m in re.finditer(padrao, texto))


def mapa_calor(pacientes: list[Paciente], visitas: list[VisitaRegistro]) -> dict:
    """Contagem de pessoas por bairro e tipo de sinal (condições do cadastro + última visita). Sem nomes."""
    ultimas = _ultimas(visitas)
    areas = {
        m: {"microarea": m, "lat": COORDENADAS[m][0], "lng": COORDENADAS[m][1], "pessoas": 0, "contagens": {c: 0 for c, _ in CATEGORIAS_CALOR}}
        for m in get_args(Microarea)
    }
    for p in pacientes:
        area = areas.get(p.microarea)
        if area is None:
            continue
        area["pessoas"] += 1
        v = ultimas.get(p.id)
        cond = normalizar(" ".join(p.condicoes))
        relato = normalizar(v.relato_original) if v else ""
        sintomas = normalizar(" ".join(v.ficha.sintomas)) if v else ""
        motivos = normalizar(" ".join(a.motivo for a in v.alertas)) if v else ""
        achados = {
            "alarme": bool(v and any(a.categoria == "revisao_prioritaria" for a in v.alertas)),
            "hipertensao": "hipertens" in cond,
            "diabetes": "diabet" in cond,
            "gestacao": p.grupo == "gestante" or bool(re.search(r"gestant|gravid", cond)),
            "acamados": p.grupo == "idoso_acamado" or "acamad" in cond,
            "febre_respiratorio": bool(re.search(r"febre|tosse|falta de ar|respir", sintomas + " " + motivos)),
            "quedas": "relato de queda" in motivos or _cita(r"\bqueda|\bcaiu|tombo", relato, f"{_NEGA_NO_MAPA}|{_SO_RISCO}"),
            "saude_mental": _cita(r"trist|depress|ansied|chora|desanim|se matar|suicid|isolad\w*\b(?! (?:por|pel[oa]|devido|com)\b)", relato),
            "social": bool(v and any(a.origem == "social" for a in v.alertas)),
            "arboviroses": _cita(r"dengue|zika|chikungunya|chicungunha|manchas vermelhas|dor nas juntas|dor atras dos olhos", relato, rf"{_NEGA_NO_MAPA}|vacin\w* (?:contra |da |de |para (?:prevenir |evitar )?|que previne )?(?:a )?$"),
            "tosse_prolongada": _cita(r"tosse (?:ha|faz|desde|por) (?:mais de )?(?:(?:\w+ )?(?:semana|mes)|(?:2[1-9]|[3-9]\d|\d{3,}|trinta|quarenta) dias)|tosse (?:persistente|que nao passa)", relato),
            "falta_medicacao": "medica" in motivos or _cita(r"(?:acabou|faltou|falta|sem|parou)\w* (?:o |a |os |as )?(?:remedio|medicac|insulina|comprimido)", relato, r"\b(nao|nega|nunca)\b[^.;,]{0,20}$"),
            "vacinacao": _cita(r"vacina\w*[^.;]{0,30}atrasad|caderneta[^.;]{0,30}atrasad|nao (?:tomou|fez) a vacina", relato, r"(?!)"),
            "idoso_sozinho": p.idade >= 60 and bool(re.search(r"mora (?:sozinh|so\b)|vive sozinh", relato)),
            "alimentar": _cita(r"fome|falta (?:de )?comida|sem comida|cesta basica|nao tem o que comer", relato),
            "moradia": _cita(r"mofo|goteira|infiltra|esgoto|sem agua|falta de agua|sem luz|casa (?:precaria|alagad)|alagamento", relato),
            "dor_cronica": _cita(r"dor (?:cronica|constante|todo dia|ha (?:meses|anos))|dor nas costas|dor no joelho|dor na coluna", relato),
        }
        for c, sim in achados.items():
            area["contagens"][c] += int(sim)
    return {"categorias": [{"id": c, "nome": n} for c, n in CATEGORIAS_CALOR], "microareas": list(areas.values())}
