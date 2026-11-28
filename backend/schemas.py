from typing import Annotated, Literal, Optional

from pydantic import BaseModel, Field

Prioridade = Literal["acompanhamento", "atencao", "revisao_prioritaria"]
Status = Literal["pendente", "revisado", "encaminhado"]
StatusTarefa = Literal["aberta", "feita", "nao_feita"]
Grupo = Literal["idoso_acamado", "cronico", "gestante", "vulnerabilidade_social"]
Canal = Literal["app", "whatsapp"]

ORDEM_PRIORIDADE: dict[str, int] = {"revisao_prioritaria": 3, "atencao": 2, "acompanhamento": 1}


class Paciente(BaseModel):
    id: str
    nome_ficticio: str
    idade: Optional[int] = None
    grupo: Grupo
    condicoes: list[str] = Field(default_factory=list)
    microarea: str


class FichaIA(BaseModel):
    mobilidade: str
    sintomas: list[str]
    adesao_medicacao: str
    necessidade_relatada: str
    proximo_acompanhamento: str
    resumo: str
    campos_ausentes: list[str]


class Alerta(BaseModel):
    categoria: Prioridade
    motivo: str
    trecho: str
    origem: Literal["regra", "comparacao", "social"]


class Comparacao(BaseModel):
    visita_anterior_id: Optional[str] = None
    antes: dict = Field(default_factory=dict)
    agora: dict = Field(default_factory=dict)
    diferencas: list[str] = Field(default_factory=list)


class RevisaoLog(BaseModel):
    data: str
    revisor: str
    status: Status
    prioridade_final: Prioridade
    conduta: str
    observacao: str = ""


class VisitaRegistro(BaseModel):
    id: str
    paciente_id: str
    data: str
    relato_original: str
    ficha: FichaIA
    alertas: list[Alerta] = Field(default_factory=list)
    prioridade: Prioridade
    comparacao: Optional[Comparacao] = None
    status: Status = "pendente"
    historico_revisao: list[RevisaoLog] = Field(default_factory=list)
    canal: Canal = "app"


class VisitaFila(VisitaRegistro):
    nome_ficticio: str


class ValidacaoInput(BaseModel):
    revisor: str
    status: Status
    prioridade_final: Prioridade
    conduta: str
    observacao: str = ""
    tarefas_acs: list[Annotated[str, Field(max_length=200)]] = Field(default_factory=list, max_length=10)


class Tarefa(BaseModel):
    """Pedido da UBS ao ACS, conferido na visita seguinte (ciclo fechado)."""

    id: str
    paciente_id: str
    visita_id: str
    descricao: str
    criada_em: str
    criada_por: str
    status: StatusTarefa = "aberta"
    concluida_em: Optional[str] = None
    concluida_por: Optional[str] = None
    observacao: str = ""


class TarefaUpdate(BaseModel):
    status: Literal["feita", "nao_feita"]
    observacao: str = Field("", max_length=500)


class SinalColetivo(BaseModel):
    motivo: str
    casas: int
    pacientes: list[str]
    desde: str
    ate: str


class MicroareaRadar(BaseModel):
    microarea: str
    pacientes: int
    visitas_janela: int
    prioritarios: int
    pendentes: int
    motivos: dict[str, int]
    sinais_coletivos: list[SinalColetivo]


class ItemBuscaAtiva(BaseModel):
    paciente_id: str
    nome_ficticio: str
    microarea: str
    grupo: str
    dias_sem_visita: Optional[int]
    ultima_visita_id: Optional[str]
    gravidade: Prioridade
    motivos: list[str]
