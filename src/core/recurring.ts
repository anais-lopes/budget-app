/**
 * Opérations récurrentes.
 * Une récurrence est un MODÈLE ; à chaque échéance échue, une vraie transaction est créée.
 * L'identifiant de la transaction est déterministe (`<id récurrence>_<date>`) : régénérer ne crée jamais de doublon,
 * et une échéance supprimée à la main ne revient pas.
 */
import { db, save, type Frequency, type Recurring } from '../data/db'

export const FREQ: Record<Frequency, string> = {
  hebdo: 'Chaque semaine', mensuel: 'Chaque mois', trimestriel: 'Chaque trimestre', annuel: 'Chaque année',
}
const PER_MONTH: Record<Frequency, number> = { hebdo: 52 / 12, mensuel: 1, trimestriel: 1 / 3, annuel: 1 / 12 }

/** Équivalent mensuel d'une récurrence, en centimes. */
export const monthlyEquivalent = (r: Pick<Recurring, 'amount' | 'freq'>) => Math.round(r.amount * PER_MONTH[r.freq])

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`

/** n-ième échéance (n = 0 → date de départ). Le jour du mois est conservé (31 → 28/29 en février, puis de nouveau 31). */
export function occurrence(start: string, freq: Frequency, n: number): string {
  const y = +start.slice(0, 4), m = +start.slice(5, 7), d = +start.slice(8, 10)
  if (freq === 'hebdo') return iso(new Date(Date.UTC(y, m - 1, d + 7 * n)))
  const step = freq === 'mensuel' ? 1 : freq === 'trimestriel' ? 3 : 12
  const total = m - 1 + n * step
  const ny = y + Math.floor(total / 12)
  const nm = total % 12
  const dim = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate()
  return `${ny}-${pad(nm + 1)}-${pad(Math.min(d, dim))}`
}

type Sched = Pick<Recurring, 'start_date' | 'freq' | 'end_date'>
const LIMIT = 6000

/** Première échéance strictement après `after`, ou null si la récurrence est terminée. */
export function nextAfter(r: Sched, after: string): string | null {
  for (let n = 0; n < LIMIT; n++) {
    const d = occurrence(r.start_date, r.freq, n)
    if (r.end_date && d > r.end_date) return null
    if (d > after) return d
  }
  return null
}

/** Dernière échéance à la date `on` ou avant. */
export function lastOnOrBefore(start: string, freq: Frequency, on: string): string | null {
  let last: string | null = null
  for (let n = 0; n < LIMIT; n++) {
    const d = occurrence(start, freq, n)
    if (d > on) break
    last = d
  }
  return last
}

let running: Promise<void> | null = null

/** Crée les transactions de toutes les échéances arrivées à terme (rattrapage inclus). */
export function generateDue(on: string): Promise<void> {
  if (!running) running = run(on).finally(() => { running = null })
  return running
}

async function run(on: string) {
  const recs = await db.recurrings.filter((r) => !r.deleted_at && r.active).toArray()
  for (const r of recs) {
    const account = await db.accounts.get(r.account_id)
    if (!account || account.deleted_at) continue
    if (r.kind === 'virement') {
      const to = r.to_account_id ? await db.accounts.get(r.to_account_id) : null
      if (!to || to.deleted_at) continue
    }
    const stop = r.end_date && r.end_date < on ? r.end_date : on
    let latest = r.generated_until
    for (let n = 0; n < LIMIT; n++) {
      const date = occurrence(r.start_date, r.freq, n)
      if (date > stop) break
      if (r.generated_until && date <= r.generated_until) continue
      const id = `${r.id}_${date}`
      if (r.kind === 'virement') {
        if (!(await db.transfers.get(id))) {
          await save('transfers', {
            id, updated_at: 0, deleted_at: null, date, from_id: r.account_id, to_id: r.to_account_id ?? '',
            amount: r.amount, to_amount: r.to_amount ?? r.amount, note: r.note, recurring_id: r.id,
          })
        }
      } else if (!(await db.transactions.get(id))) {
        await save('transactions', {
          id, updated_at: 0, deleted_at: null, kind: r.kind, amount: r.amount, date,
          account_id: r.account_id, category_id: r.category_id, note: r.note, status: 'normal', recurring_id: r.id,
        })
      }
      latest = date
    }
    if (latest !== r.generated_until) await save('recurrings', { ...r, generated_until: latest })
  }
}
