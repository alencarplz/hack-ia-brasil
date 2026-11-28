import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api } from './api'
import type { Estado, IndicadorMunicipal, Municipio, MunicipioEscolhido, Paciente, Prioridade, Status, StatusTarefa, VisitaRegistro } from './types'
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
  const secoes: [string, ReactNode][] = [
    ['1. Queixas e sintomas referidos', f.sintomas.length ? <ul>{f.sintomas.map((s) => <li key={s}>{s}</li>)}</ul> : valor(NAO_INFORMADO)],
    ['2. Uso de medicação', valor(f.adesao_medicacao)],
    ['3. Mobilidade', valor(f.mobilidade)],
    ['4. Necessidades relatadas', valor(f.necessidade_relatada)],
    ['5. Próximo acompanhamento', valor(f.proximo_acompanhamento)],
    ['6. Sinais de atenção identificados', visita.alertas.length ? (
      <ul className="colhido-alertas">
        {visita.alertas.map((a, i) => <li key={i}><BadgePrioridade p={a.categoria} /> {a.motivo}{a.trecho ? <> — <q>{a.trecho}</q></> : null}</li>)}
      </ul>
    ) : 'Nenhum sinal de atenção identificado pelas regras.'],
    ['7. Prioridade sugerida', PRIORIDADE_TEXTO[visita.prioridade] ?? visita.prioridade],
    ['8. Síntese', f.resumo],
    ['9. Relato integral', <p className="relato-integral">{visita.relato_original}</p>],
  ]
  return (
    <article className="registro-formal">
      <header>
        <h2>Registro de visita domiciliar</h2>
        <div className="registro-acoes">
          <BotaoOuvir escopo=".registro-formal" rotulo="Ouvir registro" />
          <button className="nao-imprimir" onClick={() => window.print()}>Imprimir</button>
        </div>
      </header>
      <dl className="registro-cabecalho">
        {cabecalho.map(([l, v]) => <div key={l}><dt>{l}</dt><dd>{v}</dd></div>)}
      </dl>
      <fieldset className="caixas nao-imprimir">
        <legend>Seções para ler</legend>
        {secoes.map(([t]) => (
          <label key={t} className="caixa">
            <input type="checkbox" checked={!ocultas.has(t)} onChange={() => alternar(t)} />
            {t.replace(/^\d+\. /, '')}
          </label>
        ))}
      </fieldset>
      {secoes.filter(([t]) => !ocultas.has(t)).map(([t, c]) => (
        <section key={t}><div className="titulo-acao"><h3>{t}</h3><BotaoOuvir escopo="section" /></div><div>{c}</div></section>
      ))}
      <footer>
        Situação: {visita.status === 'pendente' ? 'aguardando validação da UBS' : visita.status}
        {visita.editada_em && ` · editado por ${visita.editada_por ?? 'ACS'} em ${new Date(visita.editada_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`}.
        {' '}Registro gerado a partir do relato do ACS. A IA sugere, a equipe valida. Não é diagnóstico.
      </footer>
    </article>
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

const NAO_LER = 'button, select, textarea, input, label, fieldset, svg, [aria-hidden="true"], .voltar, .nao-ler'

function textoParaLer(el: Element): string {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest(NAO_LER) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  })
  const blocos: string[] = []
  let blocoAnterior: Element | null = null
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    let bloco = n.parentElement!
    while (bloco !== el && getComputedStyle(bloco).display.startsWith('inline')) bloco = bloco.parentElement!
    if (bloco !== blocoAnterior) blocos.push('')
    blocos[blocos.length - 1] += n.textContent
    blocoAnterior = bloco
  }
  return blocos.map((b) => b.replace(/\s+/g, ' ').trim()).filter(Boolean)
    .reduce((texto, b) => (texto ? `${texto}${/[.!?:;]$/.test(texto) ? ' ' : '. '}${b}` : b), '')
}

