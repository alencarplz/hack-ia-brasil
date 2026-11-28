import type { Paciente, Usuario, Prioridade, Status, ValidacaoInput, VisitaFila, VisitaRegistro } from './types'

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'

export const TOKEN_KEY = 'copiloto-token'

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const token = localStorage.getItem(TOKEN_KEY)
  const headers = new Headers(init?.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const res = await fetch(`${API_URL}${path}`, { ...init, headers })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.detail ?? `Erro ${res.status}`)
  }
  return res.json()
}

export const api = {
  me: () => req<Usuario | null>('/me'),
  pacientes: () => req<Paciente[]>('/pacientes'),
  visitasPaciente: (id: string) => req<VisitaRegistro[]>(`/pacientes/${id}/visitas`),
  fila: (filtros: { prioridade?: Prioridade | ''; status?: Status | '' }) => {
    const qs = new URLSearchParams()
    if (filtros.prioridade) qs.set('prioridade', filtros.prioridade)
    if (filtros.status) qs.set('status', filtros.status)
    return req<VisitaFila[]>(`/fila-ubs?${qs}`)
  },
  visita: (id: string) => req<VisitaRegistro>(`/visitas/${id}`),
  criarVisita: (form: FormData) => req<VisitaRegistro>('/visitas', { method: 'POST', body: form }),
  validar: (id: string, body: ValidacaoInput) =>
    req<VisitaRegistro>(`/visitas/${id}/validacao`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
}

export function formatarData(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}
