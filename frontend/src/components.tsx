import type { ReactNode } from 'react'
import type { IndicadorMunicipal, Prioridade, Status, StatusTarefa } from './types'
import { PRIORIDADE_LABEL, STATUS_LABEL, TAREFA_LABEL } from './types'

export function BadgePrioridade({ p }: { p: Prioridade }) {
  return <span className={`badge p-${p}`}>{PRIORIDADE_LABEL[p]}</span>
}

export function BadgeStatus({ s }: { s: Status }) {
  return <span className={`badge s-${s}`}>{STATUS_LABEL[s]}</span>
}

export function BadgeTarefa({ s }: { s: StatusTarefa }) {
  return <span className={`badge t-${s}`}>{TAREFA_LABEL[s]}</span>
}

export function iniciais(nome: string): string {
  const partes = nome.replace(/\(.*?\)/g, '').split(/\s+/).filter((p) => p && !/^(dona|seu|sr\.?|sra\.?|de|da|do|dos|das)$/i.test(p))
  return (partes.slice(0, 2).map((p) => p[0]).join('') || nome[0] || '?').toUpperCase()
}

export function Avatar({ nome, p, grande }: { nome: string; p?: Prioridade; grande?: boolean }) {
  return <span className={`avatar ${p ? `p-${p}` : ''} ${grande ? 'grande' : ''}`} aria-hidden>{iniciais(nome)}</span>
}

export function tempoDesde(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (min < 60) return `Há ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `Há ${h}h`
  const d = Math.round(h / 24)
  return `Há ${d} ${d === 1 ? 'dia' : 'dias'}`
}

export function IconeCasa({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />
      <path d="M12 10v6M9 13h6" />
    </svg>
  )
}

export function IconeMic({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  )
}

const num = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })

export function IndicadorCard({ i, municipio, capital, extra }: { i: IndicadorMunicipal; municipio: string; capital?: string; extra?: ReactNode }) {
  const linhas = [
    { rotulo: municipio, valor: i.valor, destaque: true },
    ...(i.capital != null ? [{ rotulo: capital ?? 'Capital', valor: i.capital, destaque: false }] : []),
    ...(i.estado != null ? [{ rotulo: 'Estado', valor: i.estado, destaque: false }] : []),
    ...(i.brasil != null ? [{ rotulo: 'Brasil', valor: i.brasil, destaque: false }] : []),
  ]
  const max = Math.max(...linhas.map((l) => l.valor)) || 1
  return (
    <div className="indicador">
      <span className="indicador-tema">{i.tema}</span>
      <strong className="indicador-valor">{num(i.valor)} <small>{i.unidade}</small></strong>
      <span className="indicador-titulo">{i.titulo}</span>
      {linhas.length > 1 && (
        <ul className="barras" aria-label="Comparação">
          {linhas.map((l) => (
            <li key={l.rotulo} className={l.destaque ? 'destaque' : ''}>
              <span>{l.rotulo}</span>
              <span className="barra"><span style={{ transform: `scaleX(${l.valor / max})` }} /></span>
              <b>{num(l.valor)}</b>
            </li>
          ))}
        </ul>
      )}
      {extra}
      <span className="indicador-fonte">{i.fonte}, {i.ano}</span>
    </div>
  )
}
