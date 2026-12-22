import { useState } from 'react';
import './landing.css';

const DEMOS = [
  { nome: 'Áudio na visita', img: 'relato-audio', entrada: '“Parou o remédio há 4 dias e amanheceu trocando nomes.”', saida: 'Alarme: conferir cartela e pressão em 24h.' },
  { nome: 'Conversa em casa', img: 'visita-varanda', entrada: '“Nem caiu de novo ontem, mas escorregou no banheiro.”', saida: 'Atenção: apoio familiar e avaliar CRAS.' },
  { nome: 'Validação na UBS', img: 'revisao-ubs', entrada: 'Ficha com o trecho do relato que explica o alerta.', saida: 'A equipe confere, decide e devolve a tarefa.' },
];

const DUVIDAS = [
  ['A IA faz diagnóstico?', 'Não. A IA sugere e a equipe valida.'],
  ['E quando não há sinal?', 'O relato fica na fila do aparelho e é reenviado sem duplicar.'],
  ['Os dados pessoais vão para a IA?', 'Eles são removidos antes de qualquer IA.'],
];

export default function Landing({ onAbrir }: { onAbrir: () => void }) {
  const [n, setN] = useState(0);
  const d = DEMOS[n];
  return (
    <div className="pa">
      <header>
        <strong>PortaAporta</strong>
        <nav><a href="#visita">Como funciona</a><a href="#duvidas">Dúvidas</a></nav>
        <button className="btn" onClick={onAbrir}>Abrir sistema</button>
      </header>

      <img className="faixa" src="/images/visita-varanda.jpg" alt="Agente de saúde conversa com uma idosa na varanda" />

      <section className="hero">
        <div>
          <h1>A visita vira cuidado, sem papel.</h1>
          <p className="intro">Você fala o que viu. A UBS recebe a ficha e a prioridade explicada.</p>
          <button className="btn" onClick={onAbrir}>Gravar uma visita</button>
          <a className="link" href="#visita">Ver como funciona</a>
        </div>
        <div className="folha torta">
          <small>Exemplo com dados fictícios</small>
          <blockquote>{DEMOS[0].entrada}</blockquote>
          <p className="saida">{DEMOS[0].saida}</p>
        </div>
      </section>

      <div className="regra"><i /><i /><i /></div>

      <section id="visita" className="capitulo">
        <span className="marca">A visita</span>
        <div>
          <h2>Acompanhe o relato até a decisão.</h2>
          <div className="pager">
            {DEMOS.map((x, i) => (
              <button key={x.img} aria-pressed={i === n} onClick={() => setN(i)}>{i + 1}. {x.nome}</button>
            ))}
          </div>
          <div className="folha demo" key={d.img}>
            <img src={`/images/${d.img}.jpg`} alt={d.nome} />
            <div><blockquote>{d.entrada}</blockquote><p className="saida">{d.saida}</p></div>
          </div>
        </div>
      </section>

      <section id="duvidas" className="capitulo">
        <span className="marca lavanda">Dúvidas</span>
        <div>
          <h2>Entenda os limites.</h2>
          {DUVIDAS.map(([p, r]) => <details key={p}><summary>{p}</summary><p>{r}</p></details>)}
        </div>
      </section>

      <section className="fim">
        <h2>Mais tempo para ouvir as pessoas.</h2>
        <button className="btn" onClick={onAbrir}>Abrir sistema</button>
        <svg viewBox="0 0 564 64" aria-hidden="true">
          {Array.from({ length: 70 }, (_, i) => (
            <rect key={i} x={i * 8} y={28 + Math.round(Math.sin(i / 6) * 3) * 8} width="5" height="5" fill={i % 7 ? '#77dac1' : '#bbaaf9'} />
          ))}
        </svg>
      </section>

      <div className="regra"><i /><i /><i /></div>
      <footer>Imagens ilustrativas e dados fictícios. IA sugere, equipe valida. Em emergência, ligue 192.</footer>
    </div>
  );
}
