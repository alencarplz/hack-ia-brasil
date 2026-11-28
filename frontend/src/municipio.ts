import { useState } from 'react'
import type { MunicipioEscolhido } from './types'
import { MUNICIPIO_PADRAO } from './types'

const CHAVE = 'copiloto:municipio'

function lido(): MunicipioEscolhido {
  try {
    const m = JSON.parse(localStorage.getItem(CHAVE) ?? '')
    if (/^[A-Z]{2}$/.test(m?.uf) && /^\d{7}$/.test(m?.ibge)) return m
  } catch { /* sem escolha salva */ }
  return MUNICIPIO_PADRAO
}

export function useMunicipio(): [MunicipioEscolhido, (m: MunicipioEscolhido) => void] {
  const [municipio, setMunicipio] = useState(lido)
  const escolher = (m: MunicipioEscolhido) => {
    localStorage.setItem(CHAVE, JSON.stringify(m))
    setMunicipio(m)
  }
  return [municipio, escolher]
}
