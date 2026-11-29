import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { api } from './api'
import type { Alerta, DecisaoSugerida, Estado, IndicadorMunicipal, Municipio, MunicipioEscolhido, Paciente, Prioridade, Status, StatusTarefa, VisitaRegistro } from './types'
import { CAMPO_LABEL, PRIORIDADE_LABEL, STATUS_LABEL, TAREFA_LABEL } from './types'

export function BadgePrioridade({ p }: { p: Prioridade }) {
  return <span className={`badge p-${p}`}>{PRIORIDADE_LABEL[p]}</span>
}

export function BadgeStatus({ s }: { s: Status }) {
  return <span className={`badge s-${s}`}>{STATUS_LABEL[s]}</span>
}

export function BadgeTarefa({ s }: { s: StatusTarefa }) {
  return <span className={`badge t-${s}`}>{TAREFA_LABEL[s]}</span>
}

export function iniciais(nome: string): string {
  const partes = nome.replace(/\(.*?\)/g, '').split(/\s+/).filter((p) => p && !/^(dona|seu|sr\.?|sra\.?|de|da|do|dos|das)$/i.test(p))
  return (partes.slice(0, 2).map((p) => p[0]).join('') || nome[0] || '?').toUpperCase()
}

export function Avatar({ nome, p, grande }: { nome: string; p?: Prioridade; grande?: boolean }) {
  return <span className={`avatar ${p ? `p-${p}` : ''} ${grande ? 'grande' : ''}`} aria-hidden>{iniciais(nome)}</span>
}

// O backend grava a hora local da equipe (America/Recife, UTC-3) sem fuso.
const FUSO_EQUIPE = '-03:00'

