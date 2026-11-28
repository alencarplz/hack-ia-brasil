"""Visão do território: radar por microárea e busca ativa de quem ficou sem acompanhamento."""

from collections import defaultdict
from datetime import datetime, timedelta

from schemas import ORDEM_PRIORIDADE, ItemBuscaAtiva, MicroareaRadar, Paciente, SinalColetivo, Tarefa, VisitaRegistro

JANELA_RADAR_DIAS = 14
JANELA_SINAL_DIAS = 7
MIN_CASAS_SINAL = 3
# Motivos que, repetidos em várias casas da mesma microárea, interessam à vigilância ou à rede social.
MOTIVOS_COLETIVOS = {"relato de febre", "relato de diarreia/vômito", "relato de manchas na pele"}

RETORNO_MAX_DIAS = {"revisao_prioritaria": 7, "atencao": 15, "acompanhamento": 30}
ENCAMINHADO_SEM_VISITA_DIAS = 7
TAREFA_ABERTA_DIAS = 7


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
