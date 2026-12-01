import { useEffect, useState } from 'react'
import { api, ErroApi } from './api'
import type { VisitaRegistro } from './types'

export interface EnvioPendente {
  id_local: string
  paciente_id: string
  paciente_nome: string
  texto: string
  audio: Blob | null
  registrada_em: string
  dono?: string | null
  erro?: string
}

export interface EnvioRecebido {
  id_local: string
  visita_id: string
  paciente_nome: string
  registrada_em: string
  recebida_em: string
}

export const EVENTO_FILA = 'copiloto:fila-offline'
const BANCO = 'copiloto-offline'
const STORE = 'envios'
const CHAVE_RECEBIDAS = 'copiloto:recebidas'
export const CACHE_PACIENTES = 'copiloto:pacientes'
const STATUS_TEMPORARIOS = new Set([401, 408, 425, 429, 500, 502, 503, 504])

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, falha) => {
    const r = indexedDB.open(BANCO, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id_local' })
    r.onsuccess = () => ok(r.result)
    r.onerror = () => falha(r.error)
  })
}

async function noStore<T>(modo: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrir()
  return new Promise((ok, falha) => {
    const tx = db.transaction(STORE, modo)
    const r = fn(tx.objectStore(STORE))
    tx.oncomplete = () => { db.close(); ok(r.result) }
    tx.onerror = () => { db.close(); falha(tx.error) }
  })
}

const avisar = () => window.dispatchEvent(new Event(EVENTO_FILA))

let dono: string | null = null

/** Só a conta que registrou a visita a envia: outra pessoa no mesmo aparelho não assina pelo colega. */
export function definirDono(d: string | null) {
  dono = d
  avisar()
}

export const donoAtual = () => dono
export const eDoDono = (e: EnvioPendente) => (e.dono ?? null) === dono

export function limparDadosLocais() {
  localStorage.removeItem(CACHE_PACIENTES)
  localStorage.removeItem(CHAVE_RECEBIDAS)
  Object.keys(localStorage).filter((k) => k.startsWith('copiloto:meu-dia')).forEach((k) => localStorage.removeItem(k))
  avisar()
}

export async function listarPendentes(): Promise<EnvioPendente[]> {
  const lista = await noStore('readonly', (s) => s.getAll() as IDBRequest<EnvioPendente[]>)
  return lista.sort((a, b) => a.registrada_em.localeCompare(b.registrada_em))
}

export async function guardar(e: EnvioPendente) {
  await noStore('readwrite', (s) => s.put(e))
  avisar()
}

export async function descartar(idLocal: string) {
  await noStore('readwrite', (s) => s.delete(idLocal))
  avisar()
}

export function listarRecebidas(): EnvioRecebido[] {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_RECEBIDAS) ?? '[]')
  } catch {
    return []
  }
}

function registrarRecebida(r: EnvioRecebido) {
  const lista = [r, ...listarRecebidas().filter((x) => x.id_local !== r.id_local)].slice(0, 10)
  localStorage.setItem(CHAVE_RECEBIDAS, JSON.stringify(lista))
}

export function novoIdLocal(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

export const falhaTemporaria = (e: unknown) => !(e instanceof ErroApi) || STATUS_TEMPORARIOS.has(e.status)

export async function enviarVisita(e: EnvioPendente): Promise<VisitaRegistro> {
  const form = new FormData()
  form.append('paciente_id', e.paciente_id)
  form.append('id_local', e.id_local)
  form.append('registrada_em', e.registrada_em)
  if (e.texto) form.append('relato_texto', e.texto)
  if (e.audio) {
    form.append('audio', e.audio, e.audio instanceof File ? e.audio.name : 'relato.webm')
    form.append('origem_audio', e.audio instanceof File ? 'arquivo' : 'gravacao')
  }
  const v = await api.criarVisita(form)
  registrarRecebida({
    id_local: e.id_local,
    visita_id: v.id,
    paciente_nome: e.paciente_nome,
    registrada_em: e.registrada_em,
    recebida_em: v.recebida_em ?? new Date().toISOString(),
  })
  return v
}

let emAndamento: Promise<void> | null = null

export function sincronizar(): Promise<void> {
  emAndamento ??= (async () => {
    try {
      for (const e of await listarPendentes()) {
        if (e.erro || !eDoDono(e)) continue
        try {
          await enviarVisita(e)
          await descartar(e.id_local)
        } catch (err) {
          if (falhaTemporaria(err)) {
            if (!(err instanceof ErroApi) || err.status === 401) break
            continue
          }
          await guardar({ ...e, erro: (err as Error).message })
        }
      }
    } catch {
      // IndexedDB indisponível: nada a sincronizar.
    } finally {
      emAndamento = null
      avisar()
    }
  })()
  return emAndamento
}

export function useFilaOffline() {
  const [pendentes, setPendentes] = useState<EnvioPendente[]>([])
  const [recebidas, setRecebidas] = useState<EnvioRecebido[]>(listarRecebidas)
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const atualizar = () => {
      listarPendentes().then(setPendentes).catch(() => setPendentes([]))
      setRecebidas(listarRecebidas())
    }
    const ficouOnline = () => { setOnline(true); sincronizar() }
    const ficouOffline = () => setOnline(false)
    atualizar()
    window.addEventListener(EVENTO_FILA, atualizar)
    window.addEventListener('online', ficouOnline)
    window.addEventListener('offline', ficouOffline)
    return () => {
      window.removeEventListener(EVENTO_FILA, atualizar)
      window.removeEventListener('online', ficouOnline)
      window.removeEventListener('offline', ficouOffline)
    }
  }, [])
  return { pendentes, recebidas, online }
}
