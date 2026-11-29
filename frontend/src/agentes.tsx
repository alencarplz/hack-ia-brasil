import { useEffect, useState, type ReactElement } from 'react'
import type { VisitaRegistro } from './types'

const PRIORIDADE_TXT = { revisao_prioritaria: 'Revisão prioritária', atencao: 'Atenção', acompanhamento: 'Acompanhamento' } as const

export interface Agente {
  id: string
  nome: string
  papel: string
  usa: string
  icone: ReactElement
}

const svg = (d: ReactElement) => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{d}</svg>

export const AGENTES: Agente[] = [
  { id: 'escuta', nome: 'Escuta', papel: 'Transcreve o áudio do ACS', usa: 'Whisper local ou Gemini', icone: svg(<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>) },
  { id: 'ficha', nome: 'Ficha', papel: 'Organiza o relato na ficha', usa: 'Gemini, ou regras locais sem chave', icone: svg(<><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h4" /></>) },
  { id: 'sinais', nome: 'Sinais', papel: 'Aponta os alertas e explica o porquê', usa: 'Regras explicáveis', icone: svg(<><path d="M12 3 2 20h20L12 3z" /><path d="M12 10v4M12 17h.01" /></>) },
  { id: 'prioridade', nome: 'Prioridade', papel: 'Ordena a fila da UBS', usa: 'Regras explicáveis', icone: svg(<><path d="M4 6h16M4 12h10M4 18h5" /></>) },
  { id: 'territorio', nome: 'Território', papel: 'Atualiza o mapa e a busca ativa', usa: 'Contagens sem nomes', icone: svg(<><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></>) },
  { id: 'retorno', nome: 'Retorno', papel: 'Leva a decisão da UBS ao ACS', usa: 'Decisão da equipe', icone: svg(<><path d="M9 14 4 9l5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-3" /></>) },
]

type Estado = 'espera' | 'trabalhando' | 'feito'

function resultadoDe(id: string, v: VisitaRegistro): string {
  switch (id) {
    case 'escuta': return v.audio ? `Transcrito por ${v.audio.transcrito_por ?? 'IA'}` : 'Relato digitado, sem áudio'
    case 'ficha': return `Por ${v.ficha_por ?? 'regras locais'} · ${v.ficha.sintomas.length} sintoma${v.ficha.sintomas.length === 1 ? '' : 's'}`
    case 'sinais': return v.alertas.length ? `${v.alertas.length} alerta${v.alertas.length === 1 ? '' : 's'} com explicação` : 'Nenhum alerta'
    case 'prioridade': return `${PRIORIDADE_TXT[v.prioridade]} na fila da UBS`
    case 'territorio': return 'Mapa de calor e busca ativa já contam esta visita'
    default: return v.status === 'pendente' ? 'Aguardando a decisão da UBS' : 'Decisão enviada ao ACS'
  }
}

/** Equipe de agentes: em "demo" percorre as etapas; com uma visita mostra o que cada agente fez de fato. */
export function EquipeAgentes({ modo, visita, comAudio }: { modo: 'demo' | 'enviando' | 'pronto'; visita?: VisitaRegistro | null; comAudio?: boolean }) {
  const [passo, setPasso] = useState(0)
  useEffect(() => {
    if (modo !== 'demo') return
    const t = window.setInterval(() => setPasso((p) => (p + 1) % (AGENTES.length + 2)), 1100)
    return () => window.clearInterval(t)
  }, [modo])

  const estado = (i: number, id: string): Estado => {
    if (modo === 'pronto') return id === 'retorno' && visita?.status === 'pendente' ? 'espera' : 'feito'
    if (modo === 'enviando') return id === 'ficha' || (id === 'escuta' && comAudio) ? 'trabalhando' : 'espera'
    return i < passo ? 'feito' : i === passo ? 'trabalhando' : 'espera'
  }

  return (
    <section className={`equipe-agentes modo-${modo}`} aria-label="Equipe de agentes de IA">
      <header>
        <span className="pulso-ia" aria-hidden />
        <strong>Equipe de agentes</strong>
        <small>{modo === 'demo' ? 'como cada visita é organizada' : modo === 'enviando' ? 'trabalhando na sua visita…' : 'o que cada agente fez'}</small>
      </header>
      <ol>
        {AGENTES.map((a, i) => {
          const e = estado(i, a.id)
          return (
            <li key={a.id} className={`agente ${e}`} style={{ ['--i' as string]: i }}>
              <span className="agente-icone">{a.icone}</span>
              <span className="agente-texto">
                <b>{a.nome}</b>
                <span>{modo === 'pronto' && visita ? resultadoDe(a.id, visita) : a.papel}</span>
                <small>{a.usa}</small>
              </span>
              <span className="agente-estado" aria-label={e === 'feito' ? 'feito' : e === 'trabalhando' ? 'trabalhando' : 'aguardando'}>
                {e === 'feito' ? '✓' : e === 'trabalhando' ? <i className="pontos"><i /><i /><i /></i> : ''}
              </span>
            </li>
          )
        })}
      </ol>
      <footer>A IA sugere, a equipe valida. Não é diagnóstico.</footer>
    </section>
  )
}

/** Ilustração de ACS indo de porta em porta, com o relato chegando à UBS. */
export function BannerACS() {
  return (
    <svg className="banner-acs" viewBox="0 0 520 220" role="img" aria-label="Agentes comunitários de saúde visitando as casas do bairro">
      <defs>
        <linearGradient id="ceu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1d3a8a" /><stop offset="1" stopColor="#24508f" /></linearGradient>
        <linearGradient id="colete" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3b6cff" /><stop offset="1" stopColor="#16b380" /></linearGradient>
      </defs>
      <rect width="520" height="220" rx="20" fill="url(#ceu)" />
      <circle cx="455" cy="44" r="20" fill="#fde68a" opacity=".9" />
      <g className="banner-casas">
        <g transform="translate(18 74)"><path d="M0 46 42 10l42 36v70H0z" fill="#f8fafc" /><path d="M-6 50 42 6l48 44" stroke="#f97316" strokeWidth="9" fill="none" strokeLinejoin="round" /><rect x="30" y="76" width="24" height="40" rx="3" fill="#0f766e" /><rect x="8" y="58" width="16" height="14" rx="2" fill="#93c5fd" /><rect x="60" y="58" width="16" height="14" rx="2" fill="#93c5fd" /></g>
        <g transform="translate(150 88)"><path d="M0 36 34 8l34 28v66H0z" fill="#fef3c7" /><path d="M-5 40 34 4l39 36" stroke="#ef4444" strokeWidth="8" fill="none" strokeLinejoin="round" /><rect x="24" y="66" width="20" height="36" rx="3" fill="#1e40af" /><path className="porta-aberta" d="M24 66h20v36H24z" fill="#fde68a" /></g>
        <g transform="translate(372 64)"><rect x="0" y="22" width="128" height="104" rx="6" fill="#ecfdf5" /><rect x="-6" y="12" width="140" height="16" rx="5" fill="#16b380" /><rect x="52" y="-6" width="24" height="24" rx="5" fill="#fff" /><path d="M64 0v12M58 6h12" stroke="#16b380" strokeWidth="4" strokeLinecap="round" /><text x="64" y="58" textAnchor="middle" fontSize="20" fontWeight="800" fill="#0f766e" fontFamily="inherit">UBS</text><rect x="48" y="86" width="32" height="40" rx="3" fill="#0f766e" /></g>
      </g>
      <rect x="0" y="190" width="520" height="30" fill="#0f2a5c" />
      <path d="M0 198h520" stroke="#64748b" strokeWidth="2" strokeDasharray="14 12" opacity=".5" />
      <g className="sinal-relato" fill="none" stroke="#5eead4" strokeWidth="3" strokeLinecap="round">
        <path d="M300 96q36-40 72-26" strokeDasharray="6 8" />
        <circle cx="300" cy="96" r="5" fill="#5eead4" stroke="none" />
      </g>
      <g className="acs acs-1" transform="translate(110 112)">
        <circle cx="14" cy="10" r="9" fill="#a16207" /><path d="M5 8q9-10 18 0" fill="#1f2937" />
        <path d="M2 30q12-12 24 0v34H2z" fill="url(#colete)" /><path d="M8 64v18M20 64v18" stroke="#1e293b" strokeWidth="6" strokeLinecap="round" />
        <rect x="24" y="34" width="12" height="16" rx="2" fill="#fff" /><path d="M27 40h6M27 44h4" stroke="#94a3b8" strokeWidth="1.5" />
        <path d="M-2 36 4 54" stroke="#0f766e" strokeWidth="5" strokeLinecap="round" /><rect x="-8" y="48" width="14" height="14" rx="3" fill="#0f766e" />
      </g>
      <g className="acs acs-2" transform="translate(262 108)">
        <circle cx="14" cy="10" r="9" fill="#78350f" /><path d="M4 10q2-12 20-4v6q-10-6-20-2" fill="#111827" />
        <path d="M2 30q12-12 24 0v34H2z" fill="url(#colete)" /><path d="M8 64v20M20 64v20" stroke="#1e293b" strokeWidth="6" strokeLinecap="round" />
        <rect x="26" y="22" width="11" height="18" rx="2.5" fill="#0f172a" /><rect x="28" y="25" width="7" height="11" rx="1" fill="#5eead4" />
        <path d="M24 38l4-6" stroke="#78350f" strokeWidth="5" strokeLinecap="round" />
      </g>
      <text x="26" y="40" fontSize="15" fontWeight="700" fill="#e0f2fe" fontFamily="inherit">Agentes Comunitários de Saúde</text>
      <text x="26" y="60" fontSize="12" fill="#bfdbfe" fontFamily="inherit">de porta em porta, todos os dias</text>
    </svg>
  )
}
