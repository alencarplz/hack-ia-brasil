import { useEffect, useState, type ReactNode } from 'react'
import { api } from './api'
import type { Estado, IndicadorMunicipal, Municipio, MunicipioEscolhido, Prioridade, Status, StatusTarefa, VisitaRegistro } from './types'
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
      <input value={form[k]} maxLength={300} onChange={(e) => setForm({ ...form, [k]: e.target.value })} placeholder={NAO_INFORMADO} />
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

export function ResumoColhido({ visita }: { visita: VisitaRegistro }) {
  const f = visita.ficha
  const itens: [string, string][] = [
    [CAMPO_LABEL.sintomas, f.sintomas.join(', ') || NAO_INFORMADO],
    [CAMPO_LABEL.adesao_medicacao, f.adesao_medicacao],
    [CAMPO_LABEL.mobilidade, f.mobilidade],
    [CAMPO_LABEL.necessidade_relatada, f.necessidade_relatada],
    [CAMPO_LABEL.proximo_acompanhamento, f.proximo_acompanhamento],
  ]
  return (
    <>
      <p className="resumo-ia"><strong>Resumo:</strong> {f.resumo}</p>
      <dl className="ficha">
        {itens.map(([l, v]) => (
          <div key={l}><dt>{l}</dt><dd>{v === NAO_INFORMADO ? <em className="ausente">{NAO_INFORMADO}</em> : v}</dd></div>
        ))}
      </dl>
      {visita.alertas.length > 0 && (
        <ul className="colhido-alertas">
          {visita.alertas.map((a, i) => <li key={i}><BadgePrioridade p={a.categoria} /> {a.motivo}</li>)}
        </ul>
      )}
    </>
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
