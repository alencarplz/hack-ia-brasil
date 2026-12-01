import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api, formatarData, idade } from '../api'
import { CACHE_PACIENTES, descartar, donoAtual, eDoDono, enviarVisita, falhaTemporaria, guardar, novoIdLocal, sincronizar, useFilaOffline, type EnvioPendente } from '../filaOffline'
import type { Paciente, PacienteNovo, Tarefa, VisitaRegistro } from '../types'
import { MICROAREAS } from '../types'
import { orientacoesFamilia, ORIENTACAO_EMERGENCIA, roteiroVisita, type PerguntaRoteiro } from '../acs'
import { EquipeAgentes } from '../agentes'
import { Avatar, BadgePrioridade, DecisoesSugeridas, EditarVisita, IconeMic, ReciboVisita, RegistroFormal, RelatorioSintomas } from '../components'

const MAX_SEGUNDOS = 60
const MAX_ARQUIVO_MB = 10
const MIME_POR_EXTENSAO: Record<string, string> = {
  mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg',
  oga: 'audio/ogg', wav: 'audio/wav', webm: 'audio/webm', flac: 'audio/flac',
  amr: 'audio/amr', '3gp': 'audio/3gpp', '3gpp': 'audio/3gpp',
}

const emJanelaIncorporada = () => {
  try {
    return window.self !== window.top
  } catch {
    return true
  }
}

function motivoMicrofone(e: unknown): string {
  const nome = (e as DOMException | undefined)?.name
  if (!window.isSecureContext) return 'O microfone só funciona em endereço HTTPS ou localhost.'
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return 'Este navegador não grava áudio. Use o Chrome ou o campo de texto.'
  if (nome === 'NotAllowedError' || nome === 'SecurityError') {
    return emJanelaIncorporada()
      ? 'Esta janela incorporada bloqueia o microfone. Abra o app numa aba própria.'
      : 'Permissão do microfone negada. Clique no cadeado ao lado do endereço, permita o microfone e tente de novo.'
  }
  if (nome === 'NotFoundError') return 'Nenhum microfone encontrado neste aparelho.'
  if (nome === 'NotReadableError') return 'O microfone está em uso por outro aplicativo. Feche-o e tente de novo.'
  return 'Não foi possível acessar o microfone. Use o campo de texto.'
}
const MAX_RELATO = 5000
const NOVO_VAZIO = { nome: '', idade: '', condicoes: '', endereco: '', microarea: '', gestante: false }
const semEndereco = ({ endereco: _endereco, ...p }: Paciente): Paciente => p
const tamanho = (b: Blob) => (b.size >= 1024 * 1024 ? `${(b.size / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b.size / 1024))} KB`)

