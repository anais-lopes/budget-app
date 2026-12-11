import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { guessBroker } from '../core/brokers'
import { db, type Account, type Budget, type Category, type Goal, type Recurring, type Transaction, type Transfer, type Trip, type Warranty } from './db'

/* ---------- dates & montants ---------- */

const pad = (n: number) => String(n).padStart(2, '0')

/** Date LOCALE (et non UTC) au format YYYY-MM-DD. */
export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
export { toCents } from '../core/calc' // accepte les calculs : "9+15", "12,5*2"…
export const fromCents = (c: number) => (c / 100).toString()

export function shiftMonth(m: string, delta: number) {
  const d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + delta, 1)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}
export const monthLabel = (m: string) =>
  new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(new Date(+m.slice(0, 4), +m.slice(5, 7) - 1, 1))
export const fmtDay = (d: string) =>
  new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }).format(
    new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)),
  )

/* ---------- couleurs de catégories (nuances de bleu, cf. §5.3) ---------- */

export const PALETTE = [
  '#3985D6', '#6FB1F0', '#2A6CB8', '#8FC4F5', '#4FD1C5', '#1F4F8F',
  '#35B58A', '#7C8CF8', '#9F7AEA', '#A9C7E8', '#5E7FA8', '#94A3B8',
]

/* ---------- accès aux données ---------- */

const EMPTY: never[] = []
function useRows<T>(q: () => Promise<T[]>): T[] | undefined {
  return useLiveQuery(q, [])
}

export function useData() {
  const acc = useRows<Account>(() => db.accounts.filter((a) => !a.deleted_at).toArray())
  const cat = useRows<Category>(() => db.categories.filter((c) => !c.deleted_at).toArray())
  const tx = useRows<Transaction>(() => db.transactions.filter((t) => !t.deleted_at).toArray())
  const rec = useRows<Recurring>(() => db.recurrings.filter((r) => !r.deleted_at).toArray())
  const bud = useRows<Budget>(() => db.budgets.filter((b) => !b.deleted_at).toArray())
  const trf = useRows<Transfer>(() => db.transfers.filter((t) => !t.deleted_at).toArray())
  const gl = useRows<Goal>(() => db.goals.filter((g) => !g.deleted_at).toArray())
  const tr = useRows<Trip>(() => db.trips.filter((t) => !t.deleted_at).toArray())
  const wr = useRows<Warranty>(() => db.warranties.filter((w) => !w.deleted_at).toArray())

  const loaded = acc !== undefined && cat !== undefined && tx !== undefined && rec !== undefined && bud !== undefined && trf !== undefined && gl !== undefined && tr !== undefined && wr !== undefined
  const accounts = acc ?? EMPTY
  const cats = cat ?? EMPTY
  const recurrings = rec ?? EMPTY
  const budgets = bud ?? EMPTY
  const transfers = trf ?? EMPTY
  const goals = gl ?? EMPTY
  // Voyages : le plus récent en premier
  const trips = useMemo(() => [...(tr ?? EMPTY)].sort((a, b) => b.start.localeCompare(a.start)), [tr])

  // Garanties : la plus proche de sa fin en premier
  const warranties = useMemo(() => [...(wr ?? EMPTY)].sort((a, b) => a.end.localeCompare(b.end)), [wr])

  // Ignore les dépenses dont le compte a été supprimé
  const txs = useMemo(() => {
    const ids = new Set(accounts.map((a) => a.id))
    return (tx ?? EMPTY).filter((t) => ids.has(t.account_id))
  }, [accounts, tx])

  const accById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts])
  const catById = useMemo(() => new Map(cats.map((c) => [c.id, c])), [cats])
  const colorOf = (id: string) => catById.get(id)?.color ?? '#5E7FA8'

  const tripById = useMemo(() => new Map(trips.map((t) => [t.id, t])), [trips])

  return { loaded, accounts, cats, txs, recurrings, budgets, transfers, goals, trips, warranties, accById, catById, tripById, colorOf }
}
export type Data = ReturnType<typeof useData>

/* ---------- calculs ---------- */

export const isIncome = (t: Pick<Transaction, 'kind'>) => t.kind === 'revenu'
/** Montant signé : + pour un revenu, - pour une dépense. */
export const signed = (t: Transaction) => (isIncome(t) ? t.amount : -t.amount)

