import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { api } from './api'
import type { DecisaoSugerida, Estado, IndicadorMunicipal, Municipio, MunicipioEscolhido, Paciente, Prioridade, Status, StatusTarefa, VisitaRegistro } from './types'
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

export function tempoDesde(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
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
