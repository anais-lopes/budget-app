/**
 * Moteur de budgets — fonctions pures. Montants en CENTIMES.
 * Seules les DÉPENSES comptent (les revenus ne consomment pas de budget), par devise de compte.
 * Les dépenses de VOYAGE sont exclues : elles sont suivies dans leur voyage.
 */
import { save, uid, type Account, type Budget, type Category, type Recurring, type Transaction } from '../data/db'
import { shiftMonth } from '../data/data'
import { nextAfter } from './recurring'

export const WARN = 0.8 // « limite proche » à partir de 80 % du budget
export type Level = 'ok' | 'warn' | 'over'
export const levelOf = (spent: number, budget: number): Level => (spent > budget ? 'over' : spent >= budget * WARN ? 'warn' : 'ok')

export interface Ctx {
  cats: Category[]
  txs: Transaction[]
  accById: Map<string, Account>
  budgets: Budget[]
  recurrings: Recurring[]
  month: string // mois affiché 'YYYY-MM'
  on: string // aujourd'hui 'YYYY-MM-DD'
}

/** Budget applicable à un mois : la ligne la plus récente dont from_month <= mois. */
export function budgetFor(rows: Budget[], catId: string | null, cur: string, month: string): number | null {
  let best: Budget | null = null
  for (const r of rows) {
    if (r.category_id !== catId || r.currency !== cur || r.from_month > month) continue
    if (!best || r.from_month > best.from_month) best = r
  }
  return best && best.amount > 0 ? best.amount : null
}

export function spentIn(c: Pick<Ctx, 'txs' | 'accById' | 'cats'>, month: string, cur: string, catId?: string, variableOnly = false) {
  const tripCats = new Set(c.cats.filter((x) => x.trip).map((x) => x.id))
  let s = 0
  for (const t of c.txs) {
    if (t.kind === 'revenu' || !t.date.startsWith(month)) continue
    // Les dépenses de voyage ont leur propre suivi : elles ne consomment pas les budgets mensuels
    if (t.trip_id || tripCats.has(t.category_id)) continue
    if (c.accById.get(t.account_id)?.currency !== cur) continue
    if (catId && t.category_id !== catId) continue
    if (variableOnly && t.recurring_id) continue
    s += t.amount
  }
  return s
}

const expenseCats = (cats: Category[]) => cats.filter((x) => (x.kind ?? 'depense') === 'depense' && !x.trip)

/** Budget global du mois : explicite, ou à défaut la somme des budgets par catégorie. */
export function globalFor(c: Ctx, cur: string, month: string) {
  const explicit = budgetFor(c.budgets, null, cur, month)
  const sum = expenseCats(c.cats).reduce((s, x) => s + (budgetFor(c.budgets, x.id, cur, month) ?? 0), 0)
  return explicit !== null
    ? { global: explicit, implicit: false, catSum: sum }
    : { global: sum > 0 ? sum : null, implicit: sum > 0, catSum: sum }
}

export interface Line {
  catId: string
  budget: number | null
  spent: number
  ratio: number | null
  level: Level | null
  remaining: number | null
}

export interface MonthBudget {
  cur: string
  month: string
  spent: number
  global: number | null
  implicit: boolean
  catSum: number
  remaining: number | null
  ratio: number | null
  level: Level | null
  lines: Line[]
  isCurrent: boolean
  upcoming: number // dépenses récurrentes encore à venir ce mois-ci
  daysLeft: number // jours restants, aujourd'hui inclus
  available: number | null // reste - récurrences à venir
  daily: number | null // disponible par jour (0 si épuisé)
  projected: number | null // projection de fin de mois
}

const daysIn = (month: string) => new Date(+month.slice(0, 4), +month.slice(5, 7), 0).getDate()

/** Somme des dépenses récurrentes actives dont l'échéance tombe après aujourd'hui et avant la fin du mois. */
function upcomingRecurring(c: Ctx, cur: string): number {
  const end = `${c.month}-${String(daysIn(c.month)).padStart(2, '0')}`
  let sum = 0
  for (const r of c.recurrings) {
    if (!r.active || r.kind !== 'depense' || c.accById.get(r.account_id)?.currency !== cur) continue
    for (let d = nextAfter(r, c.on), i = 0; d && d <= end && i < 40; d = nextAfter(r, d), i++) sum += r.amount
  }
  return sum
}

