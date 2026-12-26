import Objetivo from './Objetivo';
import { useState } from 'react';
import Jornada from './Jornada';

const DEMOS = [
  { nome: 'Áudio na visita', img: 'relato-audio', entrada: '“Parou o remédio há 4 dias e amanheceu trocando nomes.”', saida: 'Alarme: conferir cartela e pressão em 24h.' },
  { nome: 'Conversa em casa', img: 'visita-varanda', entrada: '“Nem caiu de novo ontem, mas escorregou no banheiro.”', saida: 'Atenção: apoio familiar e avaliar CRAS.' },
  { nome: 'Validação na UBS', img: 'revisao-ubs', entrada: 'Ficha com o trecho do relato que explica o alerta.', saida: 'A equipe confere, decide e devolve a tarefa.' },
];

const DUVIDAS = [
  ['O PortaAporta substitui o agente?', 'Não. Ele ajuda a registrar e organizar. A escuta e a visita continuam sendo do agente.'],
  ['Quem decide o que fazer com um alerta?', 'A equipe de saúde. O sistema mostra o motivo e espera a validação.'],
  ['A IA faz diagnóstico?', 'Não. A IA sugere e a equipe valida.'],
  ['E quando não há sinal?', 'O relato fica na fila do aparelho e é reenviado sem duplicar.'],
  ['Os dados pessoais vão para a IA?', 'Eles são removidos antes de qualquer IA.'],
];

const RECURSOS = [
  ['Gravar a visita', 'Um relato falado vira uma ficha organizada, sem digitar tudo na rua.'],
  ['Fila sem sinal', 'O que foi registrado offline é enviado depois, sem duplicar.'],
  ['Painel da UBS', 'As visitas chegam separadas por prioridade, com o motivo à vista.'],
  ['Ficha do caso', 'A equipe confere o relato, valida os alertas e define o próximo passo.'],
  ['Território e mapa', 'Os sinais aparecem por região, para planejar onde agir primeiro.'],
  ['WhatsApp', 'Um canal a mais para o agente enviar o relato à equipe.'],
];

const PUBLICOS = [
  ['Agente de saúde', 'Fala em vez de anotar tudo e volta à próxima casa com as tarefas claras.'],
  ['Equipe da UBS', 'Começa pelo que é mais urgente e entende por que aquilo foi destacado.'],
  ['Gestão', 'Acompanha o território e percebe onde os sinais se concentram.'],
];

export default function Landing({ onAbrir }: { onAbrir: (rota: string) => void }) {
  const [n, setN] = useState(0);
  const d = DEMOS[n];
  return (
    <div className="pa">
      <header>
        <strong>PortaAporta</strong>
        <nav><a href="#agentes">Os agentes</a><a href="#visita">Como funciona</a><a href="#duvidas">Dúvidas</a></nav>
        <button className="btn" onClick={() => onAbrir('/')}>Abrir sistema</button>
      </header>

      <section className="hero">
        <div>
          <h1>O cuidado começa na porta.</h1>
          <p className="intro">E não pode se perder no papel. Você fala o que viu, a UBS recebe a ficha e a prioridade explicada.</p>
          <button className="btn" onClick={() => onAbrir('/registrar')}>Gravar uma visita</button>
          <a className="link" href="#agentes">Conhecer os agentes</a>
        </div>
        <figure className="capa">
          {['acs-bebe', 'acs-rua', 'acs-gestante', 'acs-idoso'].map((f) => (
            <img key={f} src={`/images/${f}.jpg`} alt="Agentes de saúde em visita domiciliar" />
          ))}
          <figcaption className="folha">
            <small>Exemplo com dados fictícios</small>
            <p>{DEMOS[0].entrada}</p>
            <p className="saida">{DEMOS[0].saida}</p>
          </figcaption>
        </figure>
      </section>

      <div className="regra"><i /><i /><i /></div>

      <Objetivo />

      <Jornada />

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

      <section className="capitulo">
        <span className="marca">O sistema</span>
        <div>
          <h2>Tudo o que a visita precisa.</h2>
          <div className="grade">
            {RECURSOS.map(([t, d]) => <div key={t}><h3>{t}</h3><p>{d}</p></div>)}
          </div>
        </div>
      </section>

      <section className="capitulo">
        <span className="marca">Para quem</span>
        <div>
          <h2>Cada um vê o que precisa fazer.</h2>
          <div className="grade">
            {PUBLICOS.map(([t, d]) => <div key={t}><h3>{t}</h3><p>{d}</p></div>)}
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
        <button className="btn" onClick={() => onAbrir('/')}>Abrir sistema</button>
        <svg viewBox="0 0 564 64" aria-hidden="true">
          {Array.from({ length: 70 }, (_, i) => (
            <rect key={i} x={i * 8} y={28 + Math.round(Math.sin(i / 6) * 3) * 8} width="5" height="5" fill={i % 7 ? '#a0d7d1' : '#0081c0'} />
          ))}
        </svg>
      </section>

      <div className="regra"><i /><i /><i /></div>
      <footer>Imagens ilustrativas e dados fictícios. IA sugere, equipe valida. Em emergência, ligue 192.</footer>
    </div>
  );
}
