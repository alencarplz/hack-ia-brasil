import { useCallback, useEffect, useState } from 'react'
import { NavLink, Route, Routes } from 'react-router-dom'
import { api, EVENTO_SESSAO_EXPIRADA } from './api'
import type { Sessao, Usuario } from './types'
import Painel from './pages/Painel'
import Registrar from './pages/Registrar'
import FichaCaso from './pages/FichaCaso'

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
  const [ultimoUsuario, setUltimoUsuario] = useState<Usuario | null>(null)
  const carregar = useCallback(() => {
    api.sessao().then(setSessao).catch(() => setSessao({ login_obrigatorio: false, usuario: null }))
  }, [])
  useEffect(() => {
    carregar()
    window.addEventListener(EVENTO_SESSAO_EXPIRADA, carregar)
    return () => window.removeEventListener(EVENTO_SESSAO_EXPIRADA, carregar)
  }, [carregar])
  useEffect(() => {
    if (sessao?.usuario) setUltimoUsuario(sessao.usuario)
  }, [sessao])
  const sair = () => api.logout().finally(() => {
    setUltimoUsuario(null)
    carregar()
  })
  const bloqueado = sessao?.login_obrigatorio && !sessao.usuario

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
            <NavLink to="/registrar">Registrar visita</NavLink>
          </nav>
        )}
        <div className="acesso">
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
        {bloqueado && <Login onEntrar={carregar} />}
        {sessao && (!bloqueado || ultimoUsuario) && (
          <div key={ultimoUsuario?.nome ?? ''} hidden={bloqueado}>
            <Routes>
              <Route path="/" element={<Painel />} />
              <Route path="/registrar" element={<Registrar />} />
              <Route path="/visitas/:id" element={<FichaCaso usuario={sessao.usuario ?? ultimoUsuario} />} />
            </Routes>
          </div>
        )}
      </main>
      <footer className="rodape">
        Sugestão automática: não é diagnóstico. A decisão é da equipe de saúde. Dados 100% fictícios.
      </footer>
    </div>
  )
}