export default function Registrar() {
  const [pacientes, setPacientes] = useState<Paciente[]>([])
  const [pacienteId, setPacienteId] = useState('')
  const [modoNovo, setModoNovo] = useState(false)
  const [novo, setNovo] = useState(NOVO_VAZIO)
  const [duracaoAudio, setDuracaoAudio] = useState<number | null>(null)
  const [texto, setTexto] = useState('')
  const [audio, setAudio] = useState<Blob | null>(null)
  const audioUrl = useMemo(() => (audio ? URL.createObjectURL(audio) : ''), [audio])
  useEffect(() => () => { if (audioUrl) URL.revokeObjectURL(audioUrl) }, [audioUrl])
  const [gravando, setGravando] = useState(false)
  const [erroMic, setErroMic] = useState('')
  const [segundos, setSegundos] = useState(0)
  const [enviando, setEnviando] = useState(false)
  const [resultado, setResultado] = useState<VisitaRegistro | null>(null)
  const [editando, setEditando] = useState(false)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [corrigindo, setCorrigindo] = useState<EnvioPendente | null>(null)
  const { pendentes, recebidas, online } = useFilaOffline()
  const [tarefas, setTarefas] = useState<Tarefa[]>([])
  const [obs, setObs] = useState<Record<string, string>>({})
  const recorder = useRef<MediaRecorder | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const seletorArquivo = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const pacientePedido = params.get('paciente')
  const campoRelato = useRef<HTMLTextAreaElement>(null)
  const pacienteSel = pacientes.find((p) => p.id === pacienteId)
  useEffect(() => setDuracaoAudio(null), [audio])

  useEffect(() => () => {
    window.clearInterval(timer.current)
    if (recorder.current?.state === 'recording') recorder.current.stop()
  }, [])

  useEffect(() => {
    const usar = (ps: Paciente[]) => {
      setPacientes(ps)
      const pedido = ps.find((p) => p.id === pacientePedido)
      if (pedido) setPacienteId(pedido.id)
      else if (!pacientePedido && ps[0]) setPacienteId(ps[0].id)
    }
    api.pacientes().then((ps) => {
      localStorage.setItem(CACHE_PACIENTES, JSON.stringify(ps.map(semEndereco)))
      usar(ps)
    }).catch((e) => {
      const cache = localStorage.getItem(CACHE_PACIENTES)
      if (cache) usar(JSON.parse(cache))
      else setErro(e.message)
    })
    return () => {
      window.clearInterval(timer.current)
      if (recorder.current?.state === 'recording') recorder.current.stop()
    }
  }, [])

  useEffect(() => {
    setTarefas([])
    if (!pacienteId) return
    let atual = true
    api.tarefas(pacienteId)
      .then((ts) => atual && setTarefas(ts.filter((t) => t.status !== 'feita')))
      .catch(() => {})
    return () => { atual = false }
  }, [pacienteId])

  const concluir = async (t: Tarefa, status: 'feita' | 'nao_feita') => {
    try {
      const nova = await api.concluirTarefa(t.id, status, obs[t.id] ?? '')
      setObs(({ [t.id]: _, ...resto }) => resto)
      setTarefas((ts) => (status === 'feita' ? ts.filter((x) => x.id !== t.id) : ts.map((x) => (x.id === t.id ? nova : x))))
    } catch (e) {
      setErro((e as Error).message)
    }
  }

  const parar = () => {
    recorder.current?.stop()
    window.clearInterval(timer.current)
    setGravando(false)
  }

  const escolherArquivo = (ev: ChangeEvent<HTMLInputElement>) => {
    const arquivo = ev.target.files?.[0]
    ev.target.value = ''
    if (!arquivo) return
    setErroMic('')
    const mime = MIME_POR_EXTENSAO[arquivo.name.split('.').pop()?.toLowerCase() ?? '']
    if (!mime) {
      setErroMic('Escolha um arquivo de áudio (mp3, m4a, ogg, opus, wav ou webm).')
      return
    }
    if (arquivo.size > MAX_ARQUIVO_MB * 1024 * 1024) {
      setErroMic(`O arquivo passa de ${MAX_ARQUIVO_MB} MB.`)
      return
    }
    setAudio(new File([arquivo], arquivo.name, { type: mime }))
  }

  const gravar = async () => {
    setErro('')
    setErroMic('')
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('sem suporte')
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const rec = new MediaRecorder(stream)
      const partes: Blob[] = []
      rec.ondataavailable = (e) => partes.push(e.data)
      rec.onstop = () => {
        setAudio(new Blob(partes, { type: rec.mimeType || 'audio/webm' }))
        stream.getTracks().forEach((t) => t.stop())
      }
      rec.start()
      recorder.current = rec
      setAudio(null)
      setSegundos(0)
      setGravando(true)
      timer.current = window.setInterval(() => {
        setSegundos((s) => {
          if (s + 1 >= MAX_SEGUNDOS) parar()
          return s + 1
        })
      }, 1000)
    } catch (e) {
      setErroMic(motivoMicrofone(e))
    }
  }

  const cadastrarNovo = async (): Promise<Paciente | null> => {
    const idade = Number(novo.idade)
    if (novo.nome.trim().length < 2) { setErro('Escreva o nome do paciente.'); return null }
    if (novo.idade === '' || !Number.isInteger(idade) || idade < 0 || idade > 120) { setErro('Informe a idade (0 a 120 anos).'); return null }
    if (!novo.microarea) { setErro('Escolha a microárea do paciente.'); return null }
    if (!navigator.onLine) { setErro('Cadastrar paciente novo precisa de internet. Sem conexão, escolha um paciente já cadastrado.'); return null }
    const dados: PacienteNovo = {
      nome: novo.nome.trim(),
      idade,
      condicoes: novo.condicoes.split(/[,;\n]/).map((c) => c.trim()).filter(Boolean),
      endereco: novo.endereco.trim(),
      microarea: novo.microarea,
      gestante: novo.gestante,
    }
    try {
      const p = await api.criarPaciente(dados)
      const todos = [...pacientes, p]
      setPacientes(todos)
      localStorage.setItem(CACHE_PACIENTES, JSON.stringify(todos.map(semEndereco)))
      setPacienteId(p.id)
      setModoNovo(false)
      setNovo(NOVO_VAZIO)
      return p
    } catch (e) {
      setErro((e as Error).message)
      return null
    }
  }

  const enviar = async () => {
    if (!texto.trim() && !audio) {
      setErro('Grave um áudio, envie um arquivo ou escreva o que foi relatado.')
      return
    }
    if (texto.trim().length > MAX_RELATO) {
      setErro(`Encurte o relato para até ${MAX_RELATO} caracteres.`)
      return
    }
    setEnviando(true)
    setErro('')
    setAviso('')
    let alvo = pacienteSel
    if (modoNovo) {
      const criado = await cadastrarNovo()
      if (!criado) { setEnviando(false); return }
      alvo = criado
    }
    if (!alvo?.id && !pacienteId) {
      setErro('Escolha o paciente antes de enviar.')
      setEnviando(false)
      return
    }
    const envio: EnvioPendente = {
      id_local: corrigindo?.id_local ?? novoIdLocal(),
      paciente_id: alvo?.id ?? pacienteId,
      paciente_nome: alvo?.nome_ficticio ?? pacienteId,
      texto: texto.trim(),
      audio,
      registrada_em: corrigindo?.registrada_em ?? new Date().toISOString(),
      dono: donoAtual(),
    }
    try {
      await guardar(envio)
    } catch {
      setErro('Não foi possível guardar a visita no aparelho.')
      setEnviando(false)
      return
    }
    setCorrigindo(null)
    const ficouNaFila = (msg: string) => {
      setTexto('')
      setAudio(null)
      setEnviando(false)
      setAviso(msg)
    }
    if (!navigator.onLine) {
      ficouNaFila('Sem internet: a visita ficou guardada no aparelho e será enviada sozinha quando a conexão voltar.')
      return
    }
    try {
      const visita = await enviarVisita(envio)
      await descartar(envio.id_local)
      setTexto('')
      setAudio(null)
      setEnviando(false)
      setEditando(false)
      setResultado(visita)
      window.scrollTo({ top: 0 })
    } catch (e) {
      if (falhaTemporaria(e)) {
        ficouNaFila('O servidor não respondeu: a visita ficou guardada no aparelho e será reenviada automaticamente.')
      } else {
        await descartar(envio.id_local)
        setErro((e as Error).message)
        setEnviando(false)
      }
    }
  }

  const corrigir = async (e: EnvioPendente) => {
    setModoNovo(false)
    setPacienteId(e.paciente_id)
    setTexto(e.texto)
    setAudio(e.audio)
    setErro('')
    setCorrigindo(e)
  }

  const tentarDeNovo = async (e: EnvioPendente) => {
    await guardar({ ...e, erro: undefined })
    sincronizar()
  }

  if (resultado) {
    const nome = pacientes.find((p) => p.id === resultado.paciente_id)?.nome_ficticio ?? resultado.paciente_id
    return (
      <section className="registrar">
        <h1>Visita enviada à UBS</h1>
        <div className="painel resumo-visita">
          <div className="resumo-visita-topo">
            <Avatar nome={nome} p={resultado.prioridade} />
            <div>
              <strong>{nome}</strong>
              <div className="sub">
                {resultado.audio ? `Relato por ${resultado.audio.origem === 'arquivo' ? 'arquivo de áudio' : 'gravação'}${resultado.audio.transcrito_por ? `, transcrito por ${resultado.audio.transcrito_por}` : ''}` : 'Relato digitado'}
                {resultado.editada_em && ` · editado por ${resultado.editada_por ?? 'ACS'}`}
              </div>
            </div>
            <BadgePrioridade p={resultado.prioridade} />
          </div>
          {editando ? (
            <EditarVisita visita={resultado} onSalvo={(v) => { setResultado(v); setEditando(false) }} onCancelar={() => setEditando(false)} />
          ) : (
            <>
              <ReciboVisita visita={resultado} />
              {resultado.prioridade === 'revisao_prioritaria' && <p className="aviso-urgente">Caso prioritário: acompanhe o recibo em "Meu dia". Se a UBS não confirmar em 15 min, ligue para a unidade. Em emergência, ligue 192.</p>}
              <EquipeAgentes modo="pronto" visita={resultado} />
              <RegistroFormal visita={resultado} paciente={pacientes.find((p) => p.id === resultado.paciente_id)} />
              <RelatorioSintomas visita={resultado} />
              <DecisoesSugeridas decisoes={resultado.decisoes_sugeridas ?? []} />
              <OrientacoesFamilia visita={resultado} />
              <p className="sub">Confira e corrija antes da UBS revisar.</p>
              <div className="editar-acoes">
                {resultado.status === 'pendente' && <button className="btn-primario" onClick={() => setEditando(true)}>Editar registro</button>}
                <button onClick={() => navigate(`/visitas/${resultado.id}`)}>Ver ficha completa</button>
                <button onClick={() => setResultado(null)}>Registrar outra visita</button>
              </div>
            </>
          )}
        </div>
      </section>
    )
  }

  return (
    <section className="registrar">
      <h1>Nova visita</h1>
      <div className="alternar" role="tablist" aria-label="Paciente" data-novo={modoNovo}>
        <button role="tab" aria-selected={!modoNovo} className={!modoNovo ? 'ativo' : ''} onClick={() => setModoNovo(false)} disabled={!!corrigindo}>Paciente cadastrado</button>
        <button role="tab" aria-selected={modoNovo} className={modoNovo ? 'ativo' : ''} onClick={() => setModoNovo(true)} disabled={!!corrigindo}>Paciente novo</button>
      </div>
      {!modoNovo ? (
        <div className="paciente-card">
          {pacienteSel && <Avatar nome={pacienteSel.nome_ficticio} />}
          <label>
            Paciente
            <select value={pacienteId} onChange={(e) => setPacienteId(e.target.value)}>
              {!pacienteId && <option value="" disabled>Escolha o paciente</option>}
              {pacientes.map((p) => (
                <option key={p.id} value={p.id}>{p.nome_ficticio} · {idade(p.idade)} · {p.microarea}</option>
              ))}
            </select>
            {pacienteSel && (
              <span className="sub">{pacienteSel.condicoes.join(', ') || 'sem comorbidade informada'}{pacienteSel.endereco ? ` · ${pacienteSel.endereco}` : ''}</span>
            )}
          </label>
        </div>
      ) : (
        <div className="form-paciente">
          <label className="largo">
            Nome do paciente
            <input value={novo.nome} maxLength={80} autoComplete="off" onChange={(e) => setNovo({ ...novo, nome: e.target.value })} placeholder="Ex.: Rosa Lima" />
          </label>
          <label>
            Idade
            <input type="number" inputMode="numeric" min={0} max={120} value={novo.idade} onChange={(e) => setNovo({ ...novo, idade: e.target.value })} placeholder="anos" />
          </label>
          <label>
            Microárea
            <select value={novo.microarea} onChange={(e) => setNovo({ ...novo, microarea: e.target.value })}>
              <option value="">Escolha</option>
              {MICROAREAS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <label className="largo">
            Comorbidades
            <input value={novo.condicoes} maxLength={300} onChange={(e) => setNovo({ ...novo, condicoes: e.target.value })} placeholder="Separe por vírgula. Ex.: hipertensão, diabetes" />
          </label>
          <label className="largo check">
            <input type="checkbox" checked={novo.gestante} onChange={(e) => setNovo({ ...novo, gestante: e.target.checked })} />
            Gestante
          </label>
          <label className="largo">
            Endereço
            <input value={novo.endereco} maxLength={200} autoComplete="off" onChange={(e) => setNovo({ ...novo, endereco: e.target.value })} placeholder="Rua, número, referência" />
            <span className="sub">Fica só no cadastro do paciente; não é enviado para a IA.</span>
          </label>
        </div>
      )}

      {!modoNovo && tarefas.length > 0 && (
        <div className="pedidos-ubs">
          <h2>Pedidos da UBS para esta visita</h2>
          <ul className="tarefas">
            {tarefas.map((t) => (
              <li key={t.id}>
                <strong>{t.descricao}</strong>
                <div className="sub">
                  {t.criada_por}, {formatarData(t.criada_em)}
                  {t.status === 'nao_feita' && ` · não foi possível${t.observacao ? `: ${t.observacao}` : ''}`}
                </div>
                <div className="tarefa-acoes">
                  <input placeholder="Observação (opcional)" value={obs[t.id] ?? ''} onChange={(e) => setObs({ ...obs, [t.id]: e.target.value })} />
                  <button className="btn-feita" onClick={() => concluir(t, 'feita')}>Feito</button>
                  {t.status === 'aberta' && <button className="btn-nao-feita" onClick={() => concluir(t, 'nao_feita')}>Não foi possível</button>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="relato-card">
      <h2>O que foi relatado</h2>
      <ol className="etapas-audio" aria-live="polite">
        <li className={audio ? 'feita' : ''}>Grave ou envie o áudio</li>
        <li className={enviando && audio ? 'ativa' : ''}>A IA transcreve</li>
        <li className={enviando ? 'ativa' : ''}>A IA preenche a ficha</li>
        <li>A UBS valida</li>
      </ol>
      <div className="gravador">
        {!gravando ? (
          <button className="btn-mic" onClick={gravar} disabled={enviando} aria-label="Gravar relato"><IconeMic /></button>
        ) : (
          <button className="btn-mic gravando" onClick={parar} aria-label="Parar gravação"><span className="quadrado" /></button>
        )}
        <strong className="gravador-titulo">
          {gravando ? `Gravando… ${segundos}s / ${MAX_SEGUNDOS}s` : audio ? (audio instanceof File ? `Arquivo: ${audio.name}` : 'Relato gravado') : 'Toque e conte como foi a visita'}
        </strong>
        <span className="sub">
          {gravando ? 'Toque de novo para parar.' : `Até ${MAX_SEGUNDOS} segundos. Fale livremente sobre o paciente, sintomas e observações.`}
        </span>
        {!gravando && (
          <>
            <input ref={seletorArquivo} type="file" accept="audio/*,.mp3,.m4a,.ogg,.opus,.wav,.webm,.aac,.flac,.amr,.3gp,.3gpp" onChange={escolherArquivo} hidden />
            <button type="button" className="btn-arquivo" onClick={() => seletorArquivo.current?.click()} disabled={enviando}>Enviar arquivo de áudio</button>
          </>
        )}
        {erroMic && (
          <p className="erro">
            {erroMic}{' '}
            {emJanelaIncorporada() && <a href={window.location.href} target="_blank" rel="noopener noreferrer">Abrir em nova aba</a>}
          </p>
        )}
        {audio && !gravando && (
          <div className="audio-gravado">
            <audio controls src={audioUrl} onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setDuracaoAudio(e.currentTarget.duration)} />
            <span className="sub">
              {audio instanceof File ? 'Arquivo pronto para envio' : 'Gravação pronta para envio'} · {tamanho(audio)}
              {duracaoAudio != null && ` · ${Math.round(duracaoAudio)} s`}
            </span>
            <button onClick={() => setAudio(null)}>{audio instanceof File ? 'Remover arquivo' : 'Apagar gravação'}</button>
          </div>
        )}
      </div>

      <RoteiroVisita
        perguntas={roteiroVisita(modoNovo ? (novo.idade ? { grupo: novo.gestante ? 'gestante' : novo.condicoes ? 'cronico' : 'geral', idade: Number(novo.idade), condicoes: [] } : null) : pacienteSel)}
        onInserir={(t) => {
          setTexto((atual) => `${atual.trim()}${atual.trim() ? ' ' : ''}${t}`.slice(0, MAX_RELATO))
          window.requestAnimationFrame(() => {
            const c = campoRelato.current
            if (c) { c.focus(); c.setSelectionRange(c.value.length, c.value.length) }
          })
        }}
      />
      <label>
        {audio ? 'Complemento por escrito (opcional)' : 'ou escreva o que foi relatado'}
        <textarea
          ref={campoRelato}
          rows={5}
          maxLength={MAX_RELATO}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Ex.: Visitei uma senhora acamada. Está com tontura desde ontem, disse que esqueceu alguns remédios..."
        />
      </label>
      </div>

      {corrigindo && (
        <p className="aviso-fila">
          Corrigindo a visita registrada em {formatarData(corrigindo.registrada_em)}; ela continua na fila até ser reenviada.{' '}
          <button onClick={() => { setCorrigindo(null); setTexto(''); setAudio(null) }}>Cancelar correção</button>
        </p>
      )}
      {erro && <p className="erro">{erro}</p>}
      {aviso && pendentes.some((p) => !p.erro && eDoDono(p)) && <p className="aviso-fila">{aviso}</p>}

      <button className="btn-primario" onClick={enviar} disabled={enviando || gravando}>
        {enviando ? (audio ? 'Enviando áudio e transcrevendo com a IA…' : 'Organizando relato…') : online ? (audio ? 'Enviar áudio para a UBS' : 'Enviar para a UBS') : 'Guardar no aparelho'}
      </button>
      {enviando && <EquipeAgentes modo="enviando" comAudio={!!audio} />}

      {(pendentes.length > 0 || recebidas.length > 0) && (
        <div className="fila-envio">
          <h2>Fila de envio</h2>
          {pendentes.length > 0 && (
            <ul>
              {pendentes.map((p) => !eDoDono(p) ? (
                <li key={p.id_local}>
                  <span className="estado">Visita de outra conta: será enviada quando ela entrar neste aparelho</span>
                </li>
              ) : (
                <li key={p.id_local}>
                  <strong>{p.paciente_nome}</strong>
                  <span className="sub">{formatarData(p.registrada_em)} · {p.audio ? 'áudio' : 'texto'}</span>
                  {p.erro ? (
                    <>
                      <span className="estado erro-envio">Não enviada: {p.erro}</span>
                      <button onClick={() => corrigir(p)}>Corrigir</button>
                      <button onClick={() => tentarDeNovo(p)}>Tentar de novo</button>
                      <button onClick={() => descartar(p.id_local)}>Descartar</button>
                    </>
                  ) : (
                    <span className="estado">{online ? 'Enviando…' : 'Aguardando conexão'}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {pendentes.some((p) => !p.erro && eDoDono(p)) && online && <button onClick={() => sincronizar()}>Enviar agora</button>}
          {recebidas.length > 0 && (
            <ul>
              {recebidas.slice(0, 5).map((r) => (
                <li key={r.id_local}>
                  <span className="estado recebida">✓ Recebida pela UBS</span>
                  <Link to={`/visitas/${r.visita_id}`}>{r.paciente_nome}</Link>
                  <span className="sub">registrada {formatarData(r.registrada_em)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

function RoteiroVisita({ perguntas, onInserir }: { perguntas: PerguntaRoteiro[]; onInserir: (texto: string) => void }) {
  const [feitas, setFeitas] = useState<Set<string>>(new Set())
  const [aberto, setAberto] = useState(false)
  const visiveis = aberto ? perguntas : perguntas.slice(0, 4)
  return (
    <div className="roteiro-visita">
      <div className="roteiro-visita-topo">
        <strong>Roteiro da visita</strong>
        <span className="sub">{feitas.size} de {perguntas.length} perguntadas · toque para anotar no relato</span>
      </div>
      <div className="roteiro-perguntas">
        {visiveis.map((p) => (
          <button
            key={p.pergunta}
            type="button"
            className={`chip pergunta${feitas.has(p.pergunta) ? ' feita' : ''}`}
            aria-pressed={feitas.has(p.pergunta)}
            onClick={() => { setFeitas((f) => new Set(f).add(p.pergunta)); onInserir(p.inserir) }}
          >
            {feitas.has(p.pergunta) ? '✓ ' : ''}{p.pergunta}
          </button>
        ))}
      </div>
      {perguntas.length > 4 && <button type="button" className="btn-link" onClick={() => setAberto((a) => !a)}>{aberto ? 'Ver menos' : `Ver mais ${perguntas.length - 4} perguntas`}</button>}
    </div>
  )
}

function OrientacoesFamilia({ visita }: { visita: VisitaRegistro }) {
  const itens = orientacoesFamilia(visita)
  const [copiado, setCopiado] = useState(false)
  const texto = ['Orientações da visita do agente de saúde:', ...itens.map((o) => `• ${o.tema}: ${o.texto}`), `• ${ORIENTACAO_EMERGENCIA}`].join('\n')
  const compartilhar = async () => {
    if (navigator.share) {
      try { await navigator.share({ text: texto }) } catch { /* cancelado */ }
      return
    }
    await navigator.clipboard?.writeText(texto)
    setCopiado(true)
  }
  return (
    <div className="orientacoes-familia">
      <h3>Orientações para a família</h3>
      <p className="sub">Linguagem simples para ler ou enviar à família. São orientações gerais, não prescrição.</p>
      <ul>
        {itens.map((o) => <li key={o.tema}><b>{o.tema}:</b> {o.texto}</li>)}
        <li className="emergencia"><b>Emergência:</b> {ORIENTACAO_EMERGENCIA}</li>
      </ul>
      <div className="editar-acoes">
        <button type="button" onClick={compartilhar}>{copiado ? 'Copiado' : 'Compartilhar'}</button>
        <a className="botao-link" href={`https://wa.me/?text=${encodeURIComponent(texto)}`} target="_blank" rel="noreferrer">Enviar pelo WhatsApp</a>
      </div>
    </div>
  )
}
