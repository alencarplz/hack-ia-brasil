import type { Paciente, VisitaRegistro } from './types'

export const GRUPO_LABEL: Record<string, string> = {
  idoso_acamado: 'Idoso/acamado',
  cronico: 'Hipertensão/diabetes',
  gestante: 'Gestante',
  vulnerabilidade_social: 'Vulnerabilidade social',
  geral: 'Geral',
}

export interface PerguntaRoteiro { pergunta: string; inserir: string }

const COMUNS: PerguntaRoteiro[] = [
  { pergunta: 'Como está se sentindo desde a última visita?', inserir: 'Desde a última visita, relata que ' },
  { pergunta: 'Está tomando os remédios? Algum acabou?', inserir: 'Sobre os remédios: ' },
  { pergunta: 'Alguém da casa com febre, tosse ou diarreia?', inserir: 'Na casa, ' },
  { pergunta: 'Falta comida, água ou alguma ajuda em casa?', inserir: 'Sobre as condições da casa: ' },
]

const POR_GRUPO: Record<string, PerguntaRoteiro[]> = {
  gestante: [
    { pergunta: 'Quando foi a última consulta de pré-natal?', inserir: 'Última consulta de pré-natal: ' },
    { pergunta: 'O bebê está mexendo como antes?', inserir: 'Sobre o bebê mexer: ' },
    { pergunta: 'Teve sangramento, perda de líquido, inchaço ou dor de cabeça forte?', inserir: 'Sinais de alerta da gestação (resposta): ' },
    { pergunta: 'Vacinas da gestação em dia?', inserir: 'Vacinas da gestação: ' },
  ],
  idoso_acamado: [
    { pergunta: 'Teve alguma queda ou tontura?', inserir: 'Equilíbrio ao andar (resposta): ' },
    { pergunta: 'Está comendo e bebendo água bem?', inserir: 'Alimentação e água: ' },
    { pergunta: 'Tem ferida ou vermelhidão na pele (costas, calcanhar)?', inserir: 'Pele e feridas: ' },
    { pergunta: 'Quem cuida? O cuidador está dando conta?', inserir: 'Sobre o cuidador: ' },
  ],
  cronico: [
    { pergunta: 'Mediu a pressão ou a glicemia? Qual valor?', inserir: 'Pressão/glicemia medida: ' },
    { pergunta: 'Quando foi a última consulta na UBS?', inserir: 'Última consulta na UBS: ' },
    { pergunta: 'Sentiu dor no peito, falta de ar ou visão embaçada?', inserir: 'Sinais de alerta do coração (resposta): ' },
    { pergunta: 'Como está a alimentação (sal, açúcar)?', inserir: 'Alimentação: ' },
  ],
  vulnerabilidade_social: [
    { pergunta: 'Recebe algum benefício (Bolsa Família, BPC)?', inserir: 'Benefícios sociais: ' },
    { pergunta: 'Tem documentos e cartão do SUS?', inserir: 'Documentos e cartão do SUS: ' },
  ],
}

const CRIANCA: PerguntaRoteiro[] = [
  { pergunta: 'Caderneta de vacinação em dia?', inserir: 'Caderneta de vacinação: ' },
  { pergunta: 'Está mamando/comendo bem? Peso acompanhado?', inserir: 'Alimentação e peso da criança: ' },
]

/** Perguntas de lembrete para o ACS fazer na casa, conforme o grupo e a idade. */
export function roteiroVisita(p?: Pick<Paciente, 'grupo' | 'idade' | 'condicoes'> | null): PerguntaRoteiro[] {
  if (!p) return COMUNS
  const grupo = POR_GRUPO[p.grupo] ?? []
  const idoso = p.idade >= 60 && p.grupo !== 'idoso_acamado' ? POR_GRUPO.idoso_acamado.slice(0, 2) : []
  return [...grupo, ...(p.idade < 12 ? CRIANCA : []), ...idoso, ...COMUNS]
}

const sem = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const ORIENTACOES: { chave: RegExp; tema: string; texto: string }[] = [
  { chave: /febre|dengue|manchas|chikungunya|zika/, tema: 'Febre e dengue', texto: 'Beba bastante água e descanse. Não tome remédio por conta própria: a equipe da UBS orienta qual usar. Tire a água parada de vasos, pneus e garrafas, e mantenha a caixa d\'água tampada.' },
  { chave: /diarreia|vomit/, tema: 'Diarreia ou vômito', texto: 'Ofereça líquidos aos poucos, várias vezes ao dia. O soro de reidratação oral é retirado de graça na UBS. Lave as mãos e use água filtrada ou fervida.' },
  { chave: /insulina/, tema: 'Insulina', texto: 'Guarde a insulina na geladeira, longe do congelador, e nunca a deixe no sol.' },
  { chave: /remedio\w* (acab|falt)|acabou o remedio|sem (o )?remedio|falta de (remedio|medica)|esquec\w* (o |os |de tomar )?remedio/, tema: 'Remédios', texto: 'Não pare o remédio por conta própria. Leve a receita à UBS para renovar, e use uma caixinha ou um papel com os horários para não esquecer.' },
  { chave: /pressao|hipertens/, tema: 'Pressão', texto: 'Tome o remédio da pressão sempre no mesmo horário e use menos sal na comida.' },
  { chave: /glicemia|diabet|acucar no sangue/, tema: 'Diabetes', texto: 'Evite doces e refrigerantes e cuide bem dos pés: olhe todo dia se há feridas.' },
  { chave: /queda|caiu|tontura/, tema: 'Quedas', texto: 'Tire tapetes e objetos do caminho, deixe uma luz acesa à noite e levante-se devagar da cama.' },
  { chave: /gestant|gravid|pre-natal|bebe|nenem/, tema: 'Gestação', texto: 'Não falte às consultas de pré-natal. Procure a maternidade ou a UBS se tiver sangramento, perda de líquido ou se o bebê mexer menos.' },
  { chave: /tosse/, tema: 'Tosse', texto: 'Cubra a boca ao tossir e deixe a casa ventilada. Tosse por mais de 3 semanas precisa de avaliação na UBS.' },
  { chave: /acamad|ferida|curativo|escara/, tema: 'Pessoa acamada', texto: 'Mude a posição da pessoa a cada 2 horas, mantenha a pele seca e limpa e ofereça água com frequência.' },
  { chave: /triste|sozinh|ansios|desanim|chor/, tema: 'Apoio emocional', texto: 'Converse com a equipe da UBS sobre como está se sentindo. O CVV atende de graça, 24 horas, pelo telefone 188.' },
  { chave: /fome|comida|alimento|cesta basica|sem dinheiro/, tema: 'Apoio social', texto: 'A equipe pode orientar sobre o CRAS e os programas de apoio alimentar do município.' },
]

export const ORIENTACAO_EMERGENCIA = 'Se houver falta de ar forte, dor no peito, desmaio, convulsão ou sangramento intenso, ligue 192 (SAMU).'

/** Orientações gerais em linguagem simples para a família, a partir do relato. Não são prescrição. */
export function orientacoesFamilia(v: VisitaRegistro): { tema: string; texto: string }[] {
  const texto = sem([v.relato_original, ...v.ficha.sintomas, v.ficha.adesao_medicacao, v.ficha.necessidade_relatada, ...v.alertas.map((a) => a.motivo)].join(' '))
  return ORIENTACOES.filter((o) => o.chave.test(texto)).map(({ tema, texto }) => ({ tema, texto }))
}
