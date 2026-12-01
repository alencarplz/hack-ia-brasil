import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, plural } from '../api'
import { BadgePrioridade } from '../components'
import type { MeuDia } from '../types'
import { ResumoAgenda } from './MeuDia'

/** Visão da UBS: a agenda do dia de cada ACS, cruzando o cadastro de cada microárea com o ACS responsável. */
export default function Roteiros() {
  const [dias, setDias] = useState<MeuDia[] | null>(null)
  const [erro, setErro] = useState('')
  const [busca, setBusca] = useState('')

  useEffect(() => {
    api.roteiros().then(setDias).catch((e) => setErro((e as Error).message))
  }, [])

  const filtro = busca.trim().toLowerCase()
  const visiveis = (dias ?? []).filter((d) => !filtro || d.microarea.toLowerCase().includes(filtro) || d.acs?.some((a) => a.toLowerCase().includes(filtro)))
  const total = (dias ?? []).reduce((n, d) => n + d.roteiro.filter((r) => r.horario).length, 0)
  const semAcs = (dias ?? []).filter((d) => !d.acs?.length && d.roteiro.length).length

  return (
    <section className="roteiros-ubs">
      <header className="cabecalho-pagina">
        <div>
          <h1>Roteiros dos ACS</h1>
          <p className="sub">A agenda de hoje de cada microárea: pedidos da UBS primeiro, depois busca ativa, com horário e casas da mesma rua em sequência.</p>
        </div>
        <label className="seletor-microarea">Buscar<input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Bairro ou ACS" /></label>
      </header>
      {erro && <p className="erro">{erro}</p>}
      {dias && (
        <div className="numeros-acs">
          <div><span>{dias.length}</span>{plural(dias.length, 'microárea', 'microáreas')}</div>
          <div><span>{total}</span>{plural(total, 'visita agendada hoje', 'visitas agendadas hoje')}</div>
          <div><span>{dias.reduce((n, d) => n + (d.para_amanha ?? 0), 0)}</span>para amanhã</div>
          <div><span>{semAcs}</span>{plural(semAcs, 'área sem ACS', 'áreas sem ACS')}</div>
        </div>
      )}
      {dias && !visiveis.length && <p className="sub">Nenhuma microárea com pessoas cadastradas ainda. O ACS cadastra cada pessoa na primeira visita.</p>}
      <div className="grade-roteiros">
        {visiveis.map((d) => (
          <article key={d.microarea} className="painel cartao-roteiro">
            <div className="roteiro-topo"><h2>{d.microarea}</h2><span className="sub">{d.roteiro.length} no roteiro</span></div>
            <ResumoAgenda dia={d} />
            {d.roteiro.length === 0 ? <p className="sub">Sem pendências hoje.</p> : (
              <ol className="agenda-compacta">
                {d.roteiro.slice(0, 6).map((r) => (
                  <li key={r.paciente_id} className={r.horario ? '' : 'amanha'}>
                    <span className="roteiro-hora">{r.horario ?? 'amanhã'}</span>
                    <span className="agenda-nome"><b title={r.nome_ficticio}>{r.nome_ficticio}</b><small title={r.motivos[0]}>{r.motivos[0]}</small></span>
                    <BadgePrioridade p={r.gravidade} />
                  </li>
                ))}
              </ol>
            )}
            {d.roteiro.length > 6 && <p className="sub">+{d.roteiro.length - 6} {plural(d.roteiro.length - 6, 'visita', 'visitas')}</p>}
            <Link to="/meu-dia" onClick={() => localStorage.setItem('copiloto:microarea-acs', d.microarea)}>Abrir o dia de {d.microarea}</Link>
          </article>
        ))}
      </div>
    </section>
  )
}
