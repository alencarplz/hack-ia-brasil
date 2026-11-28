import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, formatarData } from '../api'
import { BadgePrioridade, IndicadorCard } from '../components'
import type { ItemBuscaAtiva, MicroareaRadar, ResumoObservatorio } from '../types'

export default function Territorio() {
  const [radar, setRadar] = useState<MicroareaRadar[]>([])
  const [busca, setBusca] = useState<ItemBuscaAtiva[]>([])
  const [erro, setErro] = useState('')
  const [obs, setObs] = useState<ResumoObservatorio | null>(null)

  useEffect(() => {
    api.radar().then(setRadar).catch((e) => setErro(e.message))
    api.buscaAtiva().then(setBusca).catch((e) => setErro(e.message))
    api.observatorio().then(setObs).catch(() => setObs(null))
  }, [])

  return (
    <section>
      <h1>Território</h1>
      <p className="sub">O que se repete entre casas e quem ficou sem acompanhamento. São sinais para a equipe avaliar, não diagnósticos.</p>
      {erro && <p className="erro">{erro}</p>}

      <h2 className="titulo-secao">Radar da microárea (últimos 14 dias)</h2>
      <div className="radar">
        {radar.map((r) => (
          <div key={r.microarea} className={`painel area ${r.sinais_coletivos.length ? 'com-sinal' : ''}`}>
            <div className="area-topo">
              <strong>{r.microarea}</strong>
              <span className="sub">{r.pacientes} pacientes · {r.visitas_janela} visitas</span>
            </div>
            {r.sinais_coletivos.map((s) => (
              <div key={s.motivo} className="sinal-coletivo">
                <strong>Sinal coletivo: {s.motivo.replace('relato de ', '')} em {s.casas} casas</strong>
                <span>{s.pacientes.join(', ')}</span>
                <span className="sub">entre {formatarData(s.desde)} e {formatarData(s.ate)}. Avaliar com a vigilância/equipe.</span>
              </div>
            ))}
            <div className="numeros">
              <span><b>{r.prioritarios}</b> prioritários</span>
              <span><b>{r.pendentes}</b> pendentes</span>
            </div>
            {Object.keys(r.motivos).length > 0 ? (
              <ul className="motivos">
                {Object.entries(r.motivos).map(([m, n]) => (
                  <li key={m}><span>{m}</span><b>{n}</b></li>
                ))}
              </ul>
            ) : <p className="sub">Sem sinais no período.</p>}
          </div>
        ))}
      </div>

      {obs && (
        <>
          <h2 className="titulo-secao">{obs.municipio}/{obs.uf} nos dados oficiais × o que o ACS registrou na última visita de cada pessoa</h2>
          <p className="sub">
            O Observatório mostra o resultado do ano passado. O território mostra, pela última visita de cada pessoa, quem pode virar esse número.{' '}
            Fonte: <a href={obs.url} target="_blank" rel="noopener noreferrer">{obs.fonte}</a>.
          </p>
          <div className="indicadores grade">
            {obs.indicadores.map(({ indicador, pacientes_no_territorio: ps }) => (
              <IndicadorCard key={indicador.id} i={indicador} municipio={obs.municipio} capital={obs.capital}
                extra={ps.length > 0
                  ? <p className="indicador-territorio"><b>{ps.length}</b> {ps.length === 1 ? 'pessoa' : 'pessoas'} no território: {ps.join(', ')}</p>
                  : null} />
            ))}
          </div>
        </>
      )}

      <h2 className="titulo-secao">Busca ativa</h2>
      <table className="fila">
        <thead>
          <tr><th>Gravidade</th><th>Paciente</th><th>Microárea</th><th>Sem visita</th><th>Por quê</th></tr>
        </thead>
        <tbody>
          {busca.map((i) => (
            <tr key={i.paciente_id}>
              <td><BadgePrioridade p={i.gravidade} /></td>
              <td>{i.ultima_visita_id ? <Link to={`/visitas/${i.ultima_visita_id}`}>{i.nome_ficticio}</Link> : i.nome_ficticio}</td>
              <td>{i.microarea}</td>
              <td>{i.dias_sem_visita === null ? 'nunca visitado' : `${i.dias_sem_visita} dias`}</td>
              <td><ul className="lista-motivos">{i.motivos.map((m) => <li key={m}>{m}</li>)}</ul></td>
            </tr>
          ))}
          {busca.length === 0 && !erro && <tr><td colSpan={5} className="vazio">Ninguém pendente de busca ativa.</td></tr>}
        </tbody>
      </table>
    </section>
  )
}
