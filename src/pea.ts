/**
 * Moteur de calcul PEA — fonctions pures, sans React ni base de données.
 * Tous les montants sont en CENTIMES (entiers). Les cours sont en 1/10 000 € ("e4").
 *
 * Frais d'un ordre = frais de courtage (grille du courtier) + commission (saisie).
 * La commission est stockée dans le champ `tax` des opérations (nom conservé pour les données existantes).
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

/* ---------- frais de courtage ---------- */

export function feeFor(grid: FeeGrid, grossCents: number) {
  if (grossCents <= 0) return 0
  if (grid.tier_up_to && grid.tier_fee !== undefined && grossCents <= grid.tier_up_to) return grid.tier_fee
  let f = grid.fixed + Math.round((grossCents * grid.pct_bp) / 10000)
  if (f < grid.min) f = grid.min
  if (grid.max > 0 && f > grid.max) f = grid.max
  return f
}

/* ---------- fiscalité (estimation) ---------- */

const addYears = (d: string, n: number) => `${+d.slice(0, 4) + n}${d.slice(4)}`
export const fiveYearsOn = (plan: Pick<PeaPlan, 'opened_on'>) => addYears(plan.opened_on, 5)
export const isAfter5y = (plan: Pick<PeaPlan, 'opened_on'>, on: string) => on >= fiveYearsOn(plan)
export const taxRateBp = (plan: Pick<PeaPlan, 'opened_on'>, on: string) => (isAfter5y(plan, on) ? TAX_PS_BP : TAX_IR_BP + TAX_PS_BP)

/* ---------- état du portefeuille ---------- */

export interface Position {
  asset: PeaAsset
  qty: number
  cost: number // prix de revient total, courtage et commission inclus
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
  costs: number // courtage + commissions + frais de tenue payés
  realized: number
  positions: Position[]
  sales: Sale[]
  securitiesValue: number
  unrealized: number
  totalValue: number
  netContributed: number
  globalGain: number // valeur totale - versements nets : c'est la base de calcul de l'impôt à la sortie
}

const ORDER: Record<PeaOpKind, number> = { versement: 0, achat: 1, dividende: 2, vente: 3, frais: 4, retrait: 5 }

export function summarize(plan: PeaPlan, ops: PeaOp[], assets: PeaAsset[]): Summary {
  const byId = new Map(assets.map((a) => [a.id, a] as const))
  const list = ops
    .filter((o) => o.plan_id === plan.id)
    .sort((a, b) => a.date.localeCompare(b.date) || ORDER[a.kind] - ORDER[b.kind] || a.id.localeCompare(b.id))

  let cash = 0, deposits = 0, withdrawals = 0, dividends = 0, costs = 0, realized = 0
  const held = new Map<string, { qty: number; cost: number }>()
  const sales: Sale[] = []

  for (const o of list) {
    const id = o.asset_id ?? ''
    switch (o.kind) {
      case 'versement': cash += o.amount; deposits += o.amount; break
      case 'retrait': cash -= o.amount; withdrawals += o.amount; break
      case 'dividende': cash += o.amount; dividends += o.amount; break
      case 'frais': cash -= o.amount; costs += o.amount; break
      case 'achat': {
        const total = o.amount + o.fees + o.tax
        cash -= total
        costs += o.fees + o.tax
        const h = held.get(id) ?? { qty: 0, cost: 0 }
        h.qty += o.qty
        h.cost += total
        held.set(id, h)
        break
      }
      case 'vente': {
        const proceeds = o.amount - o.fees - o.tax
        cash += proceeds
        costs += o.fees + o.tax
        const h = held.get(id) ?? { qty: 0, cost: 0 }
        const costBasis = h.qty <= EPS ? 0 : o.qty >= h.qty - EPS ? h.cost : Math.round((h.cost * o.qty) / h.qty)
        h.qty = Math.max(0, h.qty - o.qty)
        h.cost = h.qty <= EPS ? 0 : h.cost - costBasis
        held.set(id, h)
        realized += proceeds - costBasis
        sales.push({ op: o, asset: byId.get(id), costBasis, proceeds, gain: proceeds - costBasis })
        break
      }
    }
  }

  const positions: Position[] = []
  for (const [id, h] of held) {
    const asset = byId.get(id)
    if (!asset || h.qty <= EPS) continue
    const priced = asset.price_e4 > 0
    const value = priced ? Math.round((h.qty * asset.price_e4) / 100) : h.cost
    positions.push({ asset, qty: h.qty, cost: h.cost, pru: h.cost / h.qty, value, unrealized: value - h.cost, priced })
  }
  positions.sort((a, b) => b.value - a.value)

  const securitiesValue = positions.reduce((s, p) => s + p.value, 0)
  const totalValue = cash + securitiesValue
  const netContributed = deposits - withdrawals
  return {
    cash, deposits, withdrawals, dividends, costs, realized, positions, sales: sales.reverse(),
    securitiesValue, unrealized: positions.reduce((s, p) => s + p.unrealized, 0),
    totalValue, netContributed, globalGain: totalValue - netContributed,
  }
}