/** Solde d'un compte à une date (par défaut : aujourd'hui et au-delà) : départ + revenus - dépenses ± virements. */
export function balanceOf(a: Account, txs: Transaction[], transfers: Transfer[], upTo = '9999-12-31') {
  let b = a.opening_balance
  for (const t of txs) if (t.account_id === a.id && t.date >= a.opening_date && t.date <= upTo) b += signed(t)
  for (const x of transfers) {
    if (x.date < a.opening_date || x.date > upTo) continue
    if (x.from_id === a.id) b -= x.amount
    if (x.to_id === a.id) b += x.to_amount
  }
  return b
}

/** Types de comptes comptés comme « investi ». */
export const INVESTED: Account['type'][] = ['pea', 'titres', 'assurance_vie']

/** Trois familles d'avoirs : disponible (courant, espèces…), épargné (livrets), investi (PEA, titres, assurance-vie). */
export type Bucket = 'dispo' | 'epargne' | 'investi'
export const BUCKETS: [Bucket, string][] = [['dispo', 'Disponible'], ['epargne', 'Épargné'], ['investi', 'Investi']]
export const bucketOf = (t: Account['type']): Bucket => (t === 'epargne' ? 'epargne' : INVESTED.includes(t) ? 'investi' : 'dispo')
export type Totals = Record<Bucket, number>
export const ZERO_TOTALS = (): Totals => ({ dispo: 0, epargne: 0, investi: 0 })
export const sumTotals = (t: Totals) => t.dispo + t.epargne + t.investi

/** Banque d'un compte : celle saisie, sinon devinée d'après le nom (ex : « Livret A Boursorama »). */
export const bankOf = (a: Pick<Account, 'name' | 'bank'>) => a.bank?.trim() || guessBroker(a.name)?.short || ''

/** Total par devise (à appeler sur une liste déjà filtrée : dépenses OU revenus). */
export function sumByCurrency(list: Transaction[], accById: Map<string, Account>) {
  const m = new Map<string, number>()
  for (const t of list) {
    const cur = accById.get(t.account_id)?.currency ?? 'EUR'
    m.set(cur, (m.get(cur) ?? 0) + t.amount)
  }
  return [...m.entries()]
}

/* ---------- voyages ---------- */

/** Voyage en cours à une date (le plus récent si plusieurs se chevauchent). */
/** Nombre de jours entre aujourd'hui et une date 'YYYY-MM-DD' (négatif si passée). */
export function daysUntil(date: string, from = today()) {
  const ms = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10))
  return Math.round((ms(date) - ms(from)) / 86_400_000)
}

/** Garanties qui se terminent dans les `days` prochains jours (rappel à l'ouverture de l'appli). */
export const warrantiesEndingSoon = (list: Warranty[], days = 30) =>
  list.filter((w) => { const n = daysUntil(w.end); return n >= 0 && n <= days })

export const activeTrip = (trips: Trip[], on = today()) => trips.find((t) => t.start <= on && on <= t.end) ?? null

/** Nombre de jours d'un voyage, bornes incluses. */
export function tripDays(t: Pick<Trip, 'start' | 'end'>) {
  const d = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10))
  return Math.round((d(t.end) - d(t.start)) / 86_400_000) + 1
}

/** Une dépense de voyage : rattachée à un voyage, ou classée dans une catégorie de voyage. */
export const isTripTx = (t: Transaction, catById: Map<string, Category>) => !!t.trip_id || !!catById.get(t.category_id)?.trip

/** Montant en devise étrangère, ex : « 2 000 JPY » (sans planter si le code devise est inconnu). */
export function fmtFx(cents: number, currency: string) {
  try {
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency, currencyDisplay: 'code' }).format(cents / 100)
  } catch {
    return `${(cents / 100).toLocaleString('fr-FR')} ${currency}`
  }
}

/** Libellé d'une récurrence (les virements n'ont pas de catégorie). */
export function recLabel(r: Recurring, accById: Map<string, Account>, catById: Map<string, Category>) {
  if (r.kind === 'virement') return r.note || `${accById.get(r.account_id)?.name ?? '?'} → ${accById.get(r.to_account_id ?? '')?.name ?? '?'}`
  return r.note || catById.get(r.category_id)?.name || '?'
}