export function tempoDesde(iso: string): string {
  const comFuso = /(Z|[+-]\d\d:?\d\d)$/.test(iso) ? iso : `${iso}${FUSO_EQUIPE}`
  const min = Math.max(0, Math.round((Date.now() - new Date(comFuso).getTime()) / 60000))
  if (min < 60) return `Há ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `Há ${h}h`
  const d = Math.round(h / 24)
  return `Há ${d} ${d === 1 ? 'dia' : 'dias'}`
}

export function IconeCasa({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />
      <path d="M12 10v6M9 13h6" />
    </svg>
  )
}

export function IconeMic({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  )
}

const num = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })

export function IndicadorCard({ i, municipio, capital, extra }: { i: IndicadorMunicipal; municipio: string; capital?: string; extra?: ReactNode }) {
  const linhas = [
    { rotulo: municipio, valor: i.valor, destaque: true },
    ...(i.capital != null && capital !== municipio ? [{ rotulo: capital ?? 'Capital', valor: i.capital, destaque: false }] : []),
    ...(i.estado != null ? [{ rotulo: 'Estado', valor: i.estado, destaque: false }] : []),
    ...(i.brasil != null ? [{ rotulo: 'Brasil', valor: i.brasil, destaque: false }] : []),
  ]
  const max = Math.max(...linhas.map((l) => l.valor)) || 1
  return (
    <div className="indicador">
      <span className="indicador-tema">{i.tema}</span>
      <strong className="indicador-valor">{num(i.valor)} <small>{i.unidade}</small></strong>
      <span className="indicador-titulo">{i.titulo}</span>
      {linhas.length > 1 && (
        <ul className="barras" aria-label="Comparação">
          {linhas.map((l) => (
            <li key={l.rotulo} className={l.destaque ? 'destaque' : ''}>
              <span>{l.rotulo}</span>
              <span className="barra"><span style={{ transform: `scaleX(${l.valor / max})` }} /></span>
              <b>{num(l.valor)}</b>
            </li>
          ))}
        </ul>
      )}
      {extra}
      <span className="indicador-fonte">{i.fonte}, {i.ano}</span>
    </div>
  )
}

const NAO_INFORMADO = 'não informado'
const limpo = (v: string) => (v === NAO_INFORMADO ? '' : v)

export function EditarVisita({ visita, onSalvo, onCancelar }: { visita: VisitaRegistro; onSalvo: (v: VisitaRegistro) => void; onCancelar: () => void }) {
  const f = visita.ficha
  const [form, setForm] = useState({
    relato: visita.relato_original,
    mobilidade: limpo(f.mobilidade),
    sintomas: f.sintomas.join(', '),
    adesao_medicacao: limpo(f.adesao_medicacao),
    necessidade_relatada: limpo(f.necessidade_relatada),
    proximo_acompanhamento: limpo(f.proximo_acompanhamento),
    resumo: f.resumo,
    informacoes_adicionais: (f.informacoes_adicionais ?? []).join('\n'),
  })
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const sintomasOriginais = f.sintomas.join(', ')
  const campo = (k: keyof typeof form, label: string) => (
    <label key={k}>
      {label}
      <input value={form[k]} maxLength={1000} onChange={(e) => setForm({ ...form, [k]: e.target.value })} placeholder={NAO_INFORMADO} />
    </label>
  )
  const salvar = async () => {
    if (!form.relato.trim()) { setErro('O relato não pode ficar vazio.'); return }
    setSalvando(true)
    setErro('')
    try {
      onSalvo(await api.editarVisita(visita.id, {
        ...form,
        sintomas: form.sintomas === sintomasOriginais ? f.sintomas : form.sintomas.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean),
        informacoes_adicionais: form.informacoes_adicionais.split('\n').map((s) => s.trim()).filter(Boolean),
      }))
    } catch (e) {
      setErro((e as Error).message)
      setSalvando(false)
    }
  }
  return (
    <div className="editar-visita">
      <label>
        O que foi relatado
        <textarea rows={5} maxLength={5000} value={form.relato} onChange={(e) => setForm({ ...form, relato: e.target.value })} />
      </label>
      <div className="editar-campos">
        {campo('sintomas', `${CAMPO_LABEL.sintomas} (separe por vírgula)`)}
        {campo('adesao_medicacao', CAMPO_LABEL.adesao_medicacao)}
        {campo('mobilidade', CAMPO_LABEL.mobilidade)}
        {campo('necessidade_relatada', CAMPO_LABEL.necessidade_relatada)}
        {campo('proximo_acompanhamento', CAMPO_LABEL.proximo_acompanhamento)}
      </div>
      <label>
        Outras informações (uma por linha)
        <textarea rows={3} maxLength={5000} value={form.informacoes_adicionais} onChange={(e) => setForm({ ...form, informacoes_adicionais: e.target.value })} />
      </label>
      <label>
        Resumo
        <textarea rows={3} maxLength={1000} value={form.resumo} onChange={(e) => setForm({ ...form, resumo: e.target.value })} />
      </label>
      <p className="sub">Ao salvar, os alertas e a prioridade são recalculados. Depois que a UBS valida, a visita não pode mais ser editada.</p>
      {erro && <p className="erro">{erro}</p>}
      <div className="editar-acoes">
        <button className="btn-primario" onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar alterações'}</button>
        <button onClick={onCancelar} disabled={salvando}>Cancelar</button>
      </div>
    </div>
  )
}

const PRIORIDADE_TEXTO: Record<string, string> = {
  revisao_prioritaria: 'Revisão prioritária',
  atencao: 'Atenção',
  acompanhamento: 'Acompanhamento de rotina',
}

function origemRelato(v: VisitaRegistro) {
  if (!v.audio) return 'Relato digitado pelo ACS'
  const tipo = v.audio.origem === 'arquivo' ? 'Arquivo de áudio enviado pelo ACS' : 'Gravação de áudio feita na visita'
  const dur = v.audio.duracao_s ? `, ${Math.round(v.audio.duracao_s)} s` : ''
  return `${tipo}${dur}${v.origem_relato === 'audio_e_texto' ? ', com complemento digitado' : ''}`
}

const CHAVE_SECOES = 'copiloto:secoes-ocultas'

function secoesOcultasSalvas(): Set<string> {
  try {
    const lista = JSON.parse(localStorage.getItem(CHAVE_SECOES) ?? '[]')
    return new Set(Array.isArray(lista) ? lista.filter((x) => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}

export function RegistroFormal({ visita, paciente }: { visita: VisitaRegistro; paciente?: Paciente }) {
  const [ocultas, setOcultas] = useState(secoesOcultasSalvas)
  const alternar = (t: string) => setOcultas((o) => {
    const n = new Set(o)
    if (n.has(t)) n.delete(t)
    else n.add(t)
    localStorage.setItem(CHAVE_SECOES, JSON.stringify([...n]))
    return n
  })
  const [detalhes, setDetalhes] = useState(false)
  const [abertas, setAbertas] = useState<Set<string>>(new Set())
  const abrir = (t: string) => setAbertas((o) => {
    const n = new Set(o)
    if (n.has(t)) n.delete(t)
    else n.add(t)
    return n
  })
  const f = visita.ficha
  const valor = (v: string) => (v === NAO_INFORMADO ? <em className="ausente">Não informado no relato</em> : v)
  const cabecalho: [string, string][] = [
    ['Data da visita', new Date(visita.data).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })],
    ['Paciente', paciente?.nome_ficticio ?? visita.paciente_id],
    ['Idade', paciente ? `${paciente.idade} anos` : '—'],
    ['Condições conhecidas', paciente?.condicoes.join(', ') || 'Nenhuma registrada'],
    ['Microárea', paciente?.microarea ?? '—'],
    ['Origem do relato', origemRelato(visita)],
    ...(visita.audio?.transcrito_por ? [['Transcrição', visita.audio.transcrito_por] as [string, string]] : []),
    ['Ficha preenchida por', visita.ficha_por ?? 'ACS'],
  ]
  const outras = f.informacoes_adicionais ?? []
  const previaAlertas = visita.alertas.length === 1 ? '1 sinal de atenção' : `${visita.alertas.length} sinais de atenção`
  const secoes: [string, ReactNode, string][] = [
    ['1. Queixas e sintomas referidos', f.sintomas.length ? <ul>{f.sintomas.map((s) => <li key={s}>{s}</li>)}</ul> : valor(NAO_INFORMADO), f.sintomas.join('; ') || NAO_INFORMADO],
    ['2. Uso de medicação', valor(f.adesao_medicacao), f.adesao_medicacao || NAO_INFORMADO],
    ['3. Mobilidade', valor(f.mobilidade), f.mobilidade || NAO_INFORMADO],
    ['4. Necessidades relatadas', valor(f.necessidade_relatada), f.necessidade_relatada || NAO_INFORMADO],
    ['5. Próximo acompanhamento', valor(f.proximo_acompanhamento), f.proximo_acompanhamento || NAO_INFORMADO],
    ['6. Outras informações colhidas', outras.length ? <ul>{outras.map((s) => <li key={s}>{s}</li>)}</ul> : valor(NAO_INFORMADO), outras.join('; ') || NAO_INFORMADO],
    ['7. Sinais de atenção identificados', visita.alertas.length ? (
      <ul className="colhido-alertas">
        {visita.alertas.map((a, i) => <li key={i}><BadgePrioridade p={a.categoria} /> {a.motivo}{a.trecho ? <> — <q>{a.trecho}</q></> : null}</li>)}
      </ul>
    ) : 'Nenhum sinal de atenção identificado pelas regras.', visita.alertas.length ? previaAlertas : 'Nenhum sinal'],
    ['8. Prioridade sugerida', PRIORIDADE_TEXTO[visita.prioridade] ?? visita.prioridade, PRIORIDADE_TEXTO[visita.prioridade] ?? visita.prioridade],
    ['9. Síntese', f.resumo, f.resumo],
    ['10. Relato integral', <p className="relato-integral">{visita.relato_original}</p>, visita.relato_original],
  ]
  const visiveis = secoes.filter(([t]) => !ocultas.has(t))
  return (
    <article className="registro-formal">
      <header>
        <h2>Registro de visita domiciliar</h2>
        <button className="nao-imprimir" onClick={() => window.print()}>Imprimir</button>
      </header>
      <dl className="registro-cabecalho">
        {cabecalho.map(([l, v], i) => <div key={l} className={i >= 4 && !detalhes ? 'extra' : undefined}><dt>{l}</dt><dd>{v}</dd></div>)}
      </dl>
      {cabecalho.length > 4 && (
        <button type="button" className="ver-detalhes nao-imprimir" aria-expanded={detalhes} onClick={() => setDetalhes((d) => !d)}>
          {detalhes ? 'Ver menos' : `Ver detalhes (+${cabecalho.length - 4})`}
        </button>
      )}
      <fieldset className="caixas nao-imprimir">
        <legend>Seções para ler</legend>
        {secoes.map(([t]) => (
          <label key={t} className="caixa">
            <input type="checkbox" checked={!ocultas.has(t)} onChange={() => alternar(t)} />
            {t.replace(/^\d+\. /, '')}
          </label>
        ))}
      </fieldset>
      <div className="secoes-acoes nao-imprimir">
        <button type="button" onClick={() => setAbertas(new Set(visiveis.map(([t]) => t)))}>Abrir tudo</button>
        <button type="button" onClick={() => setAbertas(new Set())}>Fechar tudo</button>
      </div>
      {visiveis.map(([t, c, previa]) => {
        const aberta = abertas.has(t)
        return (
          <section key={t} className={`secao-registro${aberta ? ' aberta' : ''}`}>
            <button type="button" className="secao-cab" aria-expanded={aberta} onClick={() => abrir(t)}>
              <h3>{t}</h3>
              {!aberta && <span className="previa">{previa}</span>}
              <span className="ler-mais">{aberta ? 'Ler menos' : 'Ler mais'}</span>
            </button>
            <div className="secao-corpo" hidden={!aberta}>{c}</div>
          </section>
        )
      })}
      <footer>
        Situação: {visita.status === 'pendente' ? 'aguardando validação da UBS' : visita.status}
        {visita.editada_em && ` · editado por ${visita.editada_por ?? 'ACS'} em ${new Date(visita.editada_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`}.
        {' '}Registro gerado a partir do relato do ACS. A IA sugere, a equipe valida. Não é diagnóstico.
      </footer>
    </article>
  )
}

export function DecisoesSugeridas({ decisoes, onPedir, onConduta, usadas = [] }: {
  decisoes: DecisaoSugerida[]
  onPedir?: (d: DecisaoSugerida) => void
  onConduta?: (d: DecisaoSugerida) => void
  usadas?: string[]
}) {
  if (!decisoes.length) return null
  return (
    <section className="decisoes" aria-labelledby="titulo-decisoes">
      <div className="decisoes-topo">
        <h2 id="titulo-decisoes">Próximos passos sugeridos para a UBS</h2>
        <span className="decisoes-conta">{decisoes.length} {decisoes.length === 1 ? 'sugestão' : 'sugestões'}</span>
      </div>
      <ListaResumida className="decisoes-lista" max={3} mais="Ver todas" como="ol" itens={decisoes} item={(d) => (
        <li key={d.acao} className={`decisao prazo-${d.prazo === 'Hoje' ? 'hoje' : d.prazo === 'Até 7 dias' ? 'semana' : 'rotina'}`}>
          <div className="decisao-cab">
            <span className="decisao-prazo">{d.prazo}</span>
            <span className="decisao-resp">{d.responsavel}</span>
          </div>
          <strong>{d.acao}</strong>
          <LerMais linhas={2}><p className="decisao-motivo">Por quê: {d.motivo}</p></LerMais>
          {(onPedir || onConduta) && (
            <div className="decisao-acoes">
              {onConduta && <button type="button" onClick={() => onConduta(d)} disabled={usadas.includes(`c:${d.acao}`)}>{usadas.includes(`c:${d.acao}`) ? 'Na conduta' : 'Usar na conduta'}</button>}
              {onPedir && d.tarefa_acs && <button type="button" onClick={() => onPedir(d)} disabled={usadas.includes(`t:${d.acao}`)}>{usadas.includes(`t:${d.acao}`) ? 'Pedido ao ACS incluído' : 'Pedir ao ACS'}</button>}
            </div>
          )}
        </li>
      )} />
      <p className="decisoes-aviso">Sugestões por regras fixas para a equipe decidir. Não é diagnóstico nem encaminhamento automático.</p>
    </section>
  )
}

export function SeletorMunicipio({ valor, onChange }: { valor: MunicipioEscolhido; onChange: (m: MunicipioEscolhido) => void }) {
  const [estados, setEstados] = useState<Estado[]>([])
  const [uf, setUf] = useState(valor.uf)
  const [lista, setLista] = useState<Municipio[]>([])
  const [erro, setErro] = useState('')

  useEffect(() => { api.estados().then(setEstados).catch(() => setErro('Não foi possível carregar os estados.')) }, [])
  useEffect(() => {
    setLista([])
    setErro('')
    api.municipios(uf).then(setLista).catch((e) => setErro((e as Error).message))
  }, [uf])

  return (
    <div className="seletor-municipio">
      <label>
        Estado
        <select value={uf} onChange={(e) => setUf(e.target.value)}>
          {estados.map((e) => <option key={e.sigla} value={e.sigla}>{e.nome}</option>)}
        </select>
      </label>
      <label>
        Município
        <select
          value={uf === valor.uf ? valor.ibge : ''}
          disabled={!lista.length}
          onChange={(e) => e.target.value && onChange({ uf, ibge: e.target.value })}
        >
          {uf !== valor.uf && <option value="">{lista.length ? 'Escolha o município' : 'Carregando…'}</option>}
          {lista.map((m) => <option key={m.ibge} value={m.ibge}>{m.nome}</option>)}
        </select>
      </label>
      {erro && <p className="erro">{erro}</p>}
    </div>
  )
}

export function LerMais({ children, linhas = 4 }: { children: ReactNode; linhas?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [aberto, setAberto] = useState(false)
  const [corta, setCorta] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (el && !aberto) setCorta(el.scrollHeight > el.clientHeight + 1)
  }, [children, aberto])
  return (
    <div className="ler-mais-bloco">
      <div ref={ref} className={aberto ? undefined : corta ? 'recolhido cortado' : 'recolhido'} style={{ '--linhas': linhas } as CSSProperties}>{children}</div>
      {(corta || aberto) && (
        <button type="button" className="ler-mais" aria-expanded={aberto} onClick={() => setAberto((a) => !a)}>
          {aberto ? 'Ler menos' : 'Ler mais'}
        </button>
      )}
    </div>
  )
}

export function ListaResumida<T>({ itens, max = 2, className, item, mais = 'Ver detalhes', como: Tag = 'ul' }: {
  itens: T[]; max?: number; className?: string; item: (x: T, i: number) => ReactNode; mais?: string; como?: 'ul' | 'ol' | 'div'
}) {
  const [aberto, setAberto] = useState(false)
  const sobra = itens.length - max
  const visiveis = aberto || sobra <= 0 ? itens : itens.slice(0, max)
  return (
    <>
      <Tag className={className}>{visiveis.map(item)}</Tag>
      {sobra > 0 && (
        <button type="button" className="ver-detalhes nao-imprimir" aria-expanded={aberto} onClick={() => setAberto((a) => !a)}>
          {aberto ? 'Ver menos' : `${mais} (+${sobra})`}
        </button>
      )}
    </>
  )
}

const reduzMovimento = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function Contador({ valor }: { valor: number }) {
  const [mostrado, setMostrado] = useState(reduzMovimento() ? valor : 0)
  const atual = useRef(mostrado)
  useEffect(() => {
    if (reduzMovimento()) { atual.current = valor; setMostrado(valor); return }
    const inicio = atual.current
    const t0 = performance.now()
    let id = 0
    const passo = (t: number) => {
      const k = Math.min(1, (t - t0) / 700)
      atual.current = Math.round(inicio + (valor - inicio) * (1 - Math.pow(1 - k, 3)))
      setMostrado(atual.current)
      if (k < 1) id = requestAnimationFrame(passo)
    }
    id = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(id)
  }, [valor])
  return <span className="contador-num">{mostrado}</span>
}

export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden className="logo-svg">
      <defs>
        <linearGradient id="logo-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3b6cff" />
          <stop offset="1" stopColor="#16b380" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill="url(#logo-grad)" />
      <path d="M9 19.5 20 10l11 9.5V30a1.5 1.5 0 0 1-1.5 1.5h-19A1.5 1.5 0 0 1 9 30z" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M17 31.5V22.5h6v9" fill="#fff" fillOpacity=".25" stroke="#fff" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M23 22.5 27 24v9" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinejoin="round" />
      <circle cx="21.6" cy="27.2" r="1" fill="#fff" />
    </svg>
  )
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

type Explicacao = { chave: RegExp; porque: string; verificar: string }
const EXPLICACOES: Explicacao[] = [
  { chave: /sangr|sangue/, porque: 'Sangramento, sobretudo na gestação ou com tosse, pede avaliação da equipe no mesmo dia.', verificar: 'Onde, quanto, desde quando e se a pessoa está tonta ou fraca.' },
  { chave: /grave|urgen|emergencia/, porque: 'O próprio ACS percebeu a situação como grave, e isso merece olhar rápido da equipe.', verificar: 'O que levou o ACS a achar grave e se a pessoa precisa de atendimento hoje.' },
  { chave: /gestante com sinal/, porque: 'Na gestação, dor de cabeça forte, inchaço, sangramento, perda de líquido ou o bebê mexer menos podem indicar complicação e pedem avaliação rápida da equipe.', verificar: 'Pressão, idade gestacional, data do último pré-natal, sangramento ou perda de líquido.' },
  { chave: /febre|graus/, porque: 'Febre indica que o corpo está reagindo a algo. Com manchas na pele, dor atrás dos olhos ou nas juntas, a equipe costuma considerar dengue, zika ou chikungunya.', verificar: 'Temperatura, há quantos dias, se bebe líquidos, outros casos na casa ou na rua.' },
  { chave: /dor de cabeca/, porque: 'Em gestantes ou pessoas com pressão alta, dor de cabeça forte merece avaliação rápida da equipe.', verificar: 'Pressão arterial, visão turva, inchaço, há quanto tempo dói.' },
  { chave: /inchac|incha/, porque: 'Inchaço nas pernas pode acompanhar pressão alta, problemas de circulação ou, na gestação, um sinal que a equipe precisa olhar.', verificar: 'Pressão arterial, se piora ao fim do dia, falta de ar.' },
  { chave: /tosse/, porque: 'Tosse que dura mais de 3 semanas está na lista de sinais que a equipe investiga, inclusive para tuberculose.', verificar: 'Há quanto tempo, catarro ou sangue, febre à tarde, suor à noite, perda de peso.' },
  { chave: /dor no peito|aperto no peito|peito/, porque: 'Dor ou aperto no peito pode ser problema do coração e pede avaliação no mesmo dia; se for forte ou com falta de ar, é caso de SAMU (192).', verificar: 'Quando começou, se espalha para braço ou mandíbula, suor frio, falta de ar.' },
  { chave: /convuls|epilep/, porque: 'Convulsão pede avaliação rápida, principalmente se for a primeira, se durou muito ou se a pessoa não voltou ao normal.', verificar: 'Duração, se já tem diagnóstico de epilepsia, febre, uso dos remédios, se bateu a cabeça.' },
  { chave: /avc|boca torta|fala enrolada|um lado/, porque: 'Boca torta, fala enrolada ou fraqueza de um lado do corpo podem ser sinais de AVC, em que cada minuto conta: ligar 192 (SAMU).', verificar: 'Hora em que começou, pressão, se já melhorou ou continua.' },
  { chave: /desacordad|sem responder|inconscien/, porque: 'Pessoa desacordada ou sem responder é emergência: ligar 192 (SAMU).', verificar: 'Se respira, glicemia (se diabético), queda ou batida na cabeça.' },
  { chave: /falta de ar|respir/, porque: 'Falta de ar pode indicar problema no coração ou no pulmão e costuma pedir avaliação no mesmo dia.', verificar: 'Se acontece em repouso, se piora deitado, lábios arroxeados.' },
  { chave: /dor no peito|peito/, porque: 'Dor no peito ao esforço é um sinal que a equipe trata como prioridade.', verificar: 'Quando começou, se irradia para o braço ou a mandíbula, suor frio.' },
  { chave: /queda|caiu|tombo/, porque: 'Em idosos, uma queda pode causar fraturas e costuma se repetir. Medo de cair também reduz a mobilidade.', verificar: 'Dor ao andar, local da queda, tapetes e iluminação, remédios que dão tontura.' },
  { chave: /tontura|desmai/, porque: 'Tontura ou desmaio aumentam o risco de queda e podem ter relação com pressão ou glicemia.', verificar: 'Pressão arterial, glicemia, se toma remédio para pressão.' },
  { chave: /ferida|curativo/, porque: 'Ferida que não cicatriza, sobretudo em diabéticos ou acamados, pode infeccionar.', verificar: 'Tamanho, secreção, cheiro, vermelhidão, material de curativo em casa.' },
  { chave: /manchas/, porque: 'Manchas vermelhas pelo corpo, com febre, podem ser sinal de arbovirose ou de doença exantemática.', verificar: 'Se coçam, onde começaram, vacinação em dia, febre.' },
  { chave: /confus|desorient/, porque: 'Confusão nova em idoso pode ter várias causas, como infecção, desidratação ou remédios.', verificar: 'Desde quando, se está comendo e bebendo, se mudou algum remédio.' },
  { chave: /visao|sede/, porque: 'Visão embaçada e muita sede podem acompanhar glicemia alta.', verificar: 'Glicemia, uso da insulina ou dos comprimidos, quantas vezes urina.' },
  { chave: /\bbebe\b|\bnenem\b|fet(?:o|al)|mexe\w* menos/, porque: 'Na gestação, o bebê mexer menos é um sinal que a equipe precisa avaliar no mesmo dia.', verificar: 'Desde quando, idade gestacional, sangramento ou perda de líquido.' },
  { chave: /trist|chor|ansied|desanim/, porque: 'Tristeza que dura semanas atrapalha o autocuidado e pode precisar de apoio da equipe de saúde mental.', verificar: 'Há quanto tempo, sono, apetite, se tem com quem contar.' },
  { chave: /dor atras dos olhos/, porque: 'Dor atrás dos olhos, sobretudo com febre e manchas, é um dos sinais que a equipe associa a dengue.', verificar: 'Febre, manchas, sangramento de gengiva ou nariz, se bebe líquidos.' },
  { chave: /novo sintoma.*adesao/, porque: 'Um sintoma novo junto com mudança no uso do remédio pode indicar que o tratamento deixou de controlar a doença.', verificar: 'Desde quando mudou o uso do remédio, por quê (falta, efeito colateral, esquecimento) e como está o sintoma.' },
  { chave: /novo sintoma/, porque: 'Sintoma que não aparecia na visita anterior pode ser o começo de uma piora.', verificar: 'Desde quando, se está piorando e se a pessoa já procurou a UBS.' },
  { chave: /mudanca .*adesao|adesao/, porque: 'Mudança no uso do remédio desde a última visita pode descompensar doenças crônicas, como pressão e diabetes.', verificar: 'Quais remédios, desde quando, se faltou no posto ou se a pessoa decidiu parar.' },
  { chave: /alimentar|fome|comida/, porque: 'Comer pouco piora doenças crônicas, a cicatrização e o crescimento de crianças.', verificar: 'Quantas refeições por dia, quem mora na casa, se recebe Bolsa Família ou cesta. A equipe pode avaliar acionar o CRAS.' },
  { chave: /cuidador/, porque: 'Cuidador sobrecarregado adoece e o cuidado da pessoa acamada piora.', verificar: 'Quem ajuda, horas de sono do cuidador, se precisa de apoio da rede.' },
  { chave: /transporte/, porque: 'Sem transporte, a pessoa falta a consultas e exames.', verificar: 'Consultas ou exames marcados, se a visita pode ser em casa, apoio da assistência social.' },
  { chave: /moradia|sem agua|sem luz|alag|despej/, porque: 'Condições da casa (sem água, sem luz, alagada) afetam higiene, remédios que precisam de geladeira e doenças.', verificar: 'O que falta na casa, há quanto tempo, se há crianças, idosos ou acamados.' },
  { chave: /medica|remedio|insulina/, porque: 'Falta ou esquecimento do remédio pode descompensar pressão, diabetes e outras doenças crônicas.', verificar: 'Quais remédios, desde quando, se faltou no posto, se há receita válida.' },
  { chave: /sozinh/, porque: 'Pessoa que mora sozinha, sobretudo idosa, demora mais a receber ajuda em quedas ou pioras.', verificar: 'Quem visita, telefone de contato, se consegue fazer compras e tomar os remédios.' },
  { chave: /acamad|mobilidade|cadeira de rodas/, porque: 'Pessoa acamada ou com mobilidade reduzida tem risco de feridas, perda de força e dificuldade de chegar à UBS.', verificar: 'Pele (feridas de pressão), quem cuida, se precisa de visita domiciliar da equipe.' },
  { chave: /acesso|consulta/, porque: 'Faltar ou não conseguir marcar consulta atrasa o acompanhamento.', verificar: 'O que impediu (horário, transporte, vaga) e se dá para reagendar.' },
  { chave: /pior/, porque: 'Relato de piora indica que o quadro mudou desde a última avaliação.', verificar: 'O que piorou, desde quando e se a pessoa procurou atendimento.' },
  { chave: /\bdor/, porque: 'Dor atrapalha o sono e a mobilidade. Quando persiste, pode levar ao uso de remédio por conta própria.', verificar: 'Onde dói, há quanto tempo, de 0 a 10, o que já tomou.' },
]

const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const IGNORADAS = new Set(['relato', 'sinal', 'atencao', 'relatado', 'necessidade', 'social', 'pessoa', 'dificuldade', 'com', 'nas', 'nos', 'das', 'dos', 'que', 'sem', 'por', 'uma', 'mais', 'desde', 'ontem', 'hoje', 'dias', 'forte', 'leve'])
const palavras = (t: string) => (semAcento(t).replace(/\(.*\)/, '').match(/[a-z]{3,}/g) ?? []).filter((w) => !IGNORADAS.has(w))
/** Quantas palavras do texto aparecem no trecho (radical de 4 letras; palavras de 3 letras, como "dor", só inteiras). */
const acertos = (texto: string, trecho: string) => {
  const t = semAcento(trecho)
  return palavras(texto).filter((w) => (w.length === 3 ? new RegExp(`\\b${w}\\b`).test(t) : t.includes(w.slice(0, 4)))).length
}
const DESDE = /(?<![\p{L}])(desde (?:ontem|hoje|anteontem|[^\s,.;]+(?: (?!e\b|mas\b|com\b)[^\s,.;]+)?)|h[aá](?: mais de)? \d+ [^\s,.;]+|h[aá](?: mais de)? (?!muito\b)[^\s,.;]+ (?:dias?|semanas?|m[eê]s(?:es)?|anos?)|faz \S+ (?:dias?|semanas?|m[eê]s(?:es)?|anos?)|anteontem|ontem|hoje|semana passada)/iu

/** Frase do relato que menciona o texto e, dentro dela, só a parte ("dor forte desde ontem", "inchaço nas pernas") que fala dele. */
function trechoDe(texto: string, relato: string): { frase: string; parte: string } {
  const melhor = (lista: string[]) => lista.reduce((m, f) => (acertos(texto, f) > acertos(texto, m) ? f : m), lista[0] ?? '')
  const frases = relato.split(/(?<=[.!?;])\s+/)
  const frase = melhor(frases)
  if (!frase || acertos(texto, frase) === 0) return { frase: '', parte: '' }
  return { frase, parte: melhor(frase.split(/,|;| e (?=\p{L})| mas /u)).trim() }
}

const intensidadeDe = (t: string) => (/forte|muit|intens|insuport|nao consegue/.test(t) ? 'Forte' : /leve|pouc|as vezes/.test(t) ? 'Leve' : undefined)

const explicar = (principal: string, apoio: string) =>
  EXPLICACOES.find((e) => e.chave.test(semAcento(principal))) ?? EXPLICACOES.find((e) => e.chave.test(semAcento(apoio)))

function analisar(texto: string, relato: string) {
  const { frase, parte } = trechoDe(texto, relato)
  const desde = (texto.match(DESDE) ?? parte.match(DESDE))?.[0]
  const base = semAcento(`${texto} ${parte}`)
  const intensidade = intensidadeDe(semAcento(texto)) ?? intensidadeDe(semAcento(parte)) ?? 'Não informada'
  const exp = explicar(texto, base)
  return { frase, parte, desde: desde ? maiuscula(desde) : 'Não informado', intensidade, exp }
}

/** Cartão comum de "Por que este alerta?" e do "Relatório dos sintomas". */
function CartaoExplicado({ titulo, prioridade, dados, porque, dica, verificar, trecho, rodape }: {
  titulo: string
  prioridade?: Prioridade
  dados: [string, string][]
  porque?: string
  dica?: string
  verificar?: string
  trecho?: string
  rodape?: string
}) {
  return (
    <li className={`sintoma-card${prioridade ? ` p-${prioridade}` : ''}`}>
      <div className="sintoma-cabeca">
        <strong>{maiuscula(titulo)}</strong>
        {prioridade && <BadgePrioridade p={prioridade} />}
      </div>
      <dl className="sintoma-dados">
        {dados.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      {porque && <p className="sintoma-porque"><strong>Por que merece atenção:</strong> {porque}</p>}
      {dica && <p className="sintoma-porque">{dica}</p>}
      {(verificar || trecho || rodape) && (
        <details className="sintoma-mais">
          <summary>Ver detalhes</summary>
          {verificar && <p><strong>O que a equipe pode verificar:</strong> {verificar}</p>}
          {trecho && <p className="sintoma-trecho">“{trecho}”</p>}
          {rodape && <p className="sub">{rodape}</p>}
        </details>
      )}
    </li>
  )
}

const ORIGEM_ALERTA: Record<Alerta['origem'], string> = { regra: 'Regra fixa', comparacao: 'Comparação com a visita anterior', social: 'Necessidade social' }

export function CartaoAlerta({ alerta }: { alerta: Alerta }) {
  const trecho = alerta.trecho || ''
  const exp = explicar(alerta.motivo, trecho)
  const prazo = trecho.match(DESDE)?.[0]
  const desde = alerta.origem === 'comparacao' ? 'Desde a última visita' : prazo ? maiuscula(prazo) : 'Não informado'
  return (
    <CartaoExplicado
      titulo={alerta.motivo}
      prioridade={alerta.categoria}
      dados={[['Origem', ORIGEM_ALERTA[alerta.origem] ?? alerta.origem], ['Desde quando', desde]]}
      porque={exp?.porque}
      dica={alerta.origem === 'social' ? 'Sugestão: a equipe pode avaliar acionar o CRAS / assistência social.' : undefined}
      verificar={exp?.verificar}
      trecho={alerta.trecho ?? undefined}
    />
  )
}

export function RelatorioSintomas({ visita }: { visita: VisitaRegistro }) {
  const sintomas = visita.ficha.sintomas
  if (!sintomas.length) return null
  return (
    <div className="relatorio-sintomas">
      <div className="relatorio-topo">
        <h2>Relatório dos sintomas</h2>
        <span className="sub">{sintomas.length} {sintomas.length === 1 ? 'sintoma relatado' : 'sintomas relatados'}</span>
      </div>
      <ul className="lista-explicada">
        {sintomas.map((s) => {
          const { frase, parte, desde, intensidade, exp } = analisar(s, visita.relato_original)
          const alerta = visita.alertas.find((a) => a.trecho && frase && (frase.includes(a.trecho) || a.trecho.includes(frase))
            && acertos(a.motivo, parte) > 0)
          return (
            <CartaoExplicado
              key={s}
              titulo={s.replace(/\s*\(.*\)$/, '')}
              prioridade={alerta?.categoria}
              dados={[['Desde quando', desde], ['Intensidade', intensidade]]}
              porque={exp?.porque}
              verificar={exp?.verificar}
              trecho={frase || undefined}
              rodape={alerta ? `Regra acionada: ${alerta.motivo}.` : undefined}
            />
          )
        })}
      </ul>
      <p className="aviso-ia">Explicações gerais para apoiar a equipe. A IA sugere, a equipe valida. Não é diagnóstico.</p>
    </div>
  )
}

const ETAPAS_RECIBO = ['Enviada', 'Recebida pela UBS', 'Decidida', 'ACS ciente'] as const

/** Recibo da visita: enviada → recebida pela UBS (com quem e quando) → decidida → ACS ciente. */
export function ReciboVisita({ visita, compacto }: { visita: VisitaRegistro; compacto?: boolean }) {
  const decidida = visita.status !== 'pendente' && visita.historico_revisao.length > 0
  const passo = decidida && visita.ciente_acs_em ? 3 : decidida ? 2 : visita.confirmada_ubs_em ? 1 : 0
  const detalhe = [
    `Protocolo ${visita.id.replace('v-', '').toUpperCase().slice(0, 8)} · ${formatarHora(visita.recebida_em ?? visita.data)}`,
    visita.confirmada_ubs_em ? `${visita.confirmada_ubs_por ?? 'Equipe UBS'} · ${formatarHora(visita.confirmada_ubs_em)}` : 'Aguardando a UBS confirmar',
    decidida ? `${visita.historico_revisao[visita.historico_revisao.length - 1].revisor} · ${formatarHora(visita.historico_revisao[visita.historico_revisao.length - 1].data)}` : '',
    visita.ciente_acs_em ? `${visita.ciente_acs_por ?? 'ACS'} · ${formatarHora(visita.ciente_acs_em)}` : '',
  ]
  return (
    <ol className={`recibo${compacto ? ' compacto' : ''}`} aria-label="Recibo da visita">
      {ETAPAS_RECIBO.map((e, i) => (
        <li key={e} className={i <= passo ? 'feito' : i === passo + 1 ? 'proximo' : ''}>
          <span className="recibo-ponto" aria-hidden="true">{i <= passo ? '✓' : ''}</span>
          <span><b>{e}</b>{!compacto && detalhe[i] && <small>{detalhe[i]}</small>}</span>
        </li>
      ))}
    </ol>
  )
}

function formatarHora(iso: string): string {
  const d = new Date(/(Z|[+-]\d\d:?\d\d)$/.test(iso) ? iso : `${iso}${FUSO_EQUIPE}`)
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}
