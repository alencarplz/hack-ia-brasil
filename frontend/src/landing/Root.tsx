import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import App from '../App';
import Landing from './Landing';

export default function Root() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [entrou, setEntrou] = useState(pathname !== '/');

  const ir = (rota: string, sistema: boolean) => {
    setEntrou(sistema);
    navigate(rota);
    window.scrollTo(0, 0);
  };

  if (!entrou) return <Landing onAbrir={(rota) => ir(rota, true)} />;

  return (
    <>
      <App />
      <button
        type="button"
        className="btn-primario"
        style={{ position: 'fixed', left: 16, bottom: 56, zIndex: 1100, width: 'auto' }}
        onClick={() => ir('/', false)}
      >
        ← Início
      </button>
    </>
  );
}
