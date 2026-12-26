import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { Avatar, BadgePrioridade, BadgeStatus, Contador, Logo, tempoDesde } from '../components'
import type { Prioridade, Status, Usuario, VisitaFila } from '../types'
import { STATUS_LABEL } from '../types'
import './painel.css'

const GRUPOS: { p: Prioridade; titulo: string; dica: string }[] = [
  { p: 'revisao_prioritaria', titulo: 'Olhar hoje', dica: 'Revisão prioritária' },
  { p: 'atencao', titulo: 'Nesta semana', dica: 'Atenção' },
  { p: 'acompanhamento', titulo: 'Rotina', dica: 'Acompanhamento' },
]

export default function Painel({ usuario }: { usuario: Usuario | null }) {
  const [todos, setTodos] = useState<VisitaFila[]>([])
  const [fila, setFila] = useState<VisitaFila[]>([])
  const [prioridade, setPrioridade] = useState<Prioridade | ''>('')
  const [status, setStatus] = useState<Status | ''>('')
  const [erro, setErro] = useState('')
  const [carregado, setCarregado] = useState(false)
  const [novas, setNovas] = useState<string[]>([])
  const [aviso, setAviso] = useState<VisitaFila | null>(null)
  const conhecidas = useRef<Set<string> | null>(null)
  const [rodada, setRodada] = useState(0)
  const navigate = useNavigate()
  const [microareas, setMicroareas] = useState<Record<string, string>>({})
  useEffect(() => { api.pacientes().then((ps) => setMicroareas(Object.fromEntries(ps.map((p) => [p.id, p.microarea])))).catch(() => {}) }, [])

  useEffect(() => {
    const buscar = () => api.fila({}).then((vs) => {
      const antes = conhecidas.current
      const chegaram = antes ? vs.filter((v) => !antes.has(v.id)) : []
      conhecidas.current = new Set(vs.map((v) => v.id))
      setTodos(vs)
      if (antes) setRodada((r) => r + 1)
      if (chegaram.length) {
        setNovas(chegaram.map((v) => v.id))
        setAviso(chegaram[0])
      }
    }).catch((e) => setErro(e.message))
    buscar()
    const id = setInterval(buscar, 10000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    if (!aviso) return
    const id = setTimeout(() => setAviso(null), 6000)
    return () => clearTimeout(id)
  }, [aviso])

  useEffect(() => {
    api.fila({ prioridade, status }).then((vs) => { setFila(vs); setCarregado(true) }).catch((e) => setErro(e.message))
  }, [prioridade, status, rodada])

  const pendentes = todos.filter((v) => v.status === 'pendente')
  const destaque = pendentes.find((v) => v.prioridade !== 'acompanhamento')
  const primeiroNome = usuario?.nome.replace(/^(enf|dr|dra)\.?\s+/i, '').split(' ')[0]

  return (
    <section className="pn">
      <div className="pn-topo">
        <h1>Olá, {primeiroNome ?? 'equipe'}</h1>
        <div>
          <button className="btn-secundario compacto" onClick={() => navigate('/whatsapp')}>WhatsApp</button>
          <button className="btn-primario pn-gravar" onClick={() => navigate('/registrar')}><span aria-hidden>●</span> Gravar visita</button>
        </div>
      </div>

      <div className="pn-blocos">
        {GRUPOS.map(({ p, titulo, dica }) => (
          <button key={p} type="button" className={`pn-bloco pn-${p}`} aria-pressed={prioridade === p} onClick={() => setPrioridade(prioridade === p ? '' : p)}>
            <Contador valor={todos.filter((v) => v.prioridade === p && (!status || v.status === status)).length} />
            <strong>{titulo}</strong>
            <small>{dica}</small>
          </button>
        ))}
      </div>

      {aviso && (
        <button className="toast-visita" role="status" onClick={() => navigate(`/visitas/${aviso.id}`)}>
          <span className="toast-ponto" aria-hidden />
          <span><strong>Nova visita na fila</strong>{aviso.nome_ficticio}{aviso.canal === 'whatsapp' ? ' · pelo WhatsApp' : ''}</span>
          <BadgePrioridade p={aviso.prioridade} />
        </button>
      )}

      {erro && <p className="erro">Não foi possível carregar a fila: {erro}</p>}

      <div className="pn-barra">
        <span>{pendentes.length} aguardando revisão</span>
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as Status | '')}>
          <option value="">Todos os status</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>

      {!carregado && !erro && <p className="sub">Carregando…</p>}
      {carregado && GRUPOS.map(({ p, titulo }) => {
        const doGrupo = fila.filter((v) => v.prioridade === p)
        if (!doGrupo.length) return null
        return (
          <div key={p}>
            <h2>{titulo}</h2>
            <ul className="pn-lista">
              {doGrupo.map((v) => (
                <li key={v.id}>
                  <button type="button" className={`pn-caso pn-${v.prioridade}${novas.includes(v.id) ? ' nova' : ''}`} onClick={() => navigate(`/visitas/${v.id}`)}>
                    <Avatar nome={v.nome_ficticio} p={v.prioridade} />
                    <span className="pn-nome">
                      <strong>{v.nome_ficticio}</strong>
                      <small>{microareas[v.paciente_id] ? `${microareas[v.paciente_id]} · ` : ''}{tempoDesde(v.data)}{v.canal === 'whatsapp' ? ' · WhatsApp' : ''}{v.audio ? ' · Áudio' : ''}</small>
                    </span>
                    <span className="pn-sinal">
                      {v.alertas[0]?.motivo ?? 'Sem sinais de atenção'}
                      {v.alertas.length > 1 && <b> +{v.alertas.length - 1}</b>}
                    </span>
                    {v.status !== 'pendente' && <BadgeStatus s={v.status} />}
                    <span aria-hidden>→</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
      {carregado && fila.length === 0 && !erro && (
        <div className="vazio-fila">
          <Logo size={44} />
          <strong>{todos.length ? 'Nenhum caso com esses filtros.' : 'A fila está vazia.'}</strong>
        </div>
      )}

      {destaque && (
        <details className="pn-ia">
          <summary>O que a IA encontrou: {destaque.nome_ficticio}</summary>
          <p><strong>Resumo: </strong>{destaque.ficha.resumo}</p>
          <p><strong>Desde a última visita: </strong>{!destaque.comparacao
            ? 'Sem visita anterior para comparar.'
            : destaque.comparacao.diferencas.length
              ? destaque.comparacao.diferencas.join(' ')
              : 'Nenhuma diferença nos campos que os dois relatos trazem; veja a comparação completa na ficha.'}</p>
          {!!destaque.decisoes_sugeridas?.length && (
            <ul>{destaque.decisoes_sugeridas.slice(0, 3).map((d) => <li key={d.acao}><b>{d.prazo}:</b> {d.acao}</li>)}</ul>
          )}
          <p><small>IA sugere, equipe valida. Não é diagnóstico.</small></p>
          <button className="btn-primario compacto" onClick={() => navigate(`/visitas/${destaque.id}`)}>{usuario?.papel === 'acs' ? 'Ver ficha' : 'Validar gravidade'}</button>
        </details>
      )}
    </section>
  )
}
