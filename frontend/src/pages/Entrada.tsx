import { useEffect, useState } from 'react'
import { api } from '../api'
import type { Usuario } from '../types'
import { BannerACS, EquipeAgentes } from '../agentes'
import { Logo } from '../components'

type Aba = 'entrar' | 'cadastro'

/** Tela de entrada do agente: login, cadastro (ACS com microárea ou equipe da UBS) e, sem contas, o modo demo. */
export default function Entrada({ demo, onEntrar }: { demo: boolean; onEntrar: (u: Usuario | null) => void }) {
  const [aba, setAba] = useState<Aba>(demo ? 'cadastro' : 'entrar')
  const [login, setLogin] = useState('')
  const [senha, setSenha] = useState('')
  const [nome, setNome] = useState('')
  const [papel, setPapel] = useState<'acs' | 'ubs'>('acs')
  const [microarea, setMicroarea] = useState('')
  const [codigo, setCodigo] = useState('')
  const [microareas, setMicroareas] = useState<string[]>([])
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  useEffect(() => { api.microareas().then(setMicroareas).catch(() => setMicroareas([])) }, [])

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault()
    setErro('')
    setEnviando(true)
    try {
      const u = aba === 'entrar'
        ? await api.login(login.trim().toLowerCase(), senha)
        : await api.cadastro({ nome, login: login.trim().toLowerCase(), papel, senha, microarea: papel === 'acs' ? microarea : undefined, codigo: codigo || undefined })
      onEntrar(u)
    } catch (err) {
      setErro((err as Error).message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="entrada">
      <section className="entrada-marca">
        <BannerACS />
        <span className="entrada-logo"><Logo size={64} /></span>
        <h1>Porta<span>Aporta</span></h1>
        <p className="entrada-frase">O ACS fala o que viu. A UBS sabe por onde começar.</p>
        <ul>
          <li><b>Relato por voz</b> vira ficha estruturada</li>
          <li><b>Alertas explicados</b> e prioridade sugerida</li>
          <li><b>Mapa do bairro</b> com as UBS próximas</li>
          <li><b>Funciona sem internet</b> e reenvia sem duplicar</li>
        </ul>
        <EquipeAgentes modo="demo" />
      </section>

      <form className="entrada-form" onSubmit={enviar}>
        <div className="abas-entrada" role="tablist" aria-label="Entrar ou criar cadastro">
          <button type="button" role="tab" aria-selected={aba === 'entrar'} className={aba === 'entrar' ? 'ativa' : ''} onClick={() => { setAba('entrar'); setErro('') }}>Entrar</button>
          <button type="button" role="tab" aria-selected={aba === 'cadastro'} className={aba === 'cadastro' ? 'ativa' : ''} onClick={() => { setAba('cadastro'); setErro('') }}>Criar cadastro</button>
        </div>
        <h2>{aba === 'entrar' ? 'Bem-vindo de volta' : 'Cadastro do agente'}</h2>
        <p className="sub">{aba === 'entrar' ? 'Entre com sua matrícula ou CPF.' : 'Leva menos de um minuto.'}</p>

        {aba === 'cadastro' && (
          <>
            <div className="perfil-opcoes" role="radiogroup" aria-label="Perfil">
              <label className={papel === 'acs' ? 'ativa' : ''}><input type="radio" name="papel" checked={papel === 'acs'} onChange={() => setPapel('acs')} /><b>ACS</b><span>Registro as visitas</span></label>
              <label className={papel === 'ubs' ? 'ativa' : ''}><input type="radio" name="papel" checked={papel === 'ubs'} onChange={() => setPapel('ubs')} /><b>Equipe UBS</b><span>Reviso a fila</span></label>
            </div>
            <label>Nome completo<input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" minLength={3} required /></label>
          </>
        )}
        <label>Matrícula ou CPF<input value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" pattern="[A-Za-z0-9._\-]{3,40}" title="Letras, números, ponto, traço ou sublinhado" required /></label>
        {aba === 'cadastro' && papel === 'acs' && (
          <label>Microárea (bairro)
            <select value={microarea} onChange={(e) => setMicroarea(e.target.value)} required>
              <option value="">Escolha o bairro</option>
              {microareas.map((m) => <option key={m}>{m}</option>)}
            </select>
          </label>
        )}
        <label>Senha<input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete={aba === 'entrar' ? 'current-password' : 'new-password'} minLength={aba === 'cadastro' ? 8 : undefined} required /></label>
        {aba === 'cadastro' && <label>{papel === 'ubs' ? 'Código da equipe UBS' : 'Código da unidade'} <small>{papel === 'ubs' ? '(obrigatório)' : '(se a UBS exigir)'}</small><input value={codigo} onChange={(e) => setCodigo(e.target.value)} autoComplete="off" required={papel === 'ubs'} /></label>}
        {erro && <p className="erro" role="alert">{erro}</p>}
        <button type="submit" className="btn-primario" disabled={enviando}>{enviando ? 'Aguarde…' : aba === 'entrar' ? 'Entrar' : 'Criar cadastro e entrar'}</button>
        {demo && <button type="button" className="btn-demo" onClick={() => onEntrar(null)}>Entrar no modo demo, sem login</button>}
      </form>
    </div>
  )
}

/** Abertura: a porta do logo abre e o nome surge (~1,6 s). Pulada quando o aparelho pede menos movimento. */
export function Abertura({ onFim }: { onFim: () => void }) {
  const [saindo, setSaindo] = useState(false)
  useEffect(() => {
    const t1 = window.setTimeout(() => setSaindo(true), 1500)
    const t2 = window.setTimeout(onFim, 1850)
    return () => { window.clearTimeout(t1); window.clearTimeout(t2) }
  }, [onFim])
  return (
    <div className={`abertura${saindo ? ' saindo' : ''}`} onClick={onFim} role="presentation">
      <svg width="112" height="112" viewBox="0 0 40 40" aria-hidden className="abertura-logo">
        <defs>
          <linearGradient id="abertura-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#3b6cff" />
            <stop offset="1" stopColor="#16b380" />
          </linearGradient>
        </defs>
        <rect width="40" height="40" rx="11" fill="url(#abertura-grad)" />
        <path className="abertura-casa" d="M9 19.5 20 10l11 9.5V30a1.5 1.5 0 0 1-1.5 1.5h-19A1.5 1.5 0 0 1 9 30z" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinejoin="round" pathLength={1} />
        <rect className="abertura-luz" x="17" y="22.5" width="6" height="9" fill="#fff" />
        <path className="abertura-porta" d="M17 31.5V22.5h6v9z" fill="#dfe8ff" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
      <h1 className="abertura-nome">Porta<span>Aporta</span></h1>
      <p className="abertura-frase">Copiloto de visita do ACS</p>
    </div>
  )
}
