import type { InstrumentType } from './db'

/**
 * Calcul automatique des frais de courtage et de la TTF.
 * Fonctions pures, sans dépendance : faciles à tester (Vitest).
 * Tous les montants sont en CENTIMES, les taux en points de base (1 bps = 0,01 %).
 *
 * ⚠️ Les grilles changent : à revérifier de temps en temps sur le site du courtier
 * (tarifs vérifiés fin 2026, offres standard PEA).
 */

export const INSTRUMENTS: Record<InstrumentType, string> = {
  etf: 'ETF / OPCVM',
  action_fr_ttf: 'Action française > 1 Md€ (TTF)',
  action_fr: 'Action française (autre)',
  action_ue: 'Action européenne',
}

/** Taxe sur les transactions financières : 0,4 % à l'achat, actions françaises > 1 Md€ de capitalisation. */
const TTF_BPS = 40

interface Tier {
  upTo: number | null // plafond du palier en centimes (null = sans limite)
  flat?: number // forfait en centimes
  bps?: number // pourcentage du montant, en points de base
  min?: number // minimum en centimes
}

export interface Broker {
  id: string
  name: string
  plan: string
  match: RegExp // pour deviner le courtier d'après le nom du compte
  tiers: Tier[]
  /** Surcharge éventuelle par type d'instrument (sinon `tiers`). */
  byInstrument?: Partial<Record<InstrumentType, Tier[]>>
}

export const BROKERS: Broker[] = [
  {
    id: 'boursorama',
    name: 'BoursoBank',
    plan: 'Découverte PEA',
    match: /bourso/i,
    tiers: [
      { upTo: 50_000, flat: 199 }, // 1,99 € jusqu'à 500 €
      { upTo: null, bps: 60, min: 199 }, // puis 0,60 %
    ],
  },
  {
    id: 'traderepublic',
    name: 'Trade Republic',
    plan: '1 € / ordre',
    match: /trade\s*republic/i,
    tiers: [{ upTo: null, flat: 100 }],
  },
  {
    id: 'fortuneo',
    name: 'Fortuneo',
    plan: 'Starter (0,35 %)',
    match: /fortuneo/i,
    tiers: [{ upTo: null, bps: 35, min: 35 }],
  },
]

export const getBroker = (id: string | undefined) => BROKERS.find((b) => b.id === id)
export const guessBroker = (accountName: string) => BROKERS.find((b) => b.match.test(accountName))

/** Courtier d'un compte : celui enregistré, sinon deviné d'après le nom. */
export const brokerIdOf = (a: { name: string; broker?: string }) => a.broker ?? guessBroker(a.name)?.id ?? ''

function feeFromTiers(tiers: Tier[], amount: number): number {
  const tier = tiers.find((t) => t.upTo === null || amount <= t.upTo)
  if (!tier) return 0
  const raw = (tier.flat ?? 0) + Math.round((amount * (tier.bps ?? 0)) / 10_000)
  return Math.max(raw, tier.min ?? 0)
}

export interface Costs {
  fees: number // courtage, centimes
  tax: number // TTF, centimes
  plan: string // explication affichée à l'utilisateur
}

export function computeCosts(
  brokerId: string,
  instrument: InstrumentType,
  side: 'achat' | 'vente',
  amount: number,
): Costs {
  const tax = side === 'achat' && instrument === 'action_fr_ttf' ? Math.round((amount * TTF_BPS) / 10_000) : 0
  const broker = getBroker(brokerId)
  if (!broker) return { fees: 0, tax, plan: 'Courtier non répertorié : frais à saisir à la main' }
  if (amount <= 0) return { fees: 0, tax: 0, plan: `${broker.name} · ${broker.plan}` }
  const tiers = broker.byInstrument?.[instrument] ?? broker.tiers
  return { fees: feeFromTiers(tiers, amount), tax, plan: `${broker.name} · ${broker.plan}` }
}
