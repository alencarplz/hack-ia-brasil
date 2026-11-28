import { NavLink, Route, Routes } from 'react-router-dom'
import Painel from './pages/Painel'
import Registrar from './pages/Registrar'
import FichaCaso from './pages/FichaCaso'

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
