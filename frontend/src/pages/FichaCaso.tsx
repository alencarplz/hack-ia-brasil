import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, formatarData } from '../api'
import { Avatar, BadgePrioridade, BadgeStatus, BadgeTarefa, DecisoesSugeridas, EditarVisita, IconeMic, IndicadorCard, SeletorMunicipio, LerMais, ListaResumida, RelatorioSintomas } from '../components'
import { useMunicipio } from '../municipio'
import type { Alerta, ContextoMunicipal, Paciente, Prioridade, Status, Tarefa, Usuario, ValidacaoInput, VisitaRegistro } from '../types'
import { CAMPO_LABEL, PRIORIDADE_LABEL, STATUS_LABEL } from '../types'

function destacar(texto: string, trechos: string[]): ReactNode {
  const unicos = [...new Set(trechos.filter((t) => t && texto.includes(t)))]
  if (unicos.length === 0) return texto
  const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const partes = texto.split(new RegExp(`(${unicos.map(escapar).join('|')})`))
  return partes.map((p, i) => (unicos.includes(p) ? <mark key={i}>{p}</mark> : p))
}

const duracao = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')} min`

function Valor({ v }: { v: unknown }) {
  const texto = Array.isArray(v) ? (v.length ? v.join(', ') : 'não informado') : String(v ?? 'não informado')
  return texto === 'não informado' ? <em className="ausente">não informado</em> : <>{texto}</>
}

const ORIGEM_LABEL: Record<Alerta['origem'], string> = {
  regra: 'regra',
  comparacao: 'comparação com visita anterior',
  social: 'necessidade social',
}

