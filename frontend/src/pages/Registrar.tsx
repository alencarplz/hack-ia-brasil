import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, formatarData } from '../api'
import type { Paciente, Tarefa } from '../types'

const MAX_SEGUNDOS = 60

export default function Registrar() {
  const [pacientes, setPacientes] = useState<Paciente[]>([])
  const [pacienteId, setPacienteId] = useState('')
  const [texto, setTexto] = useState('')
  const [audio, setAudio] = useState<Blob | null>(null)
  const [gravando, setGravando] = useState(false)
  const [segundos, setSegundos] = useState(0)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const [tarefas, setTarefas] = useState<Tarefa[]>([])
  const [obs, setObs] = useState<Record<string, string>>({})
  const recorder = useRef<MediaRecorder | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const navigate = useNavigate()

  useEffect(() => {
    api.pacientes().then((ps) => {
      setPacientes(ps)
      if (ps[0]) setPacienteId(ps[0].id)
    }).catch((e) => setErro(e.message))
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

  const gravar = async () => {
    setErro('')
    try {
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
    } catch {
      setErro('Não foi possível acessar o microfone. Use o campo de texto.')
    }
  }

  const enviar = async () => {
    if (!texto.trim() && !audio) {
      setErro('Grave um áudio ou digite o relato.')
      return
    }
    setEnviando(true)
    setErro('')
    const form = new FormData()
    form.append('paciente_id', pacienteId)
    if (texto.trim()) form.append('relato_texto', texto.trim())
    if (audio) form.append('audio', audio, 'relato.webm')
    try {
      const visita = await api.criarVisita(form)
      navigate(`/visitas/${visita.id}`)
    } catch (e) {
      setErro((e as Error).message)
      setEnviando(false)
    }
  }

  return (
    <section className="registrar">
      <h1>Registrar visita</h1>
      <label>
        Paciente (fictício)
        <select value={pacienteId} onChange={(e) => setPacienteId(e.target.value)}>
          {pacientes.map((p) => (
            <option key={p.id} value={p.id}>{p.nome_ficticio} · {p.idade != null && `${p.idade} anos · `}{p.microarea}</option>
          ))}
        </select>
      </label>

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
          <button className="btn-gravar" onClick={gravar} disabled={enviando}>● Gravar relato</button>
        ) : (
          <button className="btn-parar" onClick={parar}>■ Parar ({segundos}s / {MAX_SEGUNDOS}s)</button>
        )}
        {audio && !gravando && <audio controls src={URL.createObjectURL(audio)} />}
      </div>

      <label>
        ou digite o relato
        <textarea
          rows={5}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Ex.: Visitei uma senhora acamada. Está com tontura desde ontem, disse que esqueceu alguns remédios..."
        />
      </label>

      {erro && <p className="erro">{erro}</p>}

      <button className="btn-primario" onClick={enviar} disabled={enviando || gravando}>
        {enviando ? 'Organizando relato...' : 'Enviar para a UBS'}
      </button>
    </section>
  )
}
