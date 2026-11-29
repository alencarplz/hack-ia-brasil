import type { CadastroNovo, MeuDia, ContextoMunicipal, MapaCalor, Estado, Municipio, ItemBuscaAtiva, ResumoObservatorio, MicroareaRadar, Paciente, PacienteNovo, Sessao, Tarefa, Usuario, Prioridade, Status, ValidacaoInput, VisitaEdicao, VisitaFila, VisitaRegistro, RespostaWhatsApp } from './types'

const API_URL = import.meta.env.VITE_API_URL ?? '/api'

export const EVENTO_SESSAO_EXPIRADA = 'copiloto:sessao-expirada'

export class ErroRede extends Error {}

export class ErroApi extends Error {
  status: number
  constructor(mensagem: string, status: number) {
    super(mensagem)
    this.status = status
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  headers.set('X-Requested-With', 'copiloto')
  let res: Response
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, headers, credentials: 'include' })
  } catch {
    throw new ErroRede('Sem conexão com o servidor')
  }
  if (res.status === 401 && path !== '/login') window.dispatchEvent(new Event(EVENTO_SESSAO_EXPIRADA))
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    const detalhe = Array.isArray(body.detail) ? body.detail.map((d: { msg?: string }) => d.msg).join('; ') : body.detail
    throw new ErroApi(detalhe || `Erro ${res.status}`, res.status)
  }
  return res.status === 204 ? (undefined as T) : res.json()
}

export const api = {
  sessao: () => req<Sessao>('/sessao'),
  login: (login: string, senha: string) =>
    req<Usuario>('/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login, senha }) }),
  cadastro: (c: CadastroNovo) =>
    req<Usuario>('/cadastro', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }),
  microareas: () => req<string[]>('/microareas'),
  logout: () => req<void>('/logout', { method: 'POST' }),
  pacientes: () => req<Paciente[]>('/pacientes'),
  criarPaciente: (p: PacienteNovo) =>
    req<Paciente>('/pacientes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) }),
  visitasPaciente: (id: string) => req<VisitaRegistro[]>(`/pacientes/${id}/visitas`),
  fila: (filtros: { prioridade?: Prioridade | ''; status?: Status | ''; canal?: string }) => {
    const qs = new URLSearchParams()
    if (filtros.prioridade) qs.set('prioridade', filtros.prioridade)
    if (filtros.status) qs.set('status', filtros.status)
    if (filtros.canal) qs.set('canal', filtros.canal)
    return req<VisitaFila[]>(`/fila-ubs?${qs}`)
  },
  visita: (id: string) => req<VisitaRegistro>(`/visitas/${id}`),
  tarefas: (pacienteId: string) => req<Tarefa[]>(`/pacientes/${pacienteId}/tarefas`),
  concluirTarefa: (id: string, status: 'feita' | 'nao_feita', observacao = '') =>
    req<Tarefa>(`/tarefas/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status, observacao }) }),
  radar: () => req<MicroareaRadar[]>('/radar'),
  mapaCalor: () => req<MapaCalor>('/territorio/mapa-calor'),
  roteiros: () => req<MeuDia[]>('/roteiros'),
  meuDia: (microarea?: string) => req<MeuDia>(`/meu-dia${microarea ? `?microarea=${encodeURIComponent(microarea)}` : ''}`),
  buscaAtiva: () => req<ItemBuscaAtiva[]>('/busca-ativa'),
  observatorio: (ibge: string) => req<ResumoObservatorio>(`/observatorio?ibge=${ibge}`),
  contextoMunicipal: (id: string, ibge: string) => req<ContextoMunicipal[]>(`/visitas/${id}/contexto-municipal?ibge=${ibge}`),
  estados: () => req<Estado[]>('/localidades/estados'),
  municipios: (uf: string) => req<Municipio[]>(`/localidades/estados/${uf}/municipios`),
  whatsappStatus: () => req<{ configurado: boolean; token_valido: boolean; acs_autorizados: number }>('/whatsapp/status'),
  simularWhatsApp: (body: { texto: string; microarea: string; paciente_id?: string }) =>
    req<RespostaWhatsApp>('/whatsapp/simular', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  criarVisita: (form: FormData) => req<VisitaRegistro>('/visitas', { method: 'POST', body: form }),
  editarVisita: (id: string, body: VisitaEdicao) =>
    req<VisitaRegistro>(`/visitas/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  confirmarRecebimento: (id: string) => req<VisitaRegistro>(`/visitas/${id}/recebimento`, { method: 'POST' }),
  ciente: (id: string, decididaEm?: string | null) =>
    req<VisitaRegistro>(`/visitas/${id}/ciente${decididaEm ? `?decidida_em=${encodeURIComponent(decididaEm)}` : ''}`, { method: 'POST' }),
  validar: (id: string, body: ValidacaoInput) =>
    req<VisitaRegistro>(`/visitas/${id}/validacao`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
}

// O backend grava a hora local da equipe (America/Recife, UTC-3) sem fuso; a tela mostra sempre nesse fuso.
export const FUSO_EQUIPE = '-03:00'
export const dataDaEquipe = (iso: string) => new Date(/(Z|[+-]\d\d:?\d\d)$/.test(iso) ? iso : `${iso}${FUSO_EQUIPE}`)

export function formatarData(iso: string): string {
  return dataDaEquipe(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Recife' })
}

export const idade = (n: number) => (n === 0 ? 'menos de 1 ano' : n === 1 ? '1 ano' : `${n} anos`)
export const plural = (n: number, um: string, varios: string) => (n === 1 ? um : varios)
