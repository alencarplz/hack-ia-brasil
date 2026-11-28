import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import type { Paciente, RespostaWhatsApp } from '../types'

type Mensagem = { de: 'acs' | 'bot'; texto: string; pacientes?: RespostaWhatsApp['pacientes']; visitaId?: string }

const AJUDA = 'Olá! Envie o relato da visita. Em seguida eu pergunto de qual paciente é. Para desistir, envie cancelar.'
const hora = () => new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

export default function WhatsApp() {
  const [pacientes, setPacientes] = useState<Paciente[]>([])
  const [microarea, setMicroarea] = useState('')
  const [status, setStatus] = useState<{ configurado: boolean; acs_autorizados: number } | null>(null)
  const [mensagens, setMensagens] = useState<(Mensagem & { hora: string })[]>([{ de: 'bot', texto: AJUDA, hora: hora() }])
  const [texto, setTexto] = useState('')
  const [pendente, setPendente] = useState('')
  const [enviando, setEnviando] = useState(false)
  const fim = useRef<HTMLDivElement>(null)

  useEffect(() => {
    api.pacientes().then((ps) => { setPacientes(ps); setMicroarea((m) => m || ps[0]?.microarea || '') }).catch(() => {})
    api.whatsappStatus().then(setStatus).catch(() => {})
  }, [])
  useEffect(() => { fim.current?.scrollIntoView({ block: 'end' }) }, [mensagens])

  const ultimaLista = mensagens.map((m) => !!m.pacientes?.length).lastIndexOf(true)
  const microareas = [...new Set(pacientes.map((p) => p.microarea))].sort()
  const falar = (m: Mensagem) => setMensagens((ms) => [...ms, { ...m, hora: hora() }])

  const enviar = async (relato: string, paciente_id?: string) => {
    setEnviando(true)
    try {
      const r = await api.simularWhatsApp({ texto: relato, microarea, paciente_id })
      setPendente(r.pacientes?.length ? relato : '')
      r.respostas.forEach((t, i) => falar({ de: 'bot', texto: t, pacientes: i === r.respostas.length - 1 ? r.pacientes : undefined, visitaId: r.visita_id }))
    } catch (e) {
      falar({ de: 'bot', texto: `Não consegui registrar agora (${(e as Error).message}). Tente de novo.` })
    } finally {
      setEnviando(false)
    }
  }

  const aoEnviar = (e: React.FormEvent) => {
    e.preventDefault()
    const t = texto.trim()
    if (!t || enviando) return
    setTexto('')
    falar({ de: 'acs', texto: t })
    if (/^cancelar$/i.test(t)) {
      setPendente('')
      falar({ de: 'bot', texto: pendente ? 'Relato descartado.' : 'Não há relato aguardando.' })
      return
    }
    enviar(t)
  }

  const escolher = (id: string, titulo: string) => {
    if (!pendente || enviando) return
    falar({ de: 'acs', texto: titulo })
    enviar(pendente, id)
  }

  return (
    <section>
      <header className="cabecalho-pagina">
        <div>
          <h1>WhatsApp do ACS</h1>
          <p className="sub">O ACS manda o relato pelo WhatsApp, escolhe o paciente e a visita entra na fila da UBS.</p>
        </div>
        <span className={`selo-canal ${status?.configurado ? 'on' : ''}`}>
          {status?.configurado ? `Conectado à Meta · ${status.acs_autorizados} ACS` : 'Simulação: número da Meta não configurado'}
        </span>
      </header>

      <div className="whats-grade">
        <div className="telefone" aria-label="Conversa simulada do WhatsApp">
          <div className="telefone-topo">
            <span className="telefone-avatar" aria-hidden>PA</span>
            <div><strong>PortaAporta</strong><small>{enviando ? 'digitando…' : 'online'}</small></div>
          </div>
          <div className="telefone-conversa" aria-live="polite">
            {mensagens.map((m, i) => (
              <div key={i} className={`bolha ${m.de}`}>
                <p>{m.texto}</p>
                {m.pacientes && pendente && i === ultimaLista && (
                  <ul className="bolha-lista">
                    {m.pacientes.map((p) => (
                      <li key={p.id}><button type="button" onClick={() => escolher(p.id, p.titulo)} disabled={enviando}>
                        <strong>{p.titulo}</strong><small>{p.descricao}</small>
                      </button></li>
                    ))}
                  </ul>
                )}
                {m.visitaId && <Link to={`/visitas/${m.visitaId}`} className="bolha-link">Ver a ficha na UBS →</Link>}
                <time>{m.hora}</time>
              </div>
            ))}
            <div ref={fim} />
          </div>
          <form className="telefone-entrada" onSubmit={aoEnviar}>
            <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Relato da visita…" aria-label="Mensagem" maxLength={5000} />
            <button type="submit" className="btn-enviar" disabled={!texto.trim() || enviando} aria-label="Enviar">➤</button>
          </form>
        </div>

        <div className="coluna">
          <div className="painel">
            <h2>Microárea do ACS</h2>
            <p className="sub">No WhatsApp real, a microárea vem do número cadastrado do ACS.</p>
            <select value={microarea} onChange={(e) => setMicroarea(e.target.value)} aria-label="Microárea">
              {microareas.map((m) => <option key={m}>{m}</option>)}
            </select>
          </div>
          <div className="painel">
            <h2>Como funciona</h2>
            <ol className="passos-whats">
              <li><strong>O ACS envia</strong> um áudio ou texto com o relato.</li>
              <li><strong>O copiloto acha o paciente</strong> pelo nome e idade citados, ou mostra a lista da microárea.</li>
              <li><strong>A visita entra na fila da UBS</strong> com ficha, alertas e próximos passos.</li>
              <li><strong>Nenhum dado de saúde volta</strong> para a conversa: só o código da visita.</li>
            </ol>
            {!status?.configurado && <p className="sub">Para o número real, configure as chaves WHATSAPP_* do backend (veja o README).</p>}
          </div>
        </div>
      </div>
    </section>
  )
}
