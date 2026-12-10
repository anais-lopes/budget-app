import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { guessBroker } from './brokers'
import { db, type Account, type Budget, type Category, type Goal, type Recurring, type Transaction, type Transfer } from './db'

/* ---------- dates & montants ---------- */

const pad = (n: number) => String(n).padStart(2, '0')

/** Date LOCALE (et non UTC) au format YYYY-MM-DD. */
export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
export { toCents } from './calc' // accepte les calculs : "9+15", "12,5*2"…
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

  const loaded = acc !== undefined && cat !== undefined && tx !== undefined && rec !== undefined && bud !== undefined && trf !== undefined && gl !== undefined
  const accounts = acc ?? EMPTY
  const cats = cat ?? EMPTY
  const recurrings = rec ?? EMPTY
  const budgets = bud ?? EMPTY
  const transfers = trf ?? EMPTY
  const goals = gl ?? EMPTY

  // Ignore les dépenses dont le compte a été supprimé
  const txs = useMemo(() => {
    const ids = new Set(accounts.map((a) => a.id))
    return (tx ?? EMPTY).filter((t) => ids.has(t.account_id))
  }, [accounts, tx])

  const accById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts])
  const catById = useMemo(() => new Map(cats.map((c) => [c.id, c])), [cats])
  const colorOf = (id: string) => catById.get(id)?.color ?? '#5E7FA8'

  return { loaded, accounts, cats, txs, recurrings, budgets, transfers, goals, accById, catById, colorOf }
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

/** Libellé d'une récurrence (les virements n'ont pas de catégorie). */
export function recLabel(r: Recurring, accById: Map<string, Account>, catById: Map<string, Category>) {
  if (r.kind === 'virement') return r.note || `${accById.get(r.account_id)?.name ?? '?'} → ${accById.get(r.to_account_id ?? '')?.name ?? '?'}`
  return r.note || catById.get(r.category_id)?.name || '?'
}
