from typing import Literal, Optional

from pydantic import BaseModel, Field

Prioridade = Literal["acompanhamento", "atencao", "revisao_prioritaria"]
Status = Literal["pendente", "revisado", "encaminhado"]
Grupo = Literal["idoso_acamado", "cronico", "gestante", "vulnerabilidade_social"]

ORDEM_PRIORIDADE: dict[str, int] = {"revisao_prioritaria": 3, "atencao": 2, "acompanhamento": 1}


class Paciente(BaseModel):
    id: str
    nome_ficticio: str
    idade: int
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
    origem: Literal["regra", "comparacao"]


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


class VisitaFila(VisitaRegistro):
    nome_ficticio: str


class ValidacaoInput(BaseModel):
    revisor: str
    status: Status
    prioridade_final: Prioridade
    conduta: str
    observacao: str = ""
