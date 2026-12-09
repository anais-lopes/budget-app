import type { FeeGrid } from './db'

/**
 * Grilles de courtage PEA préconfigurées (offres standard, Euronext).
 * Vérifiées fin 2026 : à revérifier sur le site du courtier de temps en temps.
 * Pour en ajouter un : une ligne dans BROKERS (montants en centimes, pourcentage en points de base).
 */
export interface Broker {
  id: string
  name: string
  short: string // nom court, utilisé pour regrouper les comptes par banque
  plan: string
  match: RegExp // sert à deviner le courtier d'après le nom du PEA
  grid: FeeGrid
}

/** TTF : 0,4 % à l'achat sur les actions françaises > 1 Md€ (en points de base). */
export const TTF_BP = 40

export const BROKERS: Broker[] = [
  {
    id: 'boursorama',
    name: 'BoursoBank (Boursorama)',
    short: 'Boursorama',
    plan: 'offre Découverte : 1,99 € jusqu’à 500 €, puis 0,60 %',
    match: /bourso/i,
    grid: { fixed: 0, pct_bp: 60, min: 199, max: 0, tier_up_to: 50_000, tier_fee: 199 },
  },
  {
    id: 'traderepublic',
    name: 'Trade Republic',
    short: 'Trade Republic',
    plan: '1 € par ordre',
    match: /trade\s*republic/i,
    grid: { fixed: 100, pct_bp: 0, min: 0, max: 0 },
  },
  {
    id: 'fortuneo',
    name: 'Fortuneo',
    short: 'Fortuneo',
    plan: 'offre Starter : 0,35 %',
    match: /fortuneo/i,
    grid: { fixed: 0, pct_bp: 35, min: 35, max: 0 },
  },
]

export const getBroker = (id: string | undefined) => BROKERS.find((b) => b.id === id)
export const guessBroker = (name: string) => BROKERS.find((b) => b.match.test(name))