export function monthBudget(c: Ctx, cur: string): MonthBudget {
  const { global, implicit, catSum } = globalFor(c, cur, c.month)
  const spent = spentIn(c, c.month, cur)

  const lines: Line[] = expenseCats(c.cats).map((cat) => {
    const budget = budgetFor(c.budgets, cat.id, cur, c.month)
    const s = spentIn(c, c.month, cur, cat.id)
    return {
      catId: cat.id, budget, spent: s,
      ratio: budget ? s / budget : null,
      level: budget ? levelOf(s, budget) : null,
      remaining: budget ? budget - s : null,
    }
  })
  // Budgétées d'abord (les plus consommées en tête), puis les autres par dépense décroissante
  lines.sort((a, b) => (a.budget ? 0 : 1) - (b.budget ? 0 : 1) || (b.ratio ?? 0) - (a.ratio ?? 0) || b.spent - a.spent)

  const isCurrent = c.month === c.on.slice(0, 7)
  const days = daysIn(c.month)
  const day = +c.on.slice(8, 10)
  const daysLeft = isCurrent ? days - day + 1 : 0
  const remaining = global !== null ? global - spent : null
  const upcoming = isCurrent ? upcomingRecurring(c, cur) : 0
  const available = isCurrent && remaining !== null ? remaining - upcoming : null
  // Projection : dépensé + récurrences à venir + rythme des dépenses variables (hors récurrences) sur les jours restants
  const variable = isCurrent ? spentIn(c, c.month, cur, undefined, true) : 0
  const projected = isCurrent ? Math.round(spent + upcoming + (variable / Math.max(1, day)) * (daysLeft - 1)) : null

  return {
    cur, month: c.month, spent, global, implicit, catSum, remaining,
    ratio: global ? spent / global : null,
    level: global ? levelOf(spent, global) : null,
    lines, isCurrent, upcoming, daysLeft, available,
    daily: available !== null && daysLeft > 0 ? Math.max(0, Math.round(available / daysLeft)) : null,
    projected,
  }
}

/** Moyenne des dépenses sur les `n` mois précédents (aide à fixer un budget réaliste). */
export function avgSpent(c: Ctx, cur: string, catId: string | null, n = 3) {
  let s = 0
  for (let i = 1; i <= n; i++) s += spentIn(c, shiftMonth(c.month, -i), cur, catId ?? undefined)
  return Math.round(s / n)
}

/** Dépenses vs budget global sur les n derniers mois (le mois affiché est le dernier). */
export function history(c: Ctx, cur: string, n = 6) {
  return Array.from({ length: n }, (_, k) => {
    const month = shiftMonth(c.month, k - (n - 1))
    return { month, spent: spentIn(c, month, cur), budget: globalFor(c, cur, month).global }
  })
}

export interface Alert { cur: string; catId: string | null; level: 'warn' | 'over'; spent: number; budget: number }

/** Alertes du mois affiché, toutes devises budgétées confondues. */
export function allAlerts(c: Ctx): Alert[] {
  const out: Alert[] = []
  for (const cur of new Set(c.budgets.map((b) => b.currency))) {
    const mb = monthBudget(c, cur)
    if (mb.global !== null && mb.level && mb.level !== 'ok') out.push({ cur, catId: null, level: mb.level, spent: mb.spent, budget: mb.global })
    for (const l of mb.lines) if (l.budget && l.level && l.level !== 'ok') out.push({ cur, catId: l.catId, level: l.level, spent: l.spent, budget: l.budget })
  }
  return out
}

/** Enregistre (ou retire, avec amount = 0) un budget à partir d'un mois, sans toucher à l'historique antérieur. */
export async function saveBudget(rows: Budget[], p: { catId: string | null; cur: string; month: string; amount: number }) {
  const same = rows.find((r) => r.category_id === p.catId && r.currency === p.cur && r.from_month === p.month)
  const hasEarlier = rows.some((r) => r.category_id === p.catId && r.currency === p.cur && r.from_month < p.month)
  const row: Budget = same ?? { id: uid(), updated_at: 0, deleted_at: null, category_id: p.catId, currency: p.cur, amount: 0, from_month: p.month }
  if (p.amount > 0) return save('budgets', { ...row, amount: p.amount })
  if (same && !hasEarlier) return save('budgets', { ...same, deleted_at: Date.now() }) // rien avant : on supprime simplement
  if (hasEarlier) return save('budgets', { ...row, amount: 0 }) // un budget existait avant : 0 = « arrêté à partir de ce mois »
}
