import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import type { Paciente, Prioridade, Status, VisitaFila } from '../types'
import { PRIORIDADE_LABEL, STATUS_LABEL } from '../types'
import { Avatar, BadgePrioridade, BadgeStatus, Contador, tempoDesde } from '../components'

type StatusMeta = { configurado: boolean; token_valido: boolean; acs_autorizados: number }

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export default function WhatsApp() {
  const [visitas, setVisitas] = useState<VisitaFila[]>([])
  const [pacientes, setPacientes] = useState<Paciente[]>([])
  const [meta, setMeta] = useState<StatusMeta | null>(null)
  const [carregado, setCarregado] = useState(false)
  const [erro, setErro] = useState('')
  const [microarea, setMicroarea] = useState('')
  const [prioridade, setPrioridade] = useState<Prioridade | ''>('')
  const [status, setStatus] = useState<Status | ''>('')
  const [busca, setBusca] = useState('')
  const navigate = useNavigate()

  useEffect(() => {
    api.pacientes().then(setPacientes).catch(() => {})
    api.whatsappStatus().then(setMeta).catch(() => {})
    const buscar = () => api.fila({}).then((vs) => { setVisitas(vs.filter((v) => v.canal === 'whatsapp')); setCarregado(true) }).catch((e) => setErro(e.message))
    buscar()
    const id = setInterval(buscar, 10000)
    return () => clearInterval(id)
  }, [])

  const areaDe = useMemo(() => Object.fromEntries(pacientes.map((p) => [p.id, p.microarea])), [pacientes])
  const microareas = useMemo(() => [...new Set(visitas.map((v) => areaDe[v.paciente_id]).filter(Boolean))].sort(), [visitas, areaDe])
  const hoje = new Date().toISOString().slice(0, 10)
  const filtradas = visitas
    .filter((v) => (!microarea || areaDe[v.paciente_id] === microarea) && (!prioridade || v.prioridade === prioridade) && (!status || v.status === status))
    .filter((v) => !busca || semAcento(`${v.nome_ficticio} ${v.relato_original}`).includes(semAcento(busca)))
    .sort((a, b) => b.data.localeCompare(a.data))
  const filtrando = !!(microarea || prioridade || status || busca)

  const conectado = meta?.configurado && meta.token_valido
  const situacao = !meta ? 'Verificando conexão…' : conectado ? 'Conectado à Meta' : meta.configurado ? 'Token da Meta expirado' : 'Número da Meta não configurado'

  return (
    <section className="whats-pagina">
      <div className="saudacao">
        <div>
          <h1>WhatsApp do ACS</h1>
          <p className="sub">Relatos que os ACS mandam por WhatsApp, em texto ou áudio, viram visitas na fila da UBS.</p>
        </div>
        <span className={`selo-meta ${conectado ? 'on' : 'off'}`}><i aria-hidden />{situacao}</span>
      </div>

      <div className="whats-numeros">
        <div><Contador valor={visitas.length} /><small>Recebidas pelo WhatsApp</small></div>
        <div><Contador valor={visitas.filter((v) => v.data.startsWith(hoje)).length} /><small>Chegaram hoje</small></div>
        <div><Contador valor={visitas.filter((v) => v.status === 'pendente').length} /><small>Aguardando revisão</small></div>
        <div className="risco"><Contador valor={visitas.filter((v) => v.prioridade === 'revisao_prioritaria').length} /><small>Revisão prioritária</small></div>
        <div><Contador valor={meta?.acs_autorizados ?? 0} /><small>ACS autorizados</small></div>
      </div>

      {meta && !conectado && (
        <details className="painel whats-conectar">
          <summary>Como ligar o WhatsApp real</summary>
          <ol>
            <li>Gerar um token permanente no painel da Meta (usuário do sistema).</li>
            <li>Cadastrar os números dos ACS com a microárea de cada um.</li>
            <li>Apontar o webhook da Meta para o endereço público do copiloto.</li>
          </ol>
        </details>
      )}

      <div className="painel">
        <div className="lista-topo">
          <h2>Visitas recebidas {filtrando && <span className="sub">({filtradas.length} de {visitas.length})</span>}</h2>
          <div className="filtros">
            <input type="search" aria-label="Buscar paciente ou relato" placeholder="Buscar paciente ou relato" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <select aria-label="Microárea" value={microarea} onChange={(e) => setMicroarea(e.target.value)}>
              <option value="">Todas as microáreas</option>
              {microareas.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <select aria-label="Prioridade" value={prioridade} onChange={(e) => setPrioridade(e.target.value as Prioridade | '')}>
              <option value="">Todas as prioridades</option>
              {Object.entries(PRIORIDADE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as Status | '')}>
              <option value="">Todos os status</option>
              {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            {filtrando && <button type="button" className="btn-secundario compacto" onClick={() => { setMicroarea(''); setPrioridade(''); setStatus(''); setBusca('') }}>Limpar filtros</button>}
          </div>
        </div>

        {erro && <p className="erro">Não foi possível carregar: {erro}</p>}
        {!carregado && !erro && <div className="grade-casos" aria-hidden>{[0, 1, 2].map((i) => <div key={i} className="cartao-caso esqueleto"><span className="esq-avatar" /><span className="esq-linhas"><i /><i /></span></div>)}</div>}

        {carregado && filtradas.length > 0 && (
          <ul className="grade-casos">
            {filtradas.map((v, i) => (
              <li key={v.id} className={`cartao-caso p-${v.prioridade}`} style={{ '--i': Math.min(i, 10) } as React.CSSProperties}>
                <button type="button" className="cartao-caso-btn" onClick={() => navigate(`/visitas/${v.id}`)}>
                  <span className="cartao-caso-topo">
                    <Avatar nome={v.nome_ficticio} p={v.prioridade} />
                    <span className="cartao-caso-nome">
                      <strong>{v.nome_ficticio}</strong>
                      <small>{areaDe[v.paciente_id] ?? ''}{areaDe[v.paciente_id] ? ' · ' : ''}{tempoDesde(v.data)}</small>
                    </span>
                  </span>
                  <span className="cartao-caso-relato">{v.relato_original}</span>
                  <span className="cartao-caso-sinais">
                    {v.alertas.length ? v.alertas.slice(0, 2).map((a) => <span key={a.motivo} className="chip-sinal">{a.motivo}</span>) : <span className="sub">Sem sinais de atenção</span>}
                    {v.alertas.length > 2 && <span className="chip-sinal mais">+{v.alertas.length - 2}</span>}
                  </span>
                  <span className="cartao-caso-rodape">
                    <span className="cartao-tags">
                      <BadgePrioridade p={v.prioridade} />
                      <span className="tag-audio tag-whats">{v.audio ? 'Áudio' : 'Texto'} pelo WhatsApp</span>
                      {v.status !== 'pendente' && <BadgeStatus s={v.status} />}
                    </span>
                    <span className="cartao-ver">Abrir ficha →</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {carregado && filtradas.length === 0 && !erro && (
          <div className="vazio-fila">
            <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><path d="M4 20l1.3-3.9A8 8 0 1 1 8 19.2L4 20z" /></svg>
            <strong>{visitas.length ? 'Nenhuma visita com esses filtros.' : 'Nenhuma visita recebida pelo WhatsApp ainda.'}</strong>
            <span className="sub">{visitas.length ? 'Troque ou limpe os filtros.' : 'Quando um ACS mandar um relato, ele aparece aqui e na fila da UBS.'}</span>
          </div>
        )}
      </div>
    </section>
  )
}
