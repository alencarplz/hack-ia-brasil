export default function Objetivo() {
  return (
    <section className="objetivo" id="objetivo">
      <div>
        <h2>A visita acontece. A informação nem sempre chega.</h2>
        <h3>O problema</h3>
        <p>O agente de saúde ouve muita coisa na porta de casa: um remédio que parou, uma queda, uma gestante que precisa de atenção. Quando isso fica no papel ou na memória, a equipe pode demorar a saber ou perder detalhes.</p>
        <h3>Nosso objetivo</h3>
        <p>Levar o que foi visto na visita até a UBS de forma clara. O agente fala, o PortaAporta organiza a ficha e explica a prioridade, e a equipe decide o que fazer.</p>
        <p><strong>IA sugere, equipe valida. Não é diagnóstico.</strong></p>
      </div>
      <figure className="conversa">
        <img src="/images/revisao-ubs.jpg" alt="Profissional de saúde e agente conversam diante do computador na UBS" loading="lazy" />
        <span className="balao b1">Chegou pelo PortaAporta 📲</span>
        <span className="balao b2">Registrei na visita!</span>
        <span className="balao b3">Vamos priorizar ✅</span>
      </figure>
    </section>
  );
}
