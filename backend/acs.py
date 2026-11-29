"""Meu dia do ACS: roteiro de visitas da microárea, respostas da UBS e números do mês.

Tudo é calculado a partir do cadastro, das visitas e dos pedidos da UBS, sem guardar registros novos.
"""

from datetime import datetime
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


class NumerosACS(BaseModel):
    pessoas: int
    visitas_mes: int
    aguardando_revisao: int
    pedidos_abertos: int
    no_roteiro: int


class MeuDia(BaseModel):
    microarea: str
    roteiro: list[ItemRoteiro]
    respostas: list[RespostaUBS]
    numeros: NumerosACS


def meu_dia(
    pacientes: list[Paciente], visitas: list[VisitaRegistro], tarefas: list[Tarefa], microarea: str, hoje: datetime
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
            observacao=v.historico_revisao[-1].observacao,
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
    return MeuDia(microarea=microarea, roteiro=itens, respostas=respostas[:10], numeros=numeros)
