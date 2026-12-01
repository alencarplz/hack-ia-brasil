"""Meu dia do ACS: roteiro de visitas da microárea, respostas da UBS e números do mês.

Tudo é calculado a partir do cadastro, das visitas e dos pedidos da UBS, sem guardar registros novos.
"""

from datetime import datetime, timedelta
from typing import Literal, Optional

from pydantic import BaseModel

from schemas import ORDEM_PRIORIDADE, Paciente, Prioridade, Status, Tarefa, VisitaRegistro
from territorio import _data, busca_ativa

TipoRoteiro = Literal["pedido_ubs", "busca_ativa"]


class ItemRoteiro(BaseModel):
    paciente_id: str
    nome_ficticio: str
    idade: int
    grupo: str
    endereco: Optional[str] = None
    tipo: TipoRoteiro
    gravidade: Prioridade
    motivos: list[str]
    dias_sem_visita: Optional[int]
    ultima_visita_id: Optional[str]
    horario: Optional[str] = None
    duracao_min: int = 0


class RespostaUBS(BaseModel):
    visita_id: str
    paciente_id: str
    nome_ficticio: str
    data: str
    revisor: str
    status: Status
    prioridade_final: Prioridade
    conduta: str
    observacao: str = ""
    ciente_acs_em: Optional[str] = None


ALERTA_SEM_CONFIRMACAO_MIN = 15
EtapaEnvio = Literal["enviada", "recebida", "decidida", "ciente"]


class EnvioACS(BaseModel):
    """Recibo de uma visita enviada pelo ACS: enviada → recebida pela UBS → decidida → ACS ciente."""

    visita_id: str
    protocolo: str
    nome_ficticio: str
    data: str
    prioridade: Prioridade
    etapa: EtapaEnvio
    confirmada_ubs_em: Optional[str] = None
    confirmada_ubs_por: Optional[str] = None
    decidida_em: Optional[str] = None
    ciente_acs_em: Optional[str] = None
    minutos_sem_confirmacao: Optional[int] = None
    alerta_sem_confirmacao: bool = False


def protocolo(visita_id: str) -> str:
    return visita_id.replace("v-", "").upper()[:8]


