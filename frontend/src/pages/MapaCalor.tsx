import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { api } from '../api'
import type { MapaCalor } from '../types'
import { UBS_JOAO_PESSOA } from '../ubs'

const TODAS = 'todas'

function cor(intensidade: number) {
  if (intensidade <= 0) return '#cbd5e1'
  if (intensidade < 0.34) return '#facc15'
  if (intensidade < 0.67) return '#f97316'
  return '#dc2626'
}

function plural(n: number, um: string, varios: string) {
  return `${n} ${n === 1 ? um : varios}`
}

export default function MapaCalorPagina() {
  const [dados, setDados] = useState<MapaCalor | null>(null)
  const [erro, setErro] = useState('')
  const [categoria, setCategoria] = useState(TODAS)
  const [ocultas, setOcultas] = useState<Set<string>>(new Set())
  const [busca, setBusca] = useState('')
  const [mostrarUbs, setMostrarUbs] = useState(true)
  const camadaUbs = useRef<L.LayerGroup | null>(null)
  const elemento = useRef<HTMLDivElement>(null)
  const mapa = useRef<L.Map | null>(null)
  const camada = useRef<L.LayerGroup | null>(null)
  const circulos = useRef(new Map<string, L.Circle>())

  useEffect(() => { api.mapaCalor().then(setDados).catch((e) => setErro((e as Error).message)) }, [])

  useEffect(() => {
    if (!elemento.current || mapa.current) return
    const m = L.map(elemento.current, { scrollWheelZoom: false }).setView([-7.148, -34.87], 12)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(m)
    camada.current = L.layerGroup().addTo(m)
    const icone = L.divIcon({ className: 'ubs-pino', html: '<span>+</span>', iconSize: [26, 26], iconAnchor: [13, 13] })
    camadaUbs.current = L.layerGroup(UBS_JOAO_PESSOA.map((u) =>
      L.marker([u.lat, u.lng], { icon: icone, title: u.nome, keyboard: true, zIndexOffset: 500 })
        .bindTooltip(`<b>${u.nome}</b><br>Unidade de saúde · OpenStreetMap`)
    )).addTo(m)
    mapa.current = m
    const lista = circulos.current
    return () => { m.remove(); mapa.current = null; lista.clear() }
  }, [])

  const valor = (contagens: Record<string, number>) =>
    categoria === TODAS ? Object.values(contagens).reduce((a, b) => a + b, 0) : contagens[categoria] ?? 0

  const visiveis = useMemo(() => (dados?.microareas ?? []).filter((a) => !ocultas.has(a.microarea)), [dados, ocultas])
  const maximo = Math.max(1, ...visiveis.map((a) => valor(a.contagens)))
  const nomeCategoria = categoria === TODAS ? 'todos os sinais' : dados?.categorias.find((c) => c.id === categoria)?.nome ?? ''

  useEffect(() => {
    const grupo = camada.current
    if (!grupo || !dados) return
    for (const a of dados.microareas) {
      let c = circulos.current.get(a.microarea)
      if (!c) {
        c = L.circle([a.lat, a.lng], { radius: 450, weight: 1 })
        circulos.current.set(a.microarea, c)
      }
      if (ocultas.has(a.microarea)) {
        grupo.removeLayer(c)
        continue
      }
      const v = valor(a.contagens)
      const i = v / maximo
      c.setRadius(450 + 650 * i)
      c.setStyle({ color: v ? cor(i) : '#94a3b8', fillColor: cor(i), fillOpacity: v ? 0.3 + 0.4 * i : 0.5 })
      c.bindTooltip(`<b>${a.microarea}</b><br>${categoria === TODAS ? `${plural(v, 'sinal', 'sinais')} somados entre as categorias` : `${plural(v, 'pessoa', 'pessoas')} com ${nomeCategoria.toLowerCase()}`} · ${plural(a.pessoas, 'pessoa acompanhada', 'pessoas acompanhadas')}`)
      grupo.addLayer(c)
      c.getElement()?.classList.toggle('pulsa', !!a.contagens.alarme)
    }
  }, [dados, ocultas, categoria, maximo, nomeCategoria])

  useEffect(() => {
    const m = mapa.current
    const c = camadaUbs.current
    if (!m || !c) return
    if (mostrarUbs) c.addTo(m)
    else c.remove()
  }, [mostrarUbs])

  const alternar = (m: string) => setOcultas((o) => {
    const n = new Set(o)
    if (n.has(m)) n.delete(m)
    else n.add(m)
    return n
  })

  return (
    <section>
      <header className="cabecalho-pagina">
        <div>
          <h1>Mapa de calor</h1>
          <p className="sub">Concentração de sinais por bairro, a partir do cadastro e da última visita de cada pessoa. Mostra só contagens, sem nomes. Posição dos bairros aproximada. As UBS vêm do OpenStreetMap e podem não incluir todas as unidades. Não é diagnóstico.</p>
        </div>
      </header>
      {erro && <p className="erro">{erro}</p>}

      <div className="painel mapa-controles">
        <label>
          Tipo de sinal
          <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            <option value={TODAS}>Todos os sinais</option>
            {dados?.categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </label>
        <label className="caixa ubs-toggle">
          <input type="checkbox" checked={mostrarUbs} onChange={(e) => setMostrarUbs(e.target.checked)} />
          Mostrar UBS ({UBS_JOAO_PESSOA.length})
        </label>
        <fieldset className="caixas">
          <legend>Bairros no mapa ({(dados?.microareas.length ?? 0) - ocultas.size} de {dados?.microareas.length ?? 0})</legend>
          <input type="search" className="busca-bairro" placeholder="Buscar bairro" aria-label="Buscar bairro" value={busca} onChange={(e) => setBusca(e.target.value)} />
          {dados?.microareas.filter((a) => a.microarea.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(busca.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase())).map((a) => (
            <label key={a.microarea} className="caixa">
              <input type="checkbox" checked={!ocultas.has(a.microarea)} onChange={() => alternar(a.microarea)} />
              {a.microarea}
            </label>
          ))}
          <span className="caixas-acoes">
            <button type="button" onClick={() => setOcultas(new Set())}>Todos</button>
            <button type="button" onClick={() => setOcultas(new Set(dados?.microareas.map((a) => a.microarea)))}>Nenhum</button>
          </span>
        </fieldset>
      </div>

      <div className="painel mapa-wrap">
        <div ref={elemento} className="mapa" aria-label={`Mapa de calor de ${nomeCategoria}`} />
        <div className="legenda">
          <span><i style={{ background: cor(0) }} />Sem registro</span>
          <span><i style={{ background: cor(0.2) }} />Baixa</span>
          <span><i style={{ background: cor(0.5) }} />Média</span>
          <span><i style={{ background: cor(1) }} />Alta</span>
          {mostrarUbs && <span><b className="ubs-legenda">+</b>UBS/USF (OpenStreetMap)</span>}
        </div>
      </div>

      <h2 className="titulo-secao">Bairro × sinal</h2>
      <div className="painel tabela-calor-wrap">
        <table className="tabela-calor">
          <thead>
            <tr>
              <th>Bairro</th>
              <th>Pessoas</th>
              {dados?.categorias.map((c) => <th key={c.id}>{c.nome}</th>)}
            </tr>
          </thead>
          <tbody>
            {visiveis.map((a) => (
              <tr key={a.microarea}>
                <th>{a.microarea}</th>
                <td>{a.pessoas}</td>
                {dados?.categorias.map((c) => {
                  const v = a.contagens[c.id] ?? 0
                  const max = Math.max(1, ...visiveis.map((x) => x.contagens[c.id] ?? 0))
                  return <td key={c.id} style={{ background: v ? cor(v / max) + '55' : undefined }}>{v}</td>
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
