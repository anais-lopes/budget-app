// Liste d'EXEMPLES + recherche. À remplacer par la liste complète des titres éligibles au PEA
// (vérifie noms et tickers avant de t'en servir).

export type Security = { ticker: string; name: string; kind: string }

export const SECURITIES: Security[] = [
  { name: 'Amundi MSCI World UCITS ETF', ticker: 'CW8', kind: 'ETF · Monde' },
  { name: 'iShares MSCI World Swap PEA UCITS ETF', ticker: 'WPEA', kind: 'ETF · Monde' },
  { name: 'Amundi PEA S&P 500 UCITS ETF', ticker: 'PSP5', kind: 'ETF · États-Unis' },
  { name: 'Amundi PEA Nasdaq-100 UCITS ETF', ticker: 'PANX', kind: 'ETF · États-Unis' },
  { name: 'Amundi PEA MSCI Emerging Markets UCITS ETF', ticker: 'PAEEM', kind: 'ETF · Émergents' },
  { name: 'Amundi MSCI Europe UCITS ETF', ticker: 'CEU', kind: 'ETF · Europe' },
  { name: 'TotalEnergies', ticker: 'TTE', kind: 'Action · France' },
  { name: 'LVMH', ticker: 'MC', kind: 'Action · France' },
  { name: 'Air Liquide', ticker: 'AI', kind: 'Action · France' },
  { name: 'Sanofi', ticker: 'SAN', kind: 'Action · France' },
  { name: 'Airbus', ticker: 'AIR', kind: 'Action · France' },
  { name: 'Schneider Electric', ticker: 'SU', kind: 'Action · France' },
  { name: "L'Oréal", ticker: 'OR', kind: 'Action · France' },
  { name: 'Hermès', ticker: 'RMS', kind: 'Action · France' },
]

// minuscules + sans accents : « Hermès » == « hermes »
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/** Tous les mots tapés doivent apparaître (nom, ticker ou type), dans n'importe quel ordre. */
export function searchSecurities(query: string, limit = 5): Security[] {
  const words = norm(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  const rank = (s: Security) => (norm(s.ticker).startsWith(words[0]) ? 0 : 1)
  return SECURITIES
    .filter((s) => {
      const hay = norm(`${s.name} ${s.ticker} ${s.kind}`)
      return words.every((w) => hay.includes(w))
    })
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, limit)
}