function partesParaFala(texto: string, max = 220): string[] {
  const partes: string[] = []
  const pecas = texto.split(/(?<=[.!?;])\s+/).flatMap((f) => (f.length > max ? f.split(/\s+/) : [f])).filter(Boolean)
  for (const f of pecas) {
    const ultima = partes[partes.length - 1]
    if (ultima && ultima.length + f.length < max) partes[partes.length - 1] = `${ultima} ${f}`
    else partes.push(f)
  }
  return partes
}

let pararLeituraAtual: (() => void) | null = null

const ehPortugues = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace('_', '-').startsWith('pt')

// Só vozes instaladas no aparelho: vozes on-line enviariam o relato do paciente para fora.
function vozLocalEmPortugues(sintese: SpeechSynthesis): SpeechSynthesisVoice | undefined {
  const locais = sintese.getVoices().filter((v) => v.localService && ehPortugues(v))
  return locais.find((v) => v.lang.toLowerCase().replace('_', '-') === 'pt-br') ?? locais[0]
}

export function BotaoOuvir({ escopo = '.painel', rotulo = 'Ouvir' }: { escopo?: string; rotulo?: string }) {
  const botao = useRef<HTMLButtonElement>(null)
  const [lendo, setLendo] = useState(false)
  const [semVoz, setSemVoz] = useState(false)
  const suportado = typeof window !== 'undefined' && 'speechSynthesis' in window

  const marcarParado = useRef(() => setLendo(false))
  useEffect(() => {
    const meu = marcarParado.current
    if ('speechSynthesis' in window) speechSynthesis.getVoices()
    return () => { if (pararLeituraAtual === meu) { speechSynthesis.cancel(); pararLeituraAtual = null } }
  }, [])
  useEffect(() => {
    if (!semVoz) return
    const t = setTimeout(() => setSemVoz(false), 5000)
    return () => clearTimeout(t)
  }, [semVoz])

  if (!suportado) return null

  const alternar = () => {
    const sintese = window.speechSynthesis
    const eraEu = pararLeituraAtual === marcarParado.current
    pararLeituraAtual?.()
    pararLeituraAtual = null
    sintese.cancel()
    if (eraEu && lendo) return
    const alvo = botao.current?.closest(escopo)
    const texto = alvo ? textoParaLer(alvo) : ''
    if (!texto) return
    const voz = vozLocalEmPortugues(sintese)
    if (!voz) { setSemVoz(true); return }
    const partes = partesParaFala(texto)
    const fim = marcarParado.current
    partes.forEach((p, i) => {
      const u = new SpeechSynthesisUtterance(p)
      u.lang = 'pt-BR'
      u.voice = voz
      if (i === partes.length - 1) u.onend = () => { if (pararLeituraAtual === fim) { pararLeituraAtual = null; fim() } }
      u.onerror = (e) => { if (e.error !== 'interrupted' && e.error !== 'canceled' && pararLeituraAtual === fim) { pararLeituraAtual = null; fim() } }
      sintese.speak(u)
    })
    pararLeituraAtual = fim
    setLendo(true)
  }

  return (
    <button ref={botao} type="button" className={`btn-ouvir nao-imprimir ${lendo ? 'lendo' : ''}`} onClick={alternar} aria-pressed={lendo}
      title={semVoz ? 'Nenhuma voz em português instalada no aparelho. Vozes on-line ficam desligadas para não enviar dados do paciente.' : lendo ? 'Parar a leitura em voz alta' : 'Ler este trecho em voz alta'}>
      <IconeSom lendo={lendo} /> <span aria-live="polite">{semVoz ? 'Sem voz no aparelho' : lendo ? 'Parar' : rotulo}</span>
    </button>
  )
}

function IconeSom({ lendo }: { lendo: boolean }) {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {lendo ? <rect x="6" y="6" width="12" height="12" rx="2" /> : (
        <>
          <path d="M11 5 6 9H3v6h3l5 4z" />
          <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
        </>
      )}
    </svg>
  )
}
