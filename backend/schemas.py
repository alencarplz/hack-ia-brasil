import os
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from typing import Annotated, Literal, Optional

from pydantic import BaseModel, Field

Prioridade = Literal["acompanhamento", "atencao", "revisao_prioritaria"]
Status = Literal["pendente", "revisado", "encaminhado"]
Microarea = Literal[
    "Mangabeira",
    "Cruz das Armas",
    "Bairro dos Estados",
    "Valentina",
    "José Américo",
    "Bancários",
    "Cristo Redentor",
    "Torre",
    "Mandacaru",
    "Alto do Mateus",
    "Oitizeiro",
    "Jaguaribe",
    "Manaíra",
    "Tambaú",
    "Bessa",
    "Altiplano",
    "Castelo Branco",
    "Água Fria",
    "Ernesto Geisel",
    "Gramame",
    "Centro",
    "Roger",
    "Bairro das Indústrias",
    "Costa e Silva",
]
StatusTarefa = Literal["aberta", "feita", "nao_feita"]
Grupo = Literal["idoso_acamado", "cronico", "gestante", "vulnerabilidade_social", "geral"]
Canal = Literal["app", "whatsapp"]

ORDEM_PRIORIDADE: dict[str, int] = {"revisao_prioritaria": 3, "atencao": 2, "acompanhamento": 1}



def agora_local() -> datetime:
    """Hora local da equipe (FUSO_HORARIO, padrão America/Recife), sem fuso, como as datas do banco."""
    try:
        fuso = ZoneInfo(os.getenv("FUSO_HORARIO", "America/Recife"))
    except Exception:
        fuso = timezone(timedelta(hours=-3))
    return datetime.now(fuso).replace(tzinfo=None)

class Paciente(BaseModel):
    id: str
    nome_ficticio: str
    idade: int
    grupo: Grupo
    condicoes: list[str] = Field(default_factory=list)
    microarea: str
    endereco: Optional[str] = None


class PacienteNovo(BaseModel):
    nome: Annotated[str, Field(min_length=2, max_length=80)]
    idade: Annotated[int, Field(ge=0, le=120)]
    condicoes: list[Annotated[str, Field(max_length=60)]] = Field(default_factory=list, max_length=10)
    endereco: Annotated[str, Field(max_length=200)] = ""
    microarea: Microarea
    gestante: bool = False


class FichaIA(BaseModel):
    mobilidade: str
    sintomas: list[str]
    adesao_medicacao: str
    necessidade_relatada: str
    proximo_acompanhamento: str
    resumo: str
    campos_ausentes: list[str]
    informacoes_adicionais: list[str] = Field(default_factory=list)


class Alerta(BaseModel):
    categoria: Prioridade
    motivo: str
    trecho: str
    origem: Literal["regra", "comparacao", "social"]


class IndicadorMunicipal(BaseModel):
    id: str
    titulo: str
    tema: str
    valor: float
    unidade: str
    ano: int
    fonte: str
    capital: Optional[float] = None
    estado: Optional[float] = None
    brasil: Optional[float] = None


class ContextoMunicipal(BaseModel):
    indicador: IndicadorMunicipal
    por_que: str
    municipio: str
    uf: str = ""
    capital: str = ""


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


class RegistroAudio(BaseModel):
    origem: Literal["gravacao", "arquivo"]
    nome_arquivo: Optional[str] = None
    formato: str
    tamanho_kb: int
    duracao_s: Optional[float] = None
    transcricao: str = ""
    transcrito_por: Optional[str] = None


class DecisaoSugerida(BaseModel):
    acao: str
    motivo: str
    prazo: str
    responsavel: str = "Equipe"
    tarefa_acs: str = ""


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
    id_local: Optional[str] = None
    recebida_em: Optional[str] = None
    origem_relato: Literal["texto", "audio", "audio_e_texto"] = "texto"
    audio: Optional[RegistroAudio] = None
    ficha_por: Optional[str] = None
    editada_em: Optional[str] = None
    editada_por: Optional[str] = None
    decisoes_sugeridas: list[DecisaoSugerida] = Field(default_factory=list)
    canal: Canal = "app"
    confirmada_ubs_em: Optional[str] = None
    confirmada_ubs_por: Optional[str] = None
    ciente_acs_em: Optional[str] = None
    ciente_acs_por: Optional[str] = None


class VisitaEdicao(BaseModel):
    relato: Annotated[str, Field(min_length=1, max_length=5000)]
    mobilidade: Annotated[str, Field(max_length=1000)]
    sintomas: list[Annotated[str, Field(max_length=500)]] = Field(default_factory=list, max_length=30)
    adesao_medicacao: Annotated[str, Field(max_length=1000)]
    necessidade_relatada: Annotated[str, Field(max_length=1000)]
    proximo_acompanhamento: Annotated[str, Field(max_length=1000)]
    resumo: Annotated[str, Field(max_length=1000)]
    informacoes_adicionais: Optional[list[Annotated[str, Field(max_length=2000)]]] = Field(default=None, max_length=30)


class VisitaFila(VisitaRegistro):
    nome_ficticio: str


class ValidacaoInput(BaseModel):
    revisor: Annotated[str, Field(max_length=80)]
    status: Status
    prioridade_final: Prioridade
    conduta: Annotated[str, Field(max_length=2000)]
    observacao: Annotated[str, Field(max_length=1000)] = ""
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
