import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, formatarData } from '../api'
import { BadgePrioridade, IndicadorCard, SeletorMunicipio, BotaoTelaCheia, ListaResumida } from '../components'
import { useMunicipio } from '../municipio'
import type { ItemBuscaAtiva, MicroareaRadar, ResumoObservatorio } from '../types'

export default function Territorio() {
  const [radar, setRadar] = useState<MicroareaRadar[]>([])
  const [busca, setBusca] = useState<ItemBuscaAtiva[]>([])
  const [erro, setErro] = useState('')
  const [obs, setObs] = useState<ResumoObservatorio | null>(null)
  const [municipio, setMunicipio] = useMunicipio()
  const [carregandoObs, setCarregandoObs] = useState(true)
  const [erroObs, setErroObs] = useState('')

  useEffect(() => {
    api.radar().then(setRadar).catch((e) => setErro(e.message))
    api.buscaAtiva().then(setBusca).catch((e) => setErro(e.message))
  }, [])

  useEffect(() => {
    let ativo = true
    setCarregandoObs(true)
    setErroObs('')
    api.observatorio(municipio.ibge)
      .then((o) => { if (ativo) setObs(o) })
      .catch((e) => { if (ativo) { setObs(null); setErroObs((e as Error).message) } })
      .finally(() => { if (ativo) setCarregandoObs(false) })
    return () => { ativo = false }
  }, [municipio.ibge])

  return (
    <section>
      <h1>Território</h1>
      <p className="sub">O que se repete entre casas e quem ficou sem acompanhamento. São sinais para a equipe avaliar, não diagnósticos.</p>
      {erro && <p className="erro">{erro}</p>}

      <div className="area-tela-cheia" data-tela-cheia>
        <BotaoTelaCheia />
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
              <ListaResumida className="motivos" max={3} itens={Object.entries(r.motivos)} item={([m, n]) => (
                <li key={m}><span>{m}</span><b>{n}</b></li>
              )} />
            ) : <p className="sub">Sem sinais no período.</p>}
          </div>
        ))}
      </div>

      </div>
      <div className="area-tela-cheia" data-tela-cheia>
        <BotaoTelaCheia />
      <h2 className="titulo-secao">
        {obs ? `${obs.municipio}/${obs.uf}` : 'Município'} nos dados oficiais × o que o ACS registrou na última visita de cada pessoa
      </h2>
      <SeletorMunicipio valor={municipio} onChange={setMunicipio} />
      {carregandoObs && <p className="sub" role="status">Consultando o Observatório da Saúde Pública… pode levar até 30 s na primeira vez.</p>}
      {erroObs && !carregandoObs && <p className="erro">{erroObs}</p>}
      {obs && !carregandoObs && (
        <>
          <p className="sub">
            O Observatório mostra o resultado do ano passado. O território mostra, pela última visita de cada pessoa, quem pode virar esse número.{' '}
            Fonte: <a href={obs.url} target="_blank" rel="noopener noreferrer">{obs.fonte}</a>, consultado em {obs.consultado_em.split('-').reverse().join('/')}.
          </p>
          <ListaResumida como="div" className="indicadores grade" max={3} mais="Ver todos os indicadores" itens={obs.indicadores} item={({ indicador, pacientes_no_territorio: ps }) => (
              <IndicadorCard key={indicador.id} i={indicador} municipio={obs.municipio} capital={obs.capital}
                extra={ps.length > 0
                  ? <p className="indicador-territorio"><b>{ps.length}</b> {ps.length === 1 ? 'pessoa' : 'pessoas'} no território: {ps.join(', ')}</p>
                  : null} />
            )} />
        </>
      )}

      </div>
      <div className="area-tela-cheia" data-tela-cheia>
        <BotaoTelaCheia />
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
              <td><ListaResumida className="lista-motivos" itens={i.motivos} item={(m) => <li key={m}>{m}</li>} /></td>
            </tr>
          ))}
          {busca.length === 0 && !erro && <tr><td colSpan={5} className="vazio">Ninguém pendente de busca ativa.</td></tr>}
        </tbody>
      </table>
      </div>
    </section>
  )
}
