import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, formatarData } from '../api'
import { BadgePrioridade, BadgeStatus } from '../components'
import type { Prioridade, Status, VisitaFila } from '../types'
import { PRIORIDADE_LABEL, STATUS_LABEL } from '../types'

export default function Painel() {
  const [todos, setTodos] = useState<VisitaFila[]>([])
  const [fila, setFila] = useState<VisitaFila[]>([])
  const [prioridade, setPrioridade] = useState<Prioridade | ''>('')
  const [status, setStatus] = useState<Status | ''>('')
  const [erro, setErro] = useState('')
  const navigate = useNavigate()

  useEffect(() => {
    api.fila({}).then(setTodos).catch((e) => setErro(e.message))
  }, [])

  useEffect(() => {
    api.fila({ prioridade, status }).then(setFila).catch((e) => setErro(e.message))
  }, [prioridade, status])

  const contar = (s: Status) => todos.filter((v) => v.status === s).length

  return (
    <section>
      <h1>Fila de revisão da UBS</h1>
      <div className="resumo">
        {(['pendente', 'revisado', 'encaminhado'] as Status[]).map((s) => (
          <div key={s} className={`card-resumo s-${s}`}>
            <span>{contar(s)}</span>
            {STATUS_LABEL[s]}
          </div>
        ))}
      </div>

      <div className="filtros">
        <label>
          Prioridade
          <select value={prioridade} onChange={(e) => setPrioridade(e.target.value as Prioridade | '')}>
            <option value="">Todas</option>
            {Object.entries(PRIORIDADE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value as Status | '')}>
            <option value="">Todos</option>
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
      </div>

      {erro && <p className="erro">Não foi possível carregar a fila: {erro}</p>}

      <table className="fila">
        <thead>
          <tr>
            <th>Prioridade sugerida</th>
            <th>Paciente</th>
            <th>Data</th>
            <th>Motivo principal</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {fila.map((v) => (
            <tr key={v.id} onClick={() => navigate(`/visitas/${v.id}`)}>
              <td><BadgePrioridade p={v.prioridade} /></td>
              <td>{v.nome_ficticio}</td>
              <td>{formatarData(v.data)}</td>
              <td>{v.alertas[0]?.motivo ?? 'Sem sinais de atenção'}</td>
              <td><BadgeStatus s={v.status} /></td>
            </tr>
          ))}
          {fila.length === 0 && !erro && (
            <tr><td colSpan={5} className="vazio">Nenhum caso com esses filtros.</td></tr>
          )}
        </tbody>
      </table>
    </section>
  )
}