export default function FichaCaso({ usuario }: { usuario: Usuario | null }) {
  const { id } = useParams()
  const [visita, setVisita] = useState<VisitaRegistro | null>(null)
  const [paciente, setPaciente] = useState<Paciente | null>(null)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erroForm, setErroForm] = useState('')
  const [tarefas, setTarefas] = useState<Tarefa[]>([])
  const [novasTarefas, setNovasTarefas] = useState('')
  const [contexto, setContexto] = useState<ContextoMunicipal[]>([])
  const [editando, setEditando] = useState(false)
  const [municipio, setMunicipio] = useMunicipio()
  const [erroContexto, setErroContexto] = useState('')
  const [versao, setVersao] = useState(0)
  const [usadas, setUsadas] = useState<string[]>([])
  const [form, setForm] = useState<ValidacaoInput>({
    revisor: usuario?.nome ?? '', status: 'revisado', prioridade_final: 'acompanhamento', conduta: '', observacao: '',
  })

  useEffect(() => {
    if (!id) return
    api.visita(id).then((v) => {
      setVisita(v)
      setForm((f) => ({ ...f, prioridade_final: v.prioridade, status: v.status === 'pendente' ? 'revisado' : v.status }))
      api.pacientes().then((ps) => setPaciente(ps.find((p) => p.id === v.paciente_id) ?? null))
      api.tarefas(v.paciente_id).then(setTarefas).catch(() => {})
    }).catch((e) => setErro(e.message))
  }, [id])

  useEffect(() => {
    if (!id) return
    let ativo = true
    setErroContexto('')
    api.contextoMunicipal(id, municipio.ibge)
      .then((c) => { if (ativo) setContexto(c) })
      .catch((e) => { if (ativo) { setContexto([]); setErroContexto((e as Error).message) } })
    return () => { ativo = false }
  }, [id, municipio.ibge, versao])

  if (erro) return <p className="erro">{erro}</p>
  if (!visita) return <p>Carregando...</p>

  const { ficha } = visita

  const validar = async () => {
    if (!form.revisor.trim() || !form.conduta.trim()) {
      setErroForm('Informe o revisor e a conduta definida pela equipe.')
      return
    }
    setSalvando(true)
    setErroForm('')
    try {
      const tarefas_acs = novasTarefas.split('\n').map((t) => t.trim()).filter(Boolean)
      const longo = tarefas_acs.find((t) => t.length > 200)
      if (longo) throw new Error(`Encurte o pedido "${longo.slice(0, 40)}…" para até 200 caracteres.`)
      if (tarefas_acs.length > 10) throw new Error('Envie no máximo 10 pedidos por decisão.')
      setVisita(await api.validar(visita.id, { ...form, tarefas_acs }))
      setForm((f) => ({ ...f, conduta: '', observacao: '' }))
      setNovasTarefas('')
      setUsadas([])
      setTarefas(await api.tarefas(visita.paciente_id))
    } catch (e) {
      setErroForm((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <section>
      <Link to="/" className="voltar">← Voltar ao painel</Link>
      <div className="painel cabecalho-caso">
        <Avatar nome={paciente?.nome_ficticio ?? visita.paciente_id} p={visita.prioridade} grande />
        <div className="cabecalho-info">
          <h1>{paciente?.nome_ficticio ?? visita.paciente_id}</h1>
          <p className="sub">
            {paciente && `${paciente.idade} anos · ${paciente.condicoes.join(', ') || 'sem comorbidade informada'} · ${paciente.microarea}${paciente.endereco ? ` · ${paciente.endereco}` : ''} · `}
            Visita em {formatarData(visita.data)}
            {visita.recebida_em && new Date(visita.recebida_em).getTime() - new Date(visita.data).getTime() > 60000 && ` · registrada sem internet, recebida pela UBS em ${formatarData(visita.recebida_em)}`}
            {visita.canal === 'whatsapp' && ' · recebida pelo WhatsApp'}
          </p>
          <div className="badges">
            <BadgePrioridade p={visita.prioridade} />
            <BadgeStatus s={visita.status} />
          </div>
        </div>
      </div>

      <div className="grade">
        <div className="coluna">
          <div className="painel">
            <div className="titulo-acao">
              <h2>Relato original do ACS</h2>
              {visita.status === 'pendente' && !editando && <button onClick={() => setEditando(true)}>Editar registro</button>}
            </div>
            {visita.editada_em && <p className="sub">Editado por {visita.editada_por ?? 'ACS'} em {formatarData(visita.editada_em)}</p>}
            {editando && (
              <EditarVisita
                visita={visita}
                onSalvo={(v) => { setVisita(v); setEditando(false); setForm((f) => ({ ...f, prioridade_final: v.prioridade })); setVersao((n) => n + 1) }}
                onCancelar={() => setEditando(false)}
              />
            )}
            {visita.audio ? (
              <div className="registro-audio">
                <span className="registro-audio-icone"><IconeMic /></span>
                <div>
                  <strong>
                    {visita.audio.origem === 'arquivo' ? 'Arquivo de áudio enviado pelo ACS' : 'Relato gravado no aparelho do ACS'}
                    {visita.origem_relato === 'audio_e_texto' && ' + texto digitado'}
                  </strong>
                  <ListaResumida
                    className="registro-audio-meta"
                    itens={[
                      visita.audio.origem === 'arquivo' ? visita.audio.nome_arquivo : null,
                      visita.audio.duracao_s != null ? duracao(visita.audio.duracao_s) : null,
                      `${visita.audio.tamanho_kb} KB`,
                      visita.audio.transcrito_por ? `Transcrito por ${visita.audio.transcrito_por}` : null,
                      visita.ficha_por ? `Ficha preenchida por ${visita.ficha_por}` : null,
                    ].filter((x): x is string => !!x)}
                    item={(x) => <li key={x}>{x}</li>}
                  />
                </div>
              </div>
            ) : (
              <p className="sub">Relato digitado pelo ACS{visita.ficha_por ? ` · ficha preenchida por ${visita.ficha_por}` : ''}</p>
            )}
            {visita.origem_relato === 'audio_e_texto' && visita.audio?.transcricao && (
              <LerMais linhas={2}><p className="sub"><b>Transcrição do áudio:</b> {visita.audio.transcricao}</p></LerMais>
            )}
            <LerMais><p className="relato">{destacar(visita.relato_original, visita.alertas.map((a) => a.trecho))}</p></LerMais>
          </div>

          <div className="painel">
            <h2>Ficha estruturada</h2>
            <dl className="ficha">
              {Object.entries(CAMPO_LABEL).map(([campo, label]) => (
                <div key={campo}>
                  <dt>{label}</dt>
                  <dd><LerMais linhas={3}><Valor v={ficha[campo as keyof typeof ficha]} /></LerMais></dd>
                </div>
              ))}
            </dl>
            <LerMais linhas={3}><p className="resumo-ia"><strong>Resumo:</strong> {ficha.resumo}</p></LerMais>
          </div>

          {ficha.sintomas.length > 0 && <div className="painel"><RelatorioSintomas visita={visita} /></div>}

          <div className="painel">
            <DecisoesSugeridas
              decisoes={visita.decisoes_sugeridas ?? []}
              usadas={usadas}
              onConduta={(d) => { setForm((f) => ({ ...f, conduta: [f.conduta.trim(), `${d.acao} (${d.prazo.toLowerCase()})`].filter(Boolean).join('\n') })); setUsadas((u) => [...u, `c:${d.acao}`]) }}
              onPedir={(d) => { setNovasTarefas((t) => [t.trim(), d.tarefa_acs].filter(Boolean).join('\n')); setUsadas((u) => [...u, `t:${d.acao}`]) }}
            />
          </div>

          <div className="painel">
            <h2>Comparação de visitas</h2>
            {visita.comparacao ? (
              <>
                <div className="comparar">
                  {(['antes', 'agora'] as const).map((lado) => (
                    <div key={lado} className={lado === 'antes' ? 'caixa-nevoa' : 'caixa-risco'}>
                      <strong>{lado === 'antes' ? 'Visita anterior' : 'Visita atual'}</strong>
                      <dl>
                        {Object.keys(visita.comparacao!.agora).map((campo) => (
                          <div key={campo}>
                            <dt>{CAMPO_LABEL[campo] ?? campo}</dt>
                            <dd><Valor v={visita.comparacao![lado][campo]} /></dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ))}
                </div>
                {visita.comparacao.diferencas.length > 0 ? (
                  <div className="caixa-azul">
                    <strong>Padrão identificado</strong>
                    <ul className="diferencas">
                      {visita.comparacao.diferencas.map((d) => <li key={d}>{d}</li>)}
                    </ul>
                  </div>
                ) : <p className="sub">Sem mudanças relevantes desde a visita anterior.</p>}
              </>
            ) : <p className="sub">Sem histórico anterior para este paciente.</p>}
          </div>
        </div>

        <div className="coluna">
          <div className="painel">
            <h2>Por que este alerta?</h2>
            {visita.alertas.length === 0 && <p className="sub">Nenhum sinal de atenção identificado pelas regras.</p>}
            <ListaResumida className="alertas" max={3} itens={visita.alertas} item={(a, i) => (
                <li key={i} className={`alerta p-${a.categoria}`}>
                  <div><BadgePrioridade p={a.categoria} /> <span className="origem">{ORIGEM_LABEL[a.origem]}</span></div>
                  <strong>{a.motivo}</strong>
                  {a.origem === 'social' && <span className="dica-social">Sugestão: a equipe pode avaliar acionar o CRAS / assistência social.</span>}
                  <LerMais linhas={2}><blockquote>“{a.trecho}”</blockquote></LerMais>
                </li>
              )} />
          </div>

          <div className="painel">
            <h2>O que os dados do município mostram</h2>
            <SeletorMunicipio valor={municipio} onChange={setMunicipio} />
            {erroContexto && <p className="erro">{erroContexto}</p>}
            {contexto.length > 0 ? (
              <>
                <p className="sub">Indicadores de {contexto[0].municipio}/{contexto[0].uf} no Observatório da Saúde Pública ligados ao que o ACS registrou. Servem de contexto, não de diagnóstico.</p>
                <div className="indicadores">
                  {contexto.map((c) => (
                    <IndicadorCard key={c.indicador.id} i={c.indicador} municipio={c.municipio} capital={c.capital} extra={<p className="indicador-porque">{c.por_que}</p>} />
                  ))}
                </div>
              </>
            ) : !erroContexto && <p className="sub">Nenhum achado desta visita tem indicador ligado no município.</p>}
          </div>

          <div className="painel validacao">
            <h2>Validação profissional</h2>
            <p className="sub">A prioridade acima é só uma sugestão. Quem decide é a equipe.</p>
            <label>Revisor(a)
              <input value={form.revisor} onChange={(e) => setForm({ ...form, revisor: e.target.value })} placeholder="Enf. / Dr(a)." readOnly={!!usuario} />
            </label>
            <div className="linha">
              <label>Prioridade final
                <select value={form.prioridade_final} onChange={(e) => setForm({ ...form, prioridade_final: e.target.value as Prioridade })}>
                  {Object.entries(PRIORIDADE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </label>
              <label>Status
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Status })}>
                  {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </label>
            </div>
            <label>Conduta definida pela equipe
              <textarea rows={3} value={form.conduta} onChange={(e) => setForm({ ...form, conduta: e.target.value })} />
            </label>
            <label>Observação
              <input value={form.observacao} onChange={(e) => setForm({ ...form, observacao: e.target.value })} />
            </label>
            <label>Pedidos para o ACS na próxima visita (um por linha)
              <textarea rows={2} value={novasTarefas} onChange={(e) => setNovasTarefas(e.target.value)} placeholder="Ex.: Confirmar se o curativo chegou" />
            </label>
            {erroForm && <p className="erro">{erroForm}</p>}
            <button className="btn-primario" onClick={validar} disabled={salvando}>
              {salvando ? 'Salvando...' : 'Registrar decisão'}
            </button>

            {tarefas.length > 0 && (
              <>
                <h3>Pedidos ao ACS</h3>
                <ul className="tarefas">
                  {tarefas.map((t) => (
                    <li key={t.id}>
                      <BadgeTarefa s={t.status} /> {t.descricao}
                      <div className="sub">
                        {t.criada_por}, {formatarData(t.criada_em)}
                        {t.concluida_em && ` · ${t.concluida_por}, ${formatarData(t.concluida_em)}`}
                        {t.observacao && ` · ${t.observacao}`}
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {visita.historico_revisao.length > 0 && (
              <>
                <h3>Histórico de revisão</h3>
                <ol className="timeline">
                  {[...visita.historico_revisao].reverse().map((r, i) => (
                    <li key={i}>
                      <span className="sub">{formatarData(r.data)} · {r.revisor}</span>
                      <div><BadgeStatus s={r.status} /> <BadgePrioridade p={r.prioridade_final} /></div>
                      <p>{r.conduta}{r.observacao && ` (${r.observacao})`}</p>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
