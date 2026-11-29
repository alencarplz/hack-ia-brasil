import { useCallback, useEffect, useState } from 'react'
import { NavLink, Route, Routes, useNavigate } from 'react-router-dom'
import { api, EVENTO_SESSAO_EXPIRADA } from './api'
import type { Sessao, Usuario } from './types'
import Entrada, { Abertura } from './pages/Entrada'
import Painel from './pages/Painel'
import Registrar from './pages/Registrar'
import FichaCaso from './pages/FichaCaso'
import Territorio from './pages/Territorio'
import MapaCalorPagina from './pages/MapaCalor'
import WhatsApp from './pages/WhatsApp'
import MeuDia from './pages/MeuDia'
import Roteiros from './pages/Roteiros'
import { definirDono, eDoDono, limparDadosLocais, sincronizar, useFilaOffline } from './filaOffline'
import { Logo } from './components'

const CHAVE_SESSAO = 'copiloto:sessao'
const CHAVE_MENU = 'copiloto:menu-fechado'
const CHAVE_DEMO = 'copiloto:demo-entrou'
const CHAVE_ABERTURA = 'copiloto:abertura-vista'
const menosMovimento = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export default function App() {
  const [sessao, setSessao] = useState<Sessao | null>(null)
  const carregar = useCallback(() => {
    const usar = (s: Sessao) => {
      definirDono(s.usuario ? s.usuario.login || `${s.usuario.papel}:${s.usuario.nome}` : null)
      setSessao(s)
    }
    api.sessao().then((s) => {
      localStorage.setItem(CHAVE_SESSAO, JSON.stringify(s))
      usar(s)
    }).catch(() => {
      const salva = localStorage.getItem(CHAVE_SESSAO)
      usar(salva ? JSON.parse(salva) : { login_obrigatorio: true, usuario: null })
    })
  }, [])
  useEffect(() => {
    carregar()
    window.addEventListener(EVENTO_SESSAO_EXPIRADA, carregar)
    return () => window.removeEventListener(EVENTO_SESSAO_EXPIRADA, carregar)
  }, [carregar])
  const sair = () => api.logout().finally(() => {
    limparDadosLocais()
    sessionStorage.removeItem(CHAVE_DEMO)
    setDemoEntrou(false)
    localStorage.setItem(CHAVE_SESSAO, JSON.stringify({ login_obrigatorio: true, usuario: null }))
    carregar()
  })
  const bloqueado = sessao?.login_obrigatorio && !sessao.usuario
  const navegar = useNavigate()
  const [abertura, setAbertura] = useState(() => !sessionStorage.getItem(CHAVE_ABERTURA) && !menosMovimento())
  const fimAbertura = useCallback(() => { sessionStorage.setItem(CHAVE_ABERTURA, '1'); setAbertura(false) }, [])
  const [demoEntrou, setDemoEntrou] = useState(() => sessionStorage.getItem(CHAVE_DEMO) === '1')
  const naEntrada = !!sessao && (bloqueado || (!sessao.login_obrigatorio && !sessao.usuario && !demoEntrou))
  const entrar = (u: Usuario | null) => {
    if (!u) {
      sessionStorage.setItem(CHAVE_DEMO, '1')
      setDemoEntrou(true)
    }
    carregar()
    navegar(u?.papel === 'acs' ? '/meu-dia' : '/')
  }
  const { pendentes, online } = useFilaOffline()
  const aguardando = pendentes.filter((p) => !p.erro && eDoDono(p)).length
  useEffect(() => {
    if (!sessao || bloqueado) return
    sincronizar()
    const id = window.setInterval(() => { if (navigator.onLine) sincronizar() }, 20000)
    return () => window.clearInterval(id)
  }, [sessao, bloqueado])

  const [menuFechado, setMenuFechado] = useState(() => localStorage.getItem(CHAVE_MENU) === '1')
  const alternarMenu = () => setMenuFechado((f) => {
    localStorage.setItem(CHAVE_MENU, f ? '0' : '1')
    return !f
  })

  if (abertura) return <Abertura onFim={fimAbertura} />
  if (naEntrada) return <Entrada demo={!sessao.login_obrigatorio} onEntrar={entrar} />

  return (
    <div className={`app${menuFechado ? ' menu-fechado' : ''}`}>
      <aside className="lateral">
        <button type="button" className="btn-menu" onClick={alternarMenu} aria-expanded={!menuFechado} aria-label={menuFechado ? 'Abrir menu' : 'Fechar menu'} title={menuFechado ? 'Abrir menu' : 'Fechar menu'}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            {menuFechado ? <path d="M4 6h16M4 12h16M4 18h16" /> : <path d="M15 6l-6 6 6 6" />}
          </svg>
        </button>
        <div className="marca">
          <span className="logo"><Logo size={menuFechado ? 34 : 44} /></span>
          <div>
            <strong>Porta<span>Aporta</span></strong>
            <small>Copiloto de visita do ACS</small>
          </div>
        </div>
        {!bloqueado && (
          <nav>
            <NavLink to="/meu-dia" aria-label="Meu dia" title="Meu dia"><svg className="nav-icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16v13H4zM4 11h16M8 3v4M16 3v4M8 15h3" /></svg><span>Meu dia</span></NavLink>
            <NavLink to="/" end aria-label="Painel UBS" title="Painel UBS"><svg className="nav-icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16M4 12h16M4 19h10" /></svg><span>Painel UBS</span></NavLink>
            {sessao?.usuario?.papel !== 'acs' && <NavLink to="/roteiros" aria-label="Roteiros dos ACS" title="Roteiros dos ACS"><svg className="nav-icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 15V9a3 3 0 0 1 3-3h5M18 9v6a3 3 0 0 1-3 3h-5" /></svg><span>Roteiros</span></NavLink>}
            <NavLink to="/territorio" aria-label="Território" title="Território"><svg className="nav-icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" /></svg><span>Território</span></NavLink>
            <NavLink to="/mapa" aria-label="Mapa de calor" title="Mapa de calor"><svg className="nav-icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14" /></svg><span>Mapa de calor</span></NavLink>
            <NavLink to="/whatsapp" aria-label="WhatsApp" title="WhatsApp"><svg className="nav-icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1.3-3.9A8 8 0 1 1 8 19.2L4 20z" /></svg><span>WhatsApp</span></NavLink>
            <NavLink to="/registrar" aria-label="Registrar visita" title="Registrar visita">
              <svg className="nav-icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3" /></svg><span>Registrar visita</span>
              {aguardando > 0 && <span className="contador" title="Visitas aguardando envio">{aguardando}</span>}
            </NavLink>
          </nav>
        )}
        <div className="acesso">
          <NavLink to="/registrar" className={`conexao ${online ? 'on' : 'off'}`} title="Fila de envio do ACS">
            {online ? 'Online' : 'Sem conexão'}
            {aguardando > 0 && ` · ${aguardando} aguardando envio`}
          </NavLink>
          {sessao?.usuario ? (
            <>
              <span className="usuario"><strong>{sessao.usuario.nome}</strong>{sessao.usuario.papel.toUpperCase()}</span>
              <button className="btn-sair" onClick={sair}>Sair</button>
            </>
          ) : sessao && !sessao.login_obrigatorio ? (
            <>
              <span className="usuario"><strong>Modo demo</strong>sem login</span>
              <button className="btn-sair" onClick={sair}>Sair</button>
            </>
          ) : null}
        </div>
      </aside>
      <div className="conteudo">
        <main>
          {!sessao ? null : (
            <Routes>
              <Route path="/" element={<Painel usuario={sessao.usuario} />} />
              <Route path="/territorio" element={<Territorio />} />
              <Route path="/mapa" element={<MapaCalorPagina />} />
              <Route path="/roteiros" element={<Roteiros />} />
              <Route path="/meu-dia" element={<MeuDia usuario={sessao.usuario} />} />
              <Route path="/registrar" element={<Registrar />} />
              <Route path="/whatsapp" element={<WhatsApp />} />
              <Route path="/visitas/:id" element={<FichaCaso usuario={sessao.usuario} />} />
            </Routes>
          )}
        </main>
        <footer className="rodape">
          A IA sugere, a equipe valida. Não é diagnóstico.
        </footer>
      </div>
    </div>
  )
}
