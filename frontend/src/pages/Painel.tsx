import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { Avatar, BadgePrioridade, BadgeStatus, Contador, tempoDesde } from '../components'
import type { Prioridade, Status, Usuario, VisitaFila } from '../types'
import { PRIORIDADE_LABEL, STATUS_LABEL } from '../types'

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
  const prioritarios = pendentes.filter((v) => v.prioridade === 'revisao_prioritaria').length
  const viaWhats = todos.filter((v) => v.canal === 'whatsapp').length
  const destaque = pendentes.find((v) => v.prioridade !== 'acompanhamento')
  const primeiroNome = usuario?.nome.replace(/^(enf|dr|dra)\.?\s+/i, '').split(' ')[0]
  const hoje = new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <section>
      <div className="saudacao">
        <div>
          <h1>Olá, {primeiroNome ?? 'equipe'}!</h1>
          <p className="sub">Aqui está o resumo das visitas que chegaram dos ACS.</p>
        </div>
        <div className="saudacao-acoes">
          <span className="sub">{hoje}</span>
          <div>
            <button className="btn-secundario compacto" onClick={() => navigate('/whatsapp')}>WhatsApp do ACS</button>
            <button className="btn-primario compacto" onClick={() => navigate('/registrar')}>+ Registrar visita</button>
          </div>
        </div>
      </div>

      <div className="hero-painel">
        <div className="hero-texto">
          <span className="ao-vivo"><i aria-hidden />Ao vivo</span>
          <h2>Fila da UBS</h2>
          <p>Visitas do app e do WhatsApp chegam aqui, já ordenadas por prioridade.</p>
        </div>
        <div className="hero-numeros">
          <div><Contador valor={todos.length} /><small>Visitas na fila</small></div>
          <div><Contador valor={pendentes.length} /><small>Aguardando revisão</small></div>
          <div className="risco"><Contador valor={prioritarios} /><small>Revisão prioritária</small></div>
          <div className="whats"><Contador valor={viaWhats} /><small>Pelo WhatsApp</small></div>
        </div>
      </div>

      {aviso && (
        <button className="toast-visita" role="status" onClick={() => navigate(`/visitas/${aviso.id}`)}>
          <span className="toast-ponto" aria-hidden />
          <span><strong>Nova visita na fila</strong>{aviso.nome_ficticio}{aviso.canal === 'whatsapp' ? ' · pelo WhatsApp' : ''}</span>
          <BadgePrioridade p={aviso.prioridade} />
        </button>
      )}

      {erro && <p className="erro">Não foi possível carregar a fila: {erro}</p>}

      <div className="painel lista-casos">
        <div className="lista-topo">
          <h2>Casos para revisar</h2>
          <div className="filtros">
            <select aria-label="Prioridade" value={prioridade} onChange={(e) => setPrioridade(e.target.value as Prioridade | '')}>
              <option value="">Todas as prioridades</option>
              {Object.entries(PRIORIDADE_LABEL).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as Status | '')}>
              <option value="">Todos os status</option>
              {Object.entries(STATUS_LABEL).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
        </div>
        <ul className="casos">
          {!carregado && [0, 1, 2, 3].map((i) => (
            <li key={`esq-${i}`} className="caso esqueleto" aria-hidden><span className="esq-avatar" /><span className="esq-linhas"><i /><i /></span></li>
          ))}
          {fila.map((v, i) => (
            <li key={v.id} className={`caso p-${v.prioridade}${novas.includes(v.id) ? ' nova' : ''}`} style={{ '--i': Math.min(i, 10) } as React.CSSProperties} onClick={() => navigate(`/visitas/${v.id}`)}>
              <Avatar nome={v.nome_ficticio} p={v.prioridade} />
              <div className="caso-info">
                <div className="caso-nome">
                  <strong>{v.nome_ficticio}</strong>
                  <BadgePrioridade p={v.prioridade} />
                  {v.status !== 'pendente' && <BadgeStatus s={v.status} />}
                  {v.audio && <span className="tag-audio">Áudio</span>}
                  {v.canal === 'whatsapp' && <span className="tag-audio tag-whats">WhatsApp</span>}
                </div>
                <span className="sub">{v.alertas.slice(0, 2).map((a) => a.motivo).join(' • ') || 'Sem sinais de atenção'}</span>
              </div>
              <span className="sub quando">{tempoDesde(v.data)}</span>
              <button className="btn-escuro">Ver detalhes →</button>
            </li>
          ))}
          {carregado && fila.length === 0 && !erro && <li className="vazio">Nenhum caso com esses filtros.</li>}
        </ul>
      </div>

      {destaque && (
        <div className="painel achado">
          <h2>{destaque.nome_ficticio}: o que a IA encontrou</h2>
          <div className="caixa-nevoa">
            <strong>Mudança desde a última visita</strong>
            <span>{!destaque.comparacao
                ? 'Sem visita anterior para comparar.'
                : destaque.comparacao.diferencas.length
                  ? destaque.comparacao.diferencas.join(' ')
                  : 'Nenhuma diferença nos campos que os dois relatos trazem; veja a comparação completa na ficha.'}</span>
          </div>
          <div className="caixa-azul">
            <strong>Resumo da IA</strong>
            <span>{destaque.ficha.resumo}</span>
          </div>
          {!!destaque.decisoes_sugeridas?.length && (
            <div className="caixa-decisoes">
              <strong>Próximos passos sugeridos</strong>
              <ul>
                {destaque.decisoes_sugeridas.slice(0, 3).map((d) => (
                  <li key={d.acao}><span className={`decisao-prazo mini ${d.prazo === 'Hoje' ? 'hoje' : d.prazo === 'Até 7 dias' ? 'semana' : ''}`}>{d.prazo}</span> {d.acao}</li>
                ))}
              </ul>
            </div>
          )}
          <button className="btn-primario compacto" onClick={() => navigate(`/visitas/${destaque.id}`)}>{usuario?.papel === 'acs' ? 'Ver ficha' : 'Validar gravidade'}</button>
        </div>
      )}
    </section>
  )
}
