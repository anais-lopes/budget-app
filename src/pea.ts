/**
 * Moteur de calcul PEA — fonctions pures, sans React ni base de données.
 * Tous les montants sont en CENTIMES (entiers). Les cours sont en 1/10 000 € ("e4").
 */
import type { FeeGrid, PeaAsset, PeaOp, PeaOpKind, PeaPlan } from './db'
import { evalAmount } from './calc'

/* ---------- paramètres légaux (à revérifier si la loi change) ---------- */

export const PEA_CAP = 150_000_00 // plafond de versements : 150 000 €
export const TAX_PS_BP = 1860 // prélèvements sociaux : 18,6 % (depuis le 1er janvier 2026)
export const TAX_IR_BP = 1280 // impôt sur le revenu avant 5 ans : 12,8 % (PFU)
const EPS = 1e-9

export const KINDS: Record<PeaOpKind, string> = {
  versement: 'Versement', retrait: 'Retrait', achat: 'Achat', vente: 'Vente', dividende: 'Dividende', frais: 'Frais',
}

/* ---------- conversions & formats ---------- */

export const num = (s: string) => evalAmount(s) ?? 0 // accepte les calculs : "2*12,5"
export const toE4 = (s: string) => Math.round(num(s) * 10000)
export const fromE4 = (n: number) => String(n / 10000)
/** Montant brut (centimes) d'une quantité à un cours donné. */
export const gross = (qty: number, priceE4: number) => Math.round((qty * priceE4) / 100)

export const fmtQty = (q: number) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 6 }).format(q)
export const fmtPrice = (e4: number) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(e4 / 10000)
export const fmtPct = (r: number) => `${r > 0 ? '+' : ''}${(r * 100).toFixed(1).replace('.', ',')} %`
export const fmtRate = (bp: number) => `${(bp / 100).toFixed(2).replace('.', ',').replace(/,?0+$/, '')} %`
export const fmtDate = (d: string) => new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)).toLocaleDateString('fr-FR')

/* ---------- frais ---------- */

export function feeFor(grid: FeeGrid, grossCents: number) {
  if (grossCents <= 0) return 0
  if (grid.tier_up_to && grid.tier_fee !== undefined && grossCents <= grid.tier_up_to) return grid.tier_fee
  let f = grid.fixed + Math.round((grossCents * grid.pct_bp) / 10000)
  if (f < grid.min) f = grid.min
  if (grid.max > 0 && f > grid.max) f = grid.max
  return f
}

/** TTF : uniquement à l'achat, uniquement sur les titres concernés. */
export const ttfFor = (plan: Pick<PeaPlan, 'ttf_bp'>, asset: Pick<PeaAsset, 'ttf'> | null | undefined, side: 'achat' | 'vente', grossCents: number) =>
  side === 'achat' && asset?.ttf ? Math.round((grossCents * plan.ttf_bp) / 10000) : 0

/* ---------- fiscalité (estimation) ---------- */

const addYears = (d: string, n: number) => `${+d.slice(0, 4) + n}${d.slice(4)}`
export const fiveYearsOn = (plan: Pick<PeaPlan, 'opened_on'>) => addYears(plan.opened_on, 5)
export const isAfter5y = (plan: Pick<PeaPlan, 'opened_on'>, on: string) => on >= fiveYearsOn(plan)
export const taxRateBp = (plan: Pick<PeaPlan, 'opened_on'>, on: string) => (isAfter5y(plan, on) ? TAX_PS_BP : TAX_IR_BP + TAX_PS_BP)

/* ---------- état du portefeuille ---------- */

export interface Position {
  asset: PeaAsset
  qty: number
  cost: number // prix de revient total, frais et TTF inclus
  pru: number // prix de revient unitaire, en centimes par titre
  value: number
  unrealized: number
  priced: boolean // false = aucun cours saisi, la valeur retombe sur le prix de revient
}
export interface Sale { op: PeaOp; asset?: PeaAsset; costBasis: number; proceeds: number; gain: number }
export interface Summary {
  cash: number
  deposits: number
  withdrawals: number
  dividends: number
  costs: number // courtage + TTF + frais de tenue payés
  realized: number
  positions: Position[]
  sales: Sale[]
  securitiesValue: number
  unrealized: number
  totalValue: number
  netContributed: number
