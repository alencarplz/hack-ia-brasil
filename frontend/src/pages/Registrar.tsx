import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, formatarData } from '../api'
import { CACHE_PACIENTES, descartar, donoAtual, eDoDono, enviarVisita, falhaTemporaria, guardar, novoIdLocal, sincronizar, useFilaOffline, type EnvioPendente } from '../filaOffline'
import type { Paciente, Tarefa } from '../types'
import { Avatar, IconeMic } from '../components'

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

export default function Registrar() {
  const [pacientes, setPacientes] = useState<Paciente[]>([])
  const [pacienteId, setPacienteId] = useState('')
  const [texto, setTexto] = useState('')
  const [audio, setAudio] = useState<Blob | null>(null)
  const audioUrl = useMemo(() => (audio ? URL.createObjectURL(audio) : ''), [audio])
  useEffect(() => () => { if (audioUrl) URL.revokeObjectURL(audioUrl) }, [audioUrl])
  const [gravando, setGravando] = useState(false)
  const [erroMic, setErroMic] = useState('')
  const [segundos, setSegundos] = useState(0)
  const [enviando, setEnviando] = useState(false)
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
  const pacienteSel = pacientes.find((p) => p.id === pacienteId)

  useEffect(() => () => {
    window.clearInterval(timer.current)
    if (recorder.current?.state === 'recording') recorder.current.stop()
  }, [])

  useEffect(() => {
    const usar = (ps: Paciente[]) => {
      setPacientes(ps)
      if (ps[0]) setPacienteId(ps[0].id)
    }
    api.pacientes().then((ps) => {
      localStorage.setItem(CACHE_PACIENTES, JSON.stringify(ps))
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

  const enviar = async () => {
    if (!texto.trim() && !audio) {
      setErro('Grave um áudio ou digite o relato.')
      return
    }
    if (texto.trim().length > MAX_RELATO) {
      setErro(`Encurte o relato para até ${MAX_RELATO} caracteres.`)
      return
    }
    setEnviando(true)
    setErro('')
    setAviso('')
    const envio: EnvioPendente = {
      id_local: corrigindo?.id_local ?? novoIdLocal(),
      paciente_id: pacienteId,
      paciente_nome: pacientes.find((p) => p.id === pacienteId)?.nome_ficticio ?? pacienteId,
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
      navigate(`/visitas/${visita.id}`)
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

  return (
    <section className="registrar">
      <h1>Nova visita</h1>
      <div className="paciente-card">
        {pacienteSel && <Avatar nome={pacienteSel.nome_ficticio} />}
        <label>
          Paciente (fictício)
          <select value={pacienteId} onChange={(e) => setPacienteId(e.target.value)}>
            {pacientes.map((p) => (
              <option key={p.id} value={p.id}>{p.nome_ficticio} · {p.idade} anos · {p.microarea}</option>
            ))}
          </select>
        </label>
      </div>

      {tarefas.length > 0 && (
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
            <audio controls src={audioUrl} />
            <button onClick={() => setAudio(null)}>{audio instanceof File ? 'Remover arquivo' : 'Apagar gravação'}</button>
          </div>
        )}
      </div>

      <label>
        ou digite o relato
        <textarea
          rows={5}
          maxLength={MAX_RELATO}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Ex.: Visitei uma senhora acamada. Está com tontura desde ontem, disse que esqueceu alguns remédios..."
        />
      </label>

      {corrigindo && (
        <p className="aviso-fila">
          Corrigindo a visita registrada em {formatarData(corrigindo.registrada_em)}; ela continua na fila até ser reenviada.{' '}
          <button onClick={() => { setCorrigindo(null); setTexto(''); setAudio(null) }}>Cancelar correção</button>
        </p>
      )}
      {erro && <p className="erro">{erro}</p>}
      {aviso && pendentes.some((p) => !p.erro && eDoDono(p)) && <p className="aviso-fila">{aviso}</p>}

      <button className="btn-primario" onClick={enviar} disabled={enviando || gravando}>
        {enviando ? 'Organizando relato...' : online ? 'Enviar para a UBS' : 'Guardar no aparelho'}
      </button>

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
