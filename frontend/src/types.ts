export type Prioridade = 'acompanhamento' | 'atencao' | 'revisao_prioritaria'
export type Status = 'pendente' | 'revisado' | 'encaminhado'

export interface Paciente {
  id: string
  nome_ficticio: string
  idade: number
  grupo: 'idoso_acamado' | 'cronico' | 'gestante' | 'vulnerabilidade_social' | 'geral'
  condicoes: string[]
  microarea: string
  endereco?: string | null
}

export interface FichaIA {
  mobilidade: string
  sintomas: string[]
  adesao_medicacao: string
  necessidade_relatada: string
  proximo_acompanhamento: string
  resumo: string
  campos_ausentes: string[]
  informacoes_adicionais?: string[]
}

export interface Alerta {
  categoria: Prioridade
  motivo: string
  trecho: string
  origem: 'regra' | 'comparacao' | 'social'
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
  ciente_acs_em?: string | null
}

export interface EnvioACS {
  visita_id: string
  protocolo: string
  nome_ficticio: string
  data: string
  prioridade: Prioridade
  etapa: 'enviada' | 'recebida' | 'decidida' | 'ciente'
  confirmada_ubs_em?: string | null
  confirmada_ubs_por?: string | null
  decidida_em?: string | null
  ciente_acs_em?: string | null
  minutos_sem_confirmacao?: number | null
  alerta_sem_confirmacao: boolean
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
  id_local?: string | null
  recebida_em?: string | null
  origem_relato?: 'texto' | 'audio' | 'audio_e_texto'
  audio?: RegistroAudio | null
  ficha_por?: string | null
  editada_em?: string | null
  editada_por?: string | null
  decisoes_sugeridas?: DecisaoSugerida[]
  canal?: 'app' | 'whatsapp'
  confirmada_ubs_em?: string | null
  confirmada_ubs_por?: string | null
  ciente_acs_em?: string | null
  ciente_acs_por?: string | null
}

export interface DecisaoSugerida {
  acao: string
  motivo: string
  prazo: string
  responsavel: string
  tarefa_acs: string
}

export interface RegistroAudio {
  origem: 'gravacao' | 'arquivo'
  nome_arquivo?: string | null
  formato: string
  tamanho_kb: number
  duracao_s?: number | null
  transcricao: string
  transcrito_por?: string | null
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
  tarefas_acs?: string[]
}

export type StatusTarefa = 'aberta' | 'feita' | 'nao_feita'

export interface Tarefa {
  id: string
  paciente_id: string
  visita_id: string
  descricao: string
  criada_em: string
  criada_por: string
  status: StatusTarefa
  concluida_em: string | null
  concluida_por: string | null
  observacao: string
}

export const TAREFA_LABEL: Record<StatusTarefa, string> = {
  aberta: 'Aberta',
  feita: 'Feita',
  nao_feita: 'Não feita',
}

export interface SinalColetivo {
  motivo: string
  casas: number
  pacientes: string[]
  desde: string
  ate: string
}

export interface MicroareaRadar {
  microarea: string
  pacientes: number
  visitas_janela: number
  prioritarios: number
  pendentes: number
  motivos: Record<string, number>
  sinais_coletivos: SinalColetivo[]
}

export interface ItemRoteiro {
  paciente_id: string
  nome_ficticio: string
  idade: number
  grupo: string
  endereco?: string | null
  tipo: 'pedido_ubs' | 'busca_ativa'
  gravidade: Prioridade
  motivos: string[]
  dias_sem_visita: number | null
  ultima_visita_id: string | null
  horario?: string | null
  duracao_min?: number
}

export interface RespostaUBS {
  visita_id: string
  paciente_id: string
  nome_ficticio: string
  data: string
  revisor: string
  status: Status
  prioridade_final: Prioridade
  conduta: string
  observacao: string
}

export interface MeuDia {
  envios?: EnvioACS[]
  acs?: string[]
  inicio?: string
  fim_previsto?: string | null
  para_amanha?: number
  microarea: string
  roteiro: ItemRoteiro[]
  respostas: RespostaUBS[]
  numeros: { pessoas: number; visitas_mes: number; aguardando_revisao: number; pedidos_abertos: number; no_roteiro: number }
}

export interface ItemBuscaAtiva {
  paciente_id: string
  nome_ficticio: string
  microarea: string
  grupo: string
  dias_sem_visita: number | null
  ultima_visita_id: string | null
  gravidade: Prioridade
  motivos: string[]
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

export const MICROAREAS = [
  'Mangabeira',
  'Cruz das Armas',
  'Bairro dos Estados',
  'Valentina',
  'José Américo',
  'Bancários',
  'Cristo Redentor',
  'Torre',
  'Mandacaru',
  'Alto do Mateus',
  'Oitizeiro',
  'Jaguaribe',
  'Manaíra',
  'Tambaú',
  'Bessa',
  'Altiplano',
  'Castelo Branco',
  'Água Fria',
  'Ernesto Geisel',
  'Gramame',
  'Centro',
  'Roger',
  'Bairro das Indústrias',
  'Costa e Silva',
] as const

export interface VisitaEdicao {
  relato: string
  mobilidade: string
  sintomas: string[]
  adesao_medicacao: string
  necessidade_relatada: string
  proximo_acompanhamento: string
  resumo: string
  informacoes_adicionais?: string[]
}

export const CAMPO_LABEL: Record<string, string> = {
  mobilidade: 'Mobilidade',
  sintomas: 'Sintomas mencionados',
  adesao_medicacao: 'Adesão / medicação',
  necessidade_relatada: 'Necessidade relatada',
  proximo_acompanhamento: 'Próximo acompanhamento',
  informacoes_adicionais: 'Outras informações',
}

export interface Usuario {
  nome: string
  papel: 'acs' | 'ubs'
  login?: string
  microarea?: string | null
}

export interface CadastroNovo {
  nome: string
  login: string
  papel: 'acs' | 'ubs'
  microarea?: string
  senha: string
  codigo?: string
}

export interface Sessao {
  login_obrigatorio: boolean
  usuario: Usuario | null
}

export interface IndicadorMunicipal {
  id: string
  titulo: string
  tema: string
  valor: number
  unidade: string
  ano: number
  fonte: string
  capital?: number | null
  estado?: number | null
  brasil?: number | null
}

export interface ContextoMunicipal {
  indicador: IndicadorMunicipal
  por_que: string
  municipio: string
  uf: string
  capital: string
}

export interface Estado {
  sigla: string
  nome: string
}

export interface Municipio {
  ibge: string
  nome: string
}

export interface MunicipioEscolhido {
  uf: string
  ibge: string
}

export const MUNICIPIO_PADRAO: MunicipioEscolhido = { uf: 'PB', ibge: '2507507' }

export interface ResumoObservatorio {
  municipio: string
  uf: string
  codigo_ibge: string
  consultado_em: string
  capital: string
  fonte: string
  url: string
  indicadores: { indicador: IndicadorMunicipal; pacientes_no_territorio: string[] }[]
}

export interface PacienteNovo {
  nome: string
  idade: number
  condicoes: string[]
  endereco: string
  microarea: string
  gestante: boolean
}

export interface CategoriaCalor {
  id: string
  nome: string
}

export interface AreaCalor {
  microarea: string
  lat: number
  lng: number
  pessoas: number
  contagens: Record<string, number>
}

export interface MapaCalor {
  categorias: CategoriaCalor[]
  microareas: AreaCalor[]
}

export interface RespostaWhatsApp {
  respostas: string[]
  pacientes?: { id: string; titulo: string; descricao: string }[]
  visita_id?: string
  prioridade?: Prioridade
}
