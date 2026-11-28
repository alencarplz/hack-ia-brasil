export type Prioridade = 'acompanhamento' | 'atencao' | 'revisao_prioritaria'
export type Status = 'pendente' | 'revisado' | 'encaminhado'

export interface Paciente {
  id: string
  nome_ficticio: string
  idade: number
  grupo: 'idoso_acamado' | 'cronico' | 'gestante' | 'vulnerabilidade_social'
  condicoes: string[]
  microarea: string
}

export interface FichaIA {
  mobilidade: string
  sintomas: string[]
  adesao_medicacao: string
  necessidade_relatada: string
  proximo_acompanhamento: string
  resumo: string
  campos_ausentes: string[]
}

export interface Alerta {
  categoria: Prioridade
  motivo: string
  trecho: string
  origem: 'regra' | 'comparacao'
}

export interface Comparacao {
  visita_anterior_id: string | null
  antes: Record<string, unknown>
  agora: Record<string, unknown>
  diferencas: string[]
}

export interface RevisaoLog {
  data: string
  revisor: string
  status: Status
  prioridade_final: Prioridade
  conduta: string
  observacao: string
}

export interface VisitaRegistro {
  id: string
  paciente_id: string
  data: string
  relato_original: string
  ficha: FichaIA
  alertas: Alerta[]
  prioridade: Prioridade
  comparacao: Comparacao | null
  status: Status
  historico_revisao: RevisaoLog[]
}

export interface VisitaFila extends VisitaRegistro {
  nome_ficticio: string
}

export interface ValidacaoInput {
  revisor: string
  status: Status
  prioridade_final: Prioridade
  conduta: string
  observacao: string
}

export const PRIORIDADE_LABEL: Record<Prioridade, string> = {
  revisao_prioritaria: 'Revisão prioritária',
  atencao: 'Atenção',
  acompanhamento: 'Acompanhamento',
}

export const STATUS_LABEL: Record<Status, string> = {
  pendente: 'Pendente',
  revisado: 'Revisado',
  encaminhado: 'Encaminhado',
}

export const CAMPO_LABEL: Record<string, string> = {
  mobilidade: 'Mobilidade',
  sintomas: 'Sintomas mencionados',
  adesao_medicacao: 'Adesão / medicação',
  necessidade_relatada: 'Necessidade relatada',
  proximo_acompanhamento: 'Próximo acompanhamento',
}

export interface Usuario {
  nome: string
  papel: 'acs' | 'ubs'
}

export interface Sessao {
  login_obrigatorio: boolean
  usuario: Usuario | null
}