def envio(v: VisitaRegistro, nome: str, hoje: datetime) -> EnvioACS:
    decidida = v.status != "pendente" and bool(v.historico_revisao)
    etapa: EtapaEnvio = "ciente" if decidida and v.ciente_acs_em else "decidida" if decidida else "recebida" if v.confirmada_ubs_em else "enviada"
    espera = None if v.confirmada_ubs_em else max(0, int((hoje - _data(v.recebida_em or v.data)).total_seconds() // 60))
    return EnvioACS(
        visita_id=v.id, protocolo=protocolo(v.id), nome_ficticio=nome, data=v.data, prioridade=v.prioridade, etapa=etapa,
        confirmada_ubs_em=v.confirmada_ubs_em, confirmada_ubs_por=v.confirmada_ubs_por,
        decidida_em=v.historico_revisao[-1].data if decidida else None, ciente_acs_em=v.ciente_acs_em,
        minutos_sem_confirmacao=espera,
        alerta_sem_confirmacao=espera is not None and v.prioridade == "revisao_prioritaria" and espera >= ALERTA_SEM_CONFIRMACAO_MIN,
    )


def _envios(visitas: list[VisitaRegistro], daqui: dict[str, Paciente], hoje: datetime, recentes: int = 10) -> list[EnvioACS]:
    """As 10 mais recentes e, além delas, toda visita que ainda pede ação (urgente sem confirmação ou decisão não lida)."""
    todos = [envio(v, daqui[v.paciente_id].nome_ficticio, hoje) for v in sorted(visitas, key=lambda v: v.data, reverse=True)]
    return [e for n, e in enumerate(todos) if n < recentes or e.alerta_sem_confirmacao or e.etapa == "decidida"]


class NumerosACS(BaseModel):
    pessoas: int
    visitas_mes: int
    aguardando_revisao: int
    pedidos_abertos: int
    no_roteiro: int


class MeuDia(BaseModel):
    microarea: str
    acs: list[str] = []
    inicio: str = ""
    fim_previsto: Optional[str] = None
    para_amanha: int = 0
    roteiro: list[ItemRoteiro]
    respostas: list[RespostaUBS]
    envios: list[EnvioACS] = []
    numeros: NumerosACS


DURACAO_VISITA = {"revisao_prioritaria": 40, "atencao": 30, "acompanhamento": 20}
DESLOCAMENTO_MIN = 10
DESLOCAMENTO_MESMA_RUA_MIN = 3
INICIO_TURNO, FIM_TURNO = (8, 0), (12, 0)


def _rua(endereco: Optional[str]) -> str:
    return (endereco or "").split(",")[0].strip().lower()


def agendar(itens: list[ItemRoteiro], hoje: datetime) -> tuple[list[ItemRoteiro], Optional[str], int]:
    """Agenda do turno: mantém a ordem de prioridade e, dentro de cada faixa, junta as casas da mesma rua.

    Cada visita dura conforme a gravidade, mais o deslocamento; o que não cabe até o fim do turno fica para amanhã.
    """
    faixas: dict[tuple, list[ItemRoteiro]] = {}
    for i in itens:
        faixas.setdefault((i.tipo != "pedido_ubs", -ORDEM_PRIORIDADE[i.gravidade]), []).append(i)
    ordenados: list[ItemRoteiro] = []
    for chave in sorted(faixas):
        ruas: dict[str, list[ItemRoteiro]] = {}
        for i in faixas[chave]:
            ruas.setdefault(_rua(i.endereco) or i.paciente_id, []).append(i)
        for grupo in ruas.values():
            ordenados.extend(grupo)

    relogio = hoje.replace(hour=INICIO_TURNO[0], minute=INICIO_TURNO[1], second=0, microsecond=0)
    fim = relogio.replace(hour=FIM_TURNO[0], minute=FIM_TURNO[1])
    agenda, fim_previsto, sobra, rua_anterior = [], None, 0, None
    for i in ordenados:
        duracao = DURACAO_VISITA[i.gravidade]
        rua = _rua(i.endereco)
        desloc = 0 if rua_anterior is None else (DESLOCAMENTO_MESMA_RUA_MIN if rua and rua == rua_anterior else DESLOCAMENTO_MIN)
        chegada = relogio + timedelta(minutes=desloc)
        if chegada + timedelta(minutes=duracao) > fim:
            sobra += 1
            agenda.append(i.model_copy(update={"duracao_min": duracao}))
            continue
        agenda.append(i.model_copy(update={"horario": chegada.strftime("%H:%M"), "duracao_min": duracao}))
        relogio, rua_anterior = chegada + timedelta(minutes=duracao), rua
        fim_previsto = relogio.strftime("%H:%M")
    return agenda, fim_previsto, sobra


def meu_dia(
    pacientes: list[Paciente], visitas: list[VisitaRegistro], tarefas: list[Tarefa], microarea: str, hoje: datetime,
    acs: Optional[list[str]] = None,
) -> MeuDia:
    daqui = {p.id: p for p in pacientes if p.microarea == microarea}
    visitas = [v for v in visitas if v.paciente_id in daqui]
    tarefas = [t for t in tarefas if t.paciente_id in daqui]
    abertas: dict[str, list[Tarefa]] = {}
    for t in tarefas:
        if t.status == "aberta":
            abertas.setdefault(t.paciente_id, []).append(t)

    roteiro: dict[str, ItemRoteiro] = {}
    for item in busca_ativa(list(daqui.values()), visitas, tarefas, hoje):
        p = daqui[item.paciente_id]
        roteiro[p.id] = ItemRoteiro(**item.model_dump(exclude={"microarea"}), idade=p.idade, endereco=p.endereco, tipo="busca_ativa")
    for pid, ts in abertas.items():
        pedidos = [f"Pedido da UBS: {t.descricao}" for t in ts]
        if pid in roteiro:
            r = roteiro[pid]
            novos = [f"Pedido da UBS: {t.descricao}" for t in ts if not any(t.descricao in m for m in r.motivos)]
            roteiro[pid] = r.model_copy(update={"tipo": "pedido_ubs", "motivos": novos + r.motivos, "gravidade": max(r.gravidade, "atencao", key=ORDEM_PRIORIDADE.get)})
        else:
            p = daqui[pid]
            ultima = max((v for v in visitas if v.paciente_id == pid), key=lambda v: v.data, default=None)
            roteiro[pid] = ItemRoteiro(
                paciente_id=pid, nome_ficticio=p.nome_ficticio, idade=p.idade, grupo=p.grupo, endereco=p.endereco,
                tipo="pedido_ubs", gravidade="atencao", motivos=pedidos,
                dias_sem_visita=(hoje - _data(ultima.data)).days if ultima else None,
                ultima_visita_id=ultima.id if ultima else None,
            )
    itens = sorted(
        roteiro.values(),
        key=lambda i: (i.tipo != "pedido_ubs", -ORDEM_PRIORIDADE[i.gravidade], -(10**6 if i.dias_sem_visita is None else i.dias_sem_visita)),
    )

    respostas = [
        RespostaUBS(
            visita_id=v.id, paciente_id=v.paciente_id, nome_ficticio=daqui[v.paciente_id].nome_ficticio,
            data=v.historico_revisao[-1].data, revisor=v.historico_revisao[-1].revisor, status=v.historico_revisao[-1].status,
            prioridade_final=v.historico_revisao[-1].prioridade_final, conduta=v.historico_revisao[-1].conduta,
            observacao=v.historico_revisao[-1].observacao, ciente_acs_em=v.ciente_acs_em,
        )
        for v in visitas
        if v.status != "pendente" and v.historico_revisao
    ]
    respostas.sort(key=lambda r: r.data, reverse=True)

    numeros = NumerosACS(
        pessoas=len(daqui),
        visitas_mes=sum(1 for v in visitas if _data(v.data).year == hoje.year and _data(v.data).month == hoje.month),
        aguardando_revisao=sum(1 for v in visitas if v.status == "pendente"),
        pedidos_abertos=sum(len(ts) for ts in abertas.values()),
        no_roteiro=len(itens),
    )
    itens, fim_previsto, para_amanha = agendar(itens, hoje)
    return MeuDia(
        microarea=microarea, acs=acs or [], inicio=f"{INICIO_TURNO[0]:02d}:{INICIO_TURNO[1]:02d}",
        fim_previsto=fim_previsto, para_amanha=para_amanha, roteiro=itens, respostas=respostas[:10], numeros=numeros,
        envios=_envios(visitas, daqui, hoje),
    )