/** Quantité détenue d'un titre, hors une opération donnée (utile pour valider une vente en cours de saisie). */
export function heldQty(plan: PeaPlan, ops: PeaOp[], assets: PeaAsset[], assetId: string, excludeOpId?: string) {
  const s = summarize(plan, ops.filter((o) => o.id !== excludeOpId), assets)
  return s.positions.find((p) => p.asset.id === assetId)?.qty ?? 0
}

/** Estimation d'une sortie totale du plan aujourd'hui. */
export function exitEstimate(plan: PeaPlan, s: Summary, on: string) {
  const after5 = isAfter5y(plan, on)
  const rate = taxRateBp(plan, on)
  const taxable = Math.max(0, s.globalGain)
  const tax = Math.round((taxable * rate) / 10000)
  return { after5, rate, tax, net: s.totalValue - tax, fiveYearsOn: fiveYearsOn(plan) }
}

/** Effet d'une opération sur les liquidités du PEA (+ entrée, - sortie). */
export function cashEffect(o: PeaOp) {
  switch (o.kind) {
    case 'versement': case 'dividende': return o.amount
    case 'retrait': case 'frais': return -o.amount
    case 'achat': return -(o.amount + o.fees + o.tax)
    case 'vente': return o.amount - o.fees - o.tax
  }
}

/* ---------- simulateur ---------- */

export interface Sim {
  gross: number
  fees: number // courtage
  tax: number // commission
  costPct: number // (courtage + commission) / brut
  total: number // achat : somme débitée ; vente : somme nette créditée
  // achat
  cashAfter?: number
  enough?: boolean
  newQty?: number
  newPru?: number // centimes par titre
  breakEvenE4?: number // cours de revente (toute la ligne) qui couvre exactement le coût, frais de vente inclus
  target?: { net: number; gain: number; pct: number; taxEst: number; gainAfterTax: number }
  // vente
  costBasis?: number
  gain?: number
  gainPct?: number
  taxEst?: number
  tooMany?: boolean
  remainingQty?: number
}

export function simulate(p: {
  plan: PeaPlan
  commission: number // centimes, saisie manuelle (appliquée à chaque ordre)
  side: 'achat' | 'vente'
  qty: number
  priceE4: number
  targetE4?: number
  held: Position | null
  cash: number
  on: string
}): Sim {
  const { plan, side, qty, priceE4, held, commission } = p
  const g = gross(qty, priceE4)
  const fees = feeFor(plan.fees, g)
  const rate = taxRateBp(plan, p.on)
  const base = { gross: g, fees, tax: commission, costPct: g > 0 ? (fees + commission) / g : 0 }
  const hq = held?.qty ?? 0
  const hc = held?.cost ?? 0

  if (side === 'achat') {
    const total = g + fees + commission
    const newQty = hq + qty
    const newCost = hc + total
    // seuil d'équilibre : mêmes courtage + commission supposés à la revente
    let be = newQty > 0 ? newCost / newQty : 0
    for (let i = 0; i < 8 && newQty > 0; i++) be = (newCost + feeFor(plan.fees, Math.round(newQty * be)) + commission) / newQty
    const out: Sim = {
      ...base, total, cashAfter: p.cash - total, enough: p.cash - total >= 0,
      newQty, newPru: newQty > 0 ? newCost / newQty : 0, breakEvenE4: Math.round(be * 100),
    }
    if (p.targetE4 && p.targetE4 > 0 && newQty > 0) {
      const gT = gross(newQty, p.targetE4)
      const net = gT - feeFor(plan.fees, gT) - commission
      const gain = net - newCost
      const taxEst = gain > 0 ? Math.round((gain * rate) / 10000) : 0
      out.target = { net, gain, pct: newCost > 0 ? gain / newCost : 0, taxEst, gainAfterTax: gain - taxEst }
    }
    return out
  }

  const total = g - fees - commission
  const costBasis = hq <= EPS ? 0 : qty >= hq - EPS ? hc : Math.round((hc * qty) / hq)
  const gain = total - costBasis
  return {
    ...base, total, costBasis, gain, gainPct: costBasis > 0 ? gain / costBasis : 0,
    taxEst: gain > 0 ? Math.round((gain * rate) / 10000) : 0,
    tooMany: qty > hq + EPS, remainingQty: Math.max(0, hq - qty),
  }
}

/** Plus grand nombre entier de titres achetables avec un budget, courtage et commission inclus. */
export function maxQty(plan: PeaPlan, priceE4: number, budget: number, commission = 0) {
  if (priceE4 <= 0 || budget <= 0) return 0
  let q = Math.floor(budget / (priceE4 / 100))
  for (let i = 0; i < 200 && q > 0; i++, q--) {
    const g = gross(q, priceE4)
    if (g + feeFor(plan.fees, g) + commission <= budget) return q
  }
  return 0
}
