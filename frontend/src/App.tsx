import { useCallback, useEffect, useState } from 'react'
import { NavLink, Route, Routes } from 'react-router-dom'
import { api, EVENTO_SESSAO_EXPIRADA } from './api'
import type { Sessao } from './types'
import Painel from './pages/Painel'
import Registrar from './pages/Registrar'
import FichaCaso from './pages/FichaCaso'
import Territorio from './pages/Territorio'
import { definirDono, eDoDono, limparDadosLocais, sincronizar, useFilaOffline } from './filaOffline'

const CHAVE_SESSAO = 'copiloto:sessao'

function Login({ onEntrar }: { onEntrar: () => void }) {
  const [login, setLogin] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const entrar = async (e: React.FormEvent) => {
    e.preventDefault()
    setErro('')
    try {
      await api.login(login, senha)
      onEntrar()
    } catch (err) {
      setErro((err as Error).message)
    }
  }
  return (
    <form className="painel login" onSubmit={entrar}>
      <h1>Entrar</h1>
      <label>Usuário<input value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" required /></label>
      <label>Senha<input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" required /></label>
      {erro && <p className="erro">{erro}</p>}
      <button type="submit">Entrar</button>
    </form>
  )
}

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
    localStorage.setItem(CHAVE_SESSAO, JSON.stringify({ login_obrigatorio: true, usuario: null }))
    carregar()
  })
  const bloqueado = sessao?.login_obrigatorio && !sessao.usuario
  const { pendentes, online } = useFilaOffline()
  const aguardando = pendentes.filter((p) => !p.erro && eDoDono(p)).length
  useEffect(() => {
    if (!sessao || bloqueado) return
    sincronizar()
    const id = window.setInterval(() => { if (navigator.onLine) sincronizar() }, 20000)
    return () => window.clearInterval(id)
  }, [sessao, bloqueado])

  return (
    <div className="app">
      <header className="topo">
        <div className="marca">
          <span className="logo">+</span>
          <div>
            <strong>Copiloto de Visita Domiciliar</strong>
            <small>Apoio ao ACS e à equipe da UBS</small>
          </div>
        </div>
        {!bloqueado && (
          <nav>
            <NavLink to="/" end>Painel UBS</NavLink>
            <NavLink to="/territorio">Território</NavLink>
            <NavLink to="/registrar">Registrar visita</NavLink>
          </nav>
        )}
        <div className="acesso">
          <NavLink to="/registrar" className={`conexao ${online ? 'on' : 'off'}`} title="Fila de envio do ACS">
            {online ? 'Online' : 'Sem conexão'}
            {aguardando > 0 && ` · ${aguardando} aguardando envio`}
          </NavLink>
          {sessao?.usuario ? (
            <>
              <span>{sessao.usuario.nome} ({sessao.usuario.papel.toUpperCase()})</span>
              <button onClick={sair}>Sair</button>
            </>
          ) : sessao && !sessao.login_obrigatorio ? (
            <span>Modo demo (sem login)</span>
          ) : null}
        </div>
      </header>
      <main>
        {!sessao ? null : bloqueado ? (
          <Login onEntrar={carregar} />
        ) : (
          <Routes>
            <Route path="/" element={<Painel />} />
            <Route path="/territorio" element={<Territorio />} />
            <Route path="/registrar" element={<Registrar />} />
            <Route path="/visitas/:id" element={<FichaCaso usuario={sessao.usuario} />} />
          </Routes>
        )}
      </main>
      <footer className="rodape">
        Sugestão automática: não é diagnóstico. A decisão é da equipe de saúde. Dados 100% fictícios.
      </footer>
    </div>
  )
}
