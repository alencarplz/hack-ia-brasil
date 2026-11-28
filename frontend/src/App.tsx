import { useState } from 'react'
import { NavLink, Route, Routes } from 'react-router-dom'
import { TOKEN_KEY } from './api'
import Painel from './pages/Painel'
import Registrar from './pages/Registrar'
import FichaCaso from './pages/FichaCaso'

function Acesso() {
  const [token, setToken] = useState(localStorage.getItem(TOKEN_KEY) ?? '')
  const salvar = () => {
    if (token.trim()) localStorage.setItem(TOKEN_KEY, token.trim())
    else localStorage.removeItem(TOKEN_KEY)
    window.location.reload()
  }
  return (
    <form className="acesso" onSubmit={(e) => { e.preventDefault(); salvar() }}>
      <input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Token de acesso" aria-label="Token de acesso" />
      <button type="submit">Entrar</button>
    </form>
  )
}

export default function App() {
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
        <nav>
          <NavLink to="/" end>Painel UBS</NavLink>
          <NavLink to="/registrar">Registrar visita</NavLink>
        </nav>
        <Acesso />
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Painel />} />
          <Route path="/registrar" element={<Registrar />} />
          <Route path="/visitas/:id" element={<FichaCaso />} />
        </Routes>
      </main>
      <footer className="rodape">
        Sugestão automática: não é diagnóstico. A decisão é da equipe de saúde. Dados 100% fictícios.
      </footer>
    </div>
  )
}
