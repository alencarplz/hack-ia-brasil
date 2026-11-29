import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, formatarData, idade, plural } from '../api'
import { Avatar, BadgePrioridade, ListaResumida } from '../components'
import { GRUPO_LABEL } from '../acs'
import { MICROAREAS, STATUS_LABEL, type EnvioACS, type MeuDia as Dia, type Usuario } from '../types'

const CHAVE_MICROAREA = 'copiloto:microarea-acs'
const CHAVE_CACHE = 'copiloto:meu-dia'

/** Primeira tela do ACS: quem visitar hoje, o que a UBS respondeu e os números do mês. Guarda a última versão para usar sem internet. */
export default function MeuDia({ usuario }: { usuario: Usuario | null }) {
  const fixa = usuario?.papel === 'acs' ? usuario.microarea ?? '' : ''
  const [escolhida, setEscolhida] = useState(() => localStorage.getItem(CHAVE_MICROAREA) || MICROAREAS[0])
  const microarea = fixa || escolhida
  const [dia, setDia] = useState<Dia | null>(null)
  const [salvoEm, setSalvoEm] = useState<string | null>(null)
  const [erro, setErro] = useState('')

  useEffect(() => {
    let ativo = true
    setErro('')
    api.meuDia(microarea).then((d) => {
      if (!ativo) return
      setDia(d)
      setSalvoEm(null)
      const semEndereco = { ...d, roteiro: d.roteiro.map(({ endereco: _e, ...r }) => r) }
      localStorage.setItem(`${CHAVE_CACHE}:${microarea}`, JSON.stringify({ dia: semEndereco, em: new Date().toISOString() }))
    }).catch((e) => {
      if (!ativo) return
      const cache = localStorage.getItem(`${CHAVE_CACHE}:${microarea}`)
      if (cache) {
        const { dia: d, em } = JSON.parse(cache)
        setDia(d)
        setSalvoEm(em)
      } else {
        setDia(null)
        setErro((e as Error).message)
      }
    })
    const atualizar = window.setInterval(() => {
      if (document.visibilityState === 'visible') api.meuDia(microarea).then((d) => { if (ativo) setDia(d) }).catch(() => {})
    }, 60000)
    return () => { ativo = false; window.clearInterval(atualizar) }
  }, [microarea])

  const trocar = (m: string) => {
    localStorage.setItem(CHAVE_MICROAREA, m)
    setEscolhida(m)
  }
  const hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <section className="meu-dia">
      <header className="cabecalho-pagina">
        <div>
          <h1>Meu dia{usuario?.nome ? `, ${usuario.nome.split(' ')[0]}` : ''}</h1>
          <p className="sub">{hoje} · roteiro de visitas de {microarea}, com os pedidos da UBS primeiro.</p>
        </div>
        <div className="titulo-acoes">
          {!fixa && (
            <label className="seletor-microarea">Microárea
              <select value={microarea} onChange={(e) => trocar(e.target.value)}>
                {MICROAREAS.map((m) => <option key={m}>{m}</option>)}
              </select>
            </label>
          )}
          <Link to="/registrar" className="btn-primario compacto">+ Registrar visita</Link>
        </div>
      </header>

      {salvoEm && <p className="aviso-fila">Sem conexão: mostrando o roteiro salvo em {formatarData(salvoEm)}.</p>}
      {erro && <p className="erro">{erro}</p>}

      {dia && (
        <>
          <div className="numeros-acs">
            <div><span>{dia.numeros.no_roteiro}</span>no roteiro</div>
            <div><span>{dia.numeros.pedidos_abertos}</span>{plural(dia.numeros.pedidos_abertos, 'pedido da UBS', 'pedidos da UBS')}</div>
            <div><span>{dia.numeros.visitas_mes}</span>{plural(dia.numeros.visitas_mes, 'visita no mês', 'visitas no mês')}</div>
            <div><span>{dia.numeros.aguardando_revisao}</span>aguardando a UBS</div>
            <div><span>{dia.numeros.pessoas}</span>{plural(dia.numeros.pessoas, 'pessoa cadastrada', 'pessoas cadastradas')}</div>
          </div>

          <div className="meu-dia-grade">
            <div className="painel">
              <h2>Roteiro de hoje ({dia.roteiro.length})</h2>
              <ResumoAgenda dia={dia} />
              {dia.roteiro.length === 0 ? (
                <div className="vazio-acs">
                  <strong>Nenhuma pendência em {microarea}.</strong>
                  <span className="sub">{dia.numeros.pessoas === 0 ? 'Cadastre as pessoas na primeira visita: basta dizer o nome e a idade no relato.' : 'Todos estão com as visitas em dia e não há pedidos da UBS.'}</span>
                  <Link to="/registrar" className="btn-primario compacto">Registrar visita</Link>
                </div>
              ) : (
                <ol className="roteiro">
                  {dia.roteiro.map((r, i) => (
                    <li key={r.paciente_id} className={`roteiro-item p-${r.gravidade}`}>
                      {r.horario ? <span className="roteiro-hora">{r.horario}</span> : <span className="roteiro-ordem" title="Fica para amanhã">{i + 1}</span>}
                      <Avatar nome={r.nome_ficticio} p={r.gravidade} />
                      <div className="roteiro-corpo">
                        <div className="roteiro-topo">
                          <strong>{r.nome_ficticio}</strong>
                          <span className={`selo-roteiro ${r.tipo}`}>{r.tipo === 'pedido_ubs' ? 'Pedido da UBS' : 'Busca ativa'}</span>
                        </div>
                        <span className="sub">
                          {idade(r.idade)} · {GRUPO_LABEL[r.grupo] ?? r.grupo}
                          {r.duracao_min ? ` · ~${r.duracao_min} min` : ''}{!r.horario && r.duracao_min ? ' · fica para amanhã' : ''}
                          {' · '}{r.dias_sem_visita == null ? 'nunca visitado' : `última visita há ${r.dias_sem_visita} dias`}
                        </span>
                        <ListaResumida itens={r.motivos} max={1} className="roteiro-motivos" item={(m) => <li>{m}</li>} />
                        <div className="roteiro-acoes">
                          <Link to={`/registrar?paciente=${r.paciente_id}`} className="btn-primario compacto">Visitar</Link>
                          {r.endereco && (
                            <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.endereco}, ${microarea}, João Pessoa - PB`)}`} target="_blank" rel="noreferrer">Como chegar</a>
                          )}
                          {r.ultima_visita_id && <Link to={`/visitas/${r.ultima_visita_id}`}>Última visita</Link>}
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            <div className="painel painel-envios">
              <h2>Minhas visitas enviadas</h2>
              <Envios envios={dia.envios ?? []} podeConfirmar={usuario?.papel !== 'ubs'} onCiente={(e) => api.ciente(e.visita_id, e.decidida_em).catch(() => {}).then(() => api.meuDia(microarea)).then(setDia).catch(() => {})} />
            </div>

            <div className="painel">
              <h2>Retorno da UBS</h2>
              {dia.respostas.length === 0 ? (
                <p className="sub">Quando a equipe revisar uma visita sua, a decisão aparece aqui.</p>
              ) : (
                <ul className="respostas-ubs">
                  {dia.respostas.map((r) => (
                    <li key={r.visita_id}>
                      <div className="roteiro-topo">
                        <strong>{r.nome_ficticio}</strong>
                        <BadgePrioridade p={r.prioridade_final} />
                      </div>
                      <span className="sub">{STATUS_LABEL[r.status]} por {r.revisor} · {formatarData(r.data)}</span>
                      <p>{r.conduta}</p>
                      {r.observacao && <p className="sub">{r.observacao}</p>}
                      <Link to={`/visitas/${r.visita_id}`}>Ver ficha</Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
      <p className="sub rodape-acs">O roteiro é uma sugestão a partir do cadastro e dos pedidos da UBS. A IA sugere, a equipe valida.</p>
    </section>
  )
}

/** Linha da agenda: ACS da microárea, horário do turno e o que fica para amanhã. */
export function ResumoAgenda({ dia }: { dia: Dia }) {
  if (!dia.roteiro.length) return null
  return (
    <p className="resumo-agenda">
      <span>ACS: <b>{dia.acs?.length ? dia.acs.join(', ') : 'sem ACS cadastrado'}</b></span>
      {dia.fim_previsto && <span>Turno: <b>{dia.inicio}–{dia.fim_previsto}</b></span>}
      {!!dia.para_amanha && <span className="amanha">{dia.para_amanha} para amanhã</span>}
    </p>
  )
}

const ETAPA_LABEL: Record<EnvioACS['etapa'], string> = {
  enviada: 'Enviada · aguardando a UBS',
  recebida: 'Recebida pela UBS',
  decidida: 'UBS decidiu',
  ciente: 'Retorno lido',
}

/** Recibo de cada visita enviada: a UBS confirmou? decidiu? o ACS leu o retorno? */
function Envios({ envios, podeConfirmar, onCiente }: { envios: EnvioACS[]; podeConfirmar: boolean; onCiente: (e: EnvioACS) => Promise<unknown> }) {
  const [confirmando, setConfirmando] = useState('')
  if (!envios.length) return <p className="sub">Quando você enviar uma visita, o recibo da UBS aparece aqui.</p>
  return (
    <ul className="envios">
      {envios.map((e) => (
        <li key={e.visita_id} className={`envio etapa-${e.etapa}${e.alerta_sem_confirmacao ? ' alerta' : ''}`}>
          <div className="roteiro-topo">
            <strong>{e.nome_ficticio}</strong>
            <span className="selo-etapa">{ETAPA_LABEL[e.etapa]}</span>
          </div>
          <span className="sub">
            Protocolo {e.protocolo} · {formatarData(e.data)}
            {e.confirmada_ubs_por && ` · confirmada por ${e.confirmada_ubs_por}`}
          </span>
          <div className="trilha" aria-hidden="true">
            {(['enviada', 'recebida', 'decidida', 'ciente'] as const).map((t, i, l) => <i key={t} className={l.indexOf(e.etapa) >= i ? 'ok' : ''} />)}
          </div>
          {e.alerta_sem_confirmacao && (
            <p className="aviso-urgente">Caso prioritário sem confirmação há {duracao(e.minutos_sem_confirmacao ?? 0)}. Ligue para a UBS. Em emergência, ligue 192.</p>
          )}
          <div className="roteiro-acoes">
            {e.etapa === 'decidida' && podeConfirmar && <button type="button" className="btn-primario compacto" disabled={confirmando === e.visita_id} onClick={() => { setConfirmando(e.visita_id); onCiente(e).finally(() => setConfirmando('')) }}>{confirmando === e.visita_id ? 'Confirmando…' : 'Li o retorno (ciente)'}</button>}
            <Link to={`/visitas/${e.visita_id}`}>Ver ficha</Link>
          </div>
        </li>
      ))}
    </ul>
  )
}

function duracao(min: number): string {
  if (min < 60) return `${min} min`
  if (min < 1440) return `${Math.floor(min / 60)} h`
  const dias = Math.floor(min / 1440)
  return `${dias} ${dias === 1 ? 'dia' : 'dias'}`
}
