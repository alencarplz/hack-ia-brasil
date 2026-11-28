import type { Prioridade, Status, StatusTarefa } from './types'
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
