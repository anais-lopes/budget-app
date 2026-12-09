// src/data/securities.ts
// Liste d'EXEMPLES : à remplacer par la liste complète des titres éligibles au PEA
// (voir la note dans la réponse). Vérifie noms et tickers avant de t'en servir.

export type Security = {
  ticker: string;
  name: string;
  kind: string; // ex. « ETF · Monde »
};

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
];
