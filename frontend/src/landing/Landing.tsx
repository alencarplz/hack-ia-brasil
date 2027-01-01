import { useEffect, useRef, useState } from 'react';
import './landing.css';

const FOTO = (n: string) => `/images/${n}.jpg`;
const CARDS = [
  ['acs-bebe', 'Na porta', 'O agente fala o que viu, enquanto a conversa está fresca.'],
  ['acs-gestante', 'Na ficha', 'O relato vira campos que o agente confere e corrige.'],
  ['revisao-ubs', 'Na UBS', 'A equipe vê o motivo de cada alerta e decide.'],
];
const METRICAS = [
  ['277.453', 'agentes comunitários cofinanciados em 2025 (Secom, 2026).'],
  ['3', 'momentos: falar, organizar e validar.'],
  ['1', 'relato de voz como ponto de partida da ficha.'],
];
const ABAS: Record<string, string[][]> = {
  'Transcrição': [['Relato', '“Parou o remédio há quatro dias e está com tontura.”']],
  'Triagem': [['Prioridade sugerida', 'Olhar hoje'], ['Motivo', 'Medicação interrompida e tontura']],
  'Resumo UBS': [['Tarefa', 'Conferir medicação e pressão'], ['Decisão', 'Aguardando validação da equipe']],
};

export default function Landing({ onAbrir }: { onAbrir: (rota: string) => void }) {
  const raiz = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState(false);
  const [aba, setAba] = useState('Transcrição');

  useEffect(() => {
    const obs = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('in'); obs.unobserve(e.target); }
    }), { threshold: 0.12 });
    raiz.current?.querySelectorAll('.rv').forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, []);

  return (
    <div className="ox" ref={raiz}>
      <header className="ox-nav" onMouseLeave={() => setMenu(false)}>
        <a className="ox-marca" href="#topo">PortaAPorta</a>
        <div className="ox-links">
          <button aria-expanded={menu} onClick={() => setMenu(!menu)} onMouseEnter={() => setMenu(true)}>Como funciona</button>
          <a href="#demo">Demonstração</a>
          <a href="#privacidade">Privacidade</a>
        </div>
        <button className="ox-btn" onClick={() => onAbrir('/registrar')}>Testar o copiloto</button>
        {menu && (
          <div className="ox-mega" onClick={() => setMenu(false)}>
            {CARDS.map(([img, t]) => <a key={img} href="#jornada"><img src={FOTO(img)} alt="" />{t}</a>)}
            <div><a href="#camadas">Da voz à ficha</a><a href="#demo">Ver o painel</a><a href="#privacidade">Cuidado com os dados</a></div>
          </div>
        )}
      </header>

      <section className="ox-hero" id="topo">
        <img src={FOTO('acs-rua')} alt="Agentes de saúde conversam com uma idosa na porta de casa" />
        <div>
          <h1>O cuidado começa na porta.</h1>
          <p>Registre a visita por voz e leve à UBS o que precisa de atenção.</p>
          <button className="ox-btn" onClick={() => onAbrir('/registrar')}>Gravar uma visita</button>
        </div>
      </section>

      <section id="jornada" className="ox-w ox-cards">
        {CARDS.map(([img, t, d], i) => (
          <article key={img} className="rv" style={{ transitionDelay: `${i * 0.12}s` }}>
            <div><img src={FOTO(img)} alt="" loading="lazy" /></div><h3>{t}</h3><p>{d}</p>
          </article>
        ))}
      </section>

      <section className="ox-w ox-impacto">
        <h2 className="rv">O que se ouve em casa precisa chegar a quem cuida.</h2>
        <div>{METRICAS.map(([n, d]) => <p key={n} className="rv"><b>{n}</b>{d}</p>)}</div>
      </section>

      <section className="ox-escuro" id="camadas">
        <div className="ox-w">
          <h2 className="rv">Da voz à ficha, em camadas.</h2>
          <div className="ox-camadas">
            {[['Áudio', 'A fala do agente, gravada na visita.'], ['Transcrição', 'O relato em texto, que pode ser corrigido.'], ['Ficha', 'Sintomas, medicação e necessidades.'], ['Alerta explicado', 'O trecho que justifica a prioridade.']].map(([t, d], i) => (
              <div key={t} className="rv" style={{ transitionDelay: `${i * 0.15}s`, marginInline: `${i * 4}%` }}><b>{t}</b><span>{d}</span></div>
            ))}
          </div>
        </div>
      </section>

      <section className="ox-painel" id="demo">
        <img src={FOTO('familia-quintal')} alt="" loading="lazy" />
        <div className="ox-vidro">
          <h2>{aba}</h2>
          <dl aria-live="polite">{ABAS[aba].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          <small>Exemplo fictício. IA sugere, equipe valida. Não é diagnóstico.</small>
          <div className="ox-abas" role="group" aria-label="Escolher visão">
            {Object.keys(ABAS).map((a) => <button key={a} aria-pressed={a === aba} onClick={() => setAba(a)}>{a}</button>)}
          </div>
        </div>
      </section>

      <footer id="privacidade">
        <div className="ox-w">
          <div><h3>Privacidade</h3><p>Dados pessoais são tratados antes do uso de IA externa.</p></div>
          <div><h3>Contexto SUS</h3><p>Pensado para o agente comunitário e a UBS. Não é produto oficial nem tem parceria com o SUS.</p></div>
          <div><h3>Projeto</h3><p>Protótipo de hackathon com dados fictícios e imagens ilustrativas.</p><a href="https://github.com/alencarplz/hack-ia-brasil">Ver no GitHub</a></div>
        </div>
      </footer>
    </div>
  );
}
