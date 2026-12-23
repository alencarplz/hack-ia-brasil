import { useEffect, useRef, useState } from 'react';

const LEI = ['Lei 11.350/2006', 'https://www.planalto.gov.br/ccivil_03/_ato2004-2006/2006/lei/l11350.htm'];
const SECOM = ['Secom/Presidência, 2026', 'https://www.gov.br/secom/pt-br/acompanhe-a-secom/noticias/2026/11/agentes-comunitarios-de-saude-ajudam-mulheres-no-rastreamento-e-prevencao-aos-canceres-de-mama-e-do-colo-do-utero'];

const PASSOS = [
  { img: 'caminhada', destaque: '277.453', titulo: 'agentes perto das famílias', texto: 'Total de ACS cofinanciados pelo Ministério da Saúde em 2025. São eles que ligam a casa das pessoas à Unidade Básica de Saúde: conhecem a rua, o nome de quem mora e o que mudou desde a última visita.', fonte: SECOM },
  { img: 'visita-sala', destaque: 'Mães e bebês', titulo: 'Acompanham do pré-natal à infância', texto: 'Visitam gestantes e mães no pós-parto, e conferem vacinas, peso e altura das crianças. O acompanhamento da mãe que amamenta segue pelos seis meses depois do parto. Cada conversa é uma chance de notar o que precisa voltar para a equipe.', fonte: LEI },
  { img: 'relato-varanda', destaque: 'Idosos', titulo: 'Cuidam de quem precisa de atenção', texto: 'Fazem visitas regulares e verificam a vacinação da pessoa idosa. Em casa, aparecem detalhes que nem sempre chegam à consulta: um remédio interrompido, uma queda no banheiro, uma confusão que começou hoje.', fonte: LEI },
  { img: 'familia-quintal', destaque: 'Famílias', titulo: 'Percebem situações de risco', texto: 'Identificam riscos para a família e acompanham condicionalidades de programas sociais com o CRAS. Saúde não depende só de remédio. Moradia, renda e apoio da família também entram no cuidado, e o agente está onde isso acontece.', fonte: LEI },
  { img: 'relato-portao', destaque: 'Registro', titulo: 'Transformam a visita em dado', texto: 'Coletam e registram dados para planejar as ações de saúde. O PortaAporta ajuda nessa etapa. O agente fala o que viu, o sistema organiza a ficha e destaca o trecho que explica o alerta. Sem sinal, o relato espera na fila do aparelho. A decisão continua com a equipe.', fonte: LEI },
];

export default function Jornada() {
  const [ativo, setAtivo] = useState(0);
  const lista = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const obs = new IntersectionObserver(
      (itens) => itens.forEach((e) => {
        if (e.isIntersecting) setAtivo(Number((e.target as HTMLElement).dataset.i));
      }),
      { rootMargin: '-50% 0px -50% 0px' },
    );
    lista.current?.querySelectorAll('article').forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, []);

  return (
    <div className="jornada" id="agentes">
      <div className="palco">
        {PASSOS.map((p, i) => (
          <img key={p.img} src={`/images/${p.img}.jpg`} alt={p.titulo} className={i === ativo ? 'on' : ''} />
        ))}
        <span>{ativo + 1} de {PASSOS.length}</span>
      </div>
      <div ref={lista}>
        {PASSOS.map((p, i) => (
          <article key={p.img} data-i={i} className={i === ativo ? 'on' : ''}>
            <strong>{p.destaque}</strong>
            <h2>{p.titulo}</h2>
            <p>{p.texto}</p>
            <a href={p.fonte[1]} target="_blank" rel="noreferrer">Fonte: {p.fonte[0]}</a>
          </article>
        ))}
      </div>
    </div>
  );
}
