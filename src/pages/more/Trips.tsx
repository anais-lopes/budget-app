import { useState } from 'react'
import { removeTrip, save, uid, type Transaction, type Trip } from '../../data/db'
import { fmtFx, fromCents, toCents, today, tripDays, type Data } from '../../data/data'
import { levelOf } from '../../core/budget'
import { Card, cls, LEVEL, Money, Sheet, TxRow } from '../../components/ui'

/* ---------- calculs ---------- */

const fmtDate = (s: string, year = false) =>
  new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) })
    .format(new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)))

export const tripRange = (t: Trip) => `${fmtDate(t.start, t.start.slice(0, 4) !== t.end.slice(0, 4))} → ${fmtDate(t.end, true)}`

export function tripStatus(t: Trip, on = today()) {
  if (on < t.start) return { label: 'À venir', cls: 'bg-card2 text-muted' }
  if (on > t.end) return { label: 'Terminé', cls: 'bg-card2 text-muted' }
  return { label: 'En cours', cls: 'bg-accent/20 text-accent' }
}

/** Jour courant du voyage (1 = premier jour), ou null hors des dates. */
export function tripDayNumber(t: Trip, on = today()) {
  if (on < t.start || on > t.end) return null
  return tripDays({ start: t.start, end: on })
}

/** Dépenses du voyage et totaux : par devise de compte, dans la devise du budget, par catégorie, par devise étrangère. */
export function tripTotals(t: Trip, d: Data) {
  const txs = d.txs.filter((x) => x.trip_id === t.id && x.kind === 'depense').sort((a, b) => b.date.localeCompare(a.date))
  const byCur = new Map<string, number>()
  const byCat = new Map<string, number>()
  const byFx = new Map<string, number>()
  let inBudgetCur = 0
  for (const x of txs) {
    const cur = d.accById.get(x.account_id)?.currency ?? 'EUR'
    byCur.set(cur, (byCur.get(cur) ?? 0) + x.amount)
    if (cur === t.currency) {
      inBudgetCur += x.amount
      byCat.set(x.category_id, (byCat.get(x.category_id) ?? 0) + x.amount)
    }
    if (x.fx_amount && x.fx_currency) byFx.set(x.fx_currency, (byFx.get(x.fx_currency) ?? 0) + x.fx_amount)
  }
  const cats = [...byCat.entries()].sort((a, b) => b[1] - a[1])
  return { txs, byCur: [...byCur.entries()], spent: inBudgetCur, cats, byFx: [...byFx.entries()] }
}

/** Barre de progression du budget d'un voyage. */
export function TripBudgetBar({ spent, budget, currency }: { spent: number; budget: number; currency: string }) {
  const level = levelOf(spent, budget)
  const remaining = budget - spent
  return (
    <div>
      <div className="h-2 overflow-hidden rounded-full bg-card2">
        <div className={`h-full rounded-full ${LEVEL[level].bar}`} style={{ width: `${Math.min(100, (spent / budget) * 100)}%` }} />
      </div>
      <div className="mt-1 flex justify-between text-xs text-muted">
        <span>Budget <Money cents={budget} currency={currency} /></span>
        <span className={LEVEL[level].text}>
          {remaining >= 0 ? <>Reste <Money cents={remaining} currency={currency} /></> : <>Dépassé de <Money cents={-remaining} currency={currency} /></>}
        </span>
      </div>
    </div>
  )
}

/* ---------- section « Voyages » (onglet Plus) ---------- */

export default function Trips({ d, onEdit }: { d: Data; onEdit: (t: Transaction) => void }) {
  const [form, setForm] = useState<{ trip: Trip | null } | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const open = openId ? d.tripById.get(openId) ?? null : null

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Voyages</h2>
        <button className="text-sm text-accent" onClick={() => setForm({ trip: null })}>+ Nouveau voyage</button>
      </div>

      {d.trips.length === 0 ? (
        <Card className="text-sm text-muted">
          Crée un voyage pour suivre ses dépenses à part, avec des catégories dédiées (transport, hébergement, nourriture…).
          Pendant le voyage, chaque nouvelle dépense y est rattachée automatiquement.
        </Card>
      ) : (
        d.trips.map((t) => {
          const { spent, byCur } = tripTotals(t, d)
          const st = tripStatus(t)
          return (
            <Card key={t.id} className="!p-0">
              <button className="w-full space-y-2 p-4 text-left" onClick={() => setOpenId(t.id)}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-semibold">✈ {t.name}</div>
                    <div className="text-xs text-muted">{tripRange(t)} · {tripDays(t)} jours</div>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${st.cls}`}>{st.label}</span>
                </div>
                <div className="flex flex-wrap gap-x-3 text-lg font-semibold">
                  {byCur.length === 0 ? <Money cents={0} currency={t.currency} /> : byCur.map(([cur, v]) => <Money key={cur} cents={v} currency={cur} />)}
                </div>
                {t.budget ? <TripBudgetBar spent={spent} budget={t.budget} currency={t.currency} /> : null}
              </button>
            </Card>
          )
        })
      )}

      {open && (
        <Sheet title={`✈ ${open.name}`} onClose={() => setOpenId(null)}>
          <TripDetail trip={open} d={d} onEdit={onEdit} onEditTrip={() => setForm({ trip: open })} />
        </Sheet>
      )}
      {form && (
        <Sheet title={form.trip ? 'Modifier le voyage' : 'Nouveau voyage'} onClose={() => setForm(null)}>
          <TripForm initial={form.trip} d={d} onClose={() => setForm(null)} onDeleted={() => { setForm(null); setOpenId(null) }} />
        </Sheet>
      )}
    </div>
  )
}

/* ---------- récap d'un voyage ---------- */

function TripDetail({ trip, d, onEdit, onEditTrip }: { trip: Trip; d: Data; onEdit: (t: Transaction) => void; onEditTrip: () => void }) {
  const { txs, byCur, spent, cats, byFx } = tripTotals(trip, d)
  const day = tripDayNumber(trip)
  const other = byCur.filter(([cur]) => cur !== trip.currency)

  return (
    <div className="space-y-4">
      <div className="text-sm text-muted">
        {tripRange(trip)} · {tripDays(trip)} jours{day ? ` · jour ${day}` : ''}
      </div>

      <Card className="space-y-3 bg-card2">
        <div>
          <p className="text-sm text-muted">Total dépensé</p>
          <Money cents={spent} currency={trip.currency} className="text-3xl font-semibold" />
          {other.map(([cur, v]) => <div key={cur} className="text-sm text-muted">+ <Money cents={v} currency={cur} /></div>)}
        </div>
        {trip.budget ? <TripBudgetBar spent={spent} budget={trip.budget} currency={trip.currency} /> : null}
        {byFx.length > 0 && (
          <p className="text-xs text-muted">Dont payé en devise : {byFx.map(([cur, v]) => fmtFx(v, cur)).join(' · ')}</p>
        )}
      </Card>

      {cats.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-semibold">Par catégorie</h3>
          <Card className="space-y-3 bg-card2">
            {cats.map(([catId, v]) => {
              const c = d.catById.get(catId)
              const pct = spent ? Math.round((v / spent) * 100) : 0
              return (
                <div key={catId}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c?.color ?? '#94A3B8' }} />
                      <span className="truncate">{c?.name ?? '?'}</span>
                    </span>
                    <span className="shrink-0"><Money cents={v} currency={trip.currency} /> <span className="text-muted">· {pct} %</span></span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-card">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, background: c?.color ?? '#94A3B8' }} />
                  </div>
                </div>
              )
            })}
          </Card>
        </div>
      )}

      <div>
        <h3 className="mb-2 text-sm font-semibold">Dépenses ({txs.length})</h3>
        {txs.length === 0 ? (
          <p className="text-sm text-muted">Aucune dépense pour l’instant. Pendant le voyage, le bouton + les y rattache automatiquement.</p>
        ) : (
          <Card className="divide-y divide-white/5 overflow-hidden bg-card2 !py-0">
            {txs.map((t) => <TxRow key={t.id} t={t} d={d} showDate hideTrip onClick={() => onEdit(t)} />)}
          </Card>
        )}
      </div>

      <button className={`${cls.ghost} w-full`} onClick={onEditTrip}>Modifier le voyage</button>
    </div>
  )
}

/* ---------- formulaire ---------- */

function TripForm({ initial, d, onClose, onDeleted }: { initial: Trip | null; d: Data; onClose: () => void; onDeleted: () => void }) {
  const [name, setName] = useState(initial?.name ?? '')
  const [start, setStart] = useState(initial?.start ?? today())
  const [end, setEnd] = useState(initial?.end ?? today())
  const [budget, setBudget] = useState(initial?.budget ? fromCents(initial.budget) : '')
  const [currency, setCurrency] = useState(initial?.currency ?? d.accounts.find((a) => a.type === 'courant')?.currency ?? 'EUR')
  const [local, setLocal] = useState(initial?.local_currency ?? '')
  const [error, setError] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)
  const count = initial ? d.txs.filter((t) => t.trip_id === initial.id).length : 0
  const currencies = [...new Set([currency, ...d.accounts.map((a) => a.currency)])]

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError('Donne un nom au voyage.')
    if (!start || !end || end < start) return setError('La date de fin doit être après la date de début.')
    const b = budget.trim() ? toCents(budget) : null
    if (budget.trim() && (!b || b <= 0)) return setError('Budget invalide.')
    const loc = local.trim().toUpperCase()
    if (loc && !/^[A-Z]{3}$/.test(loc)) return setError('Devise locale : 3 lettres, ex. JPY, USD, THB.')
    await save('trips', {
      id: initial?.id ?? uid(), updated_at: 0, deleted_at: null,
      name: name.trim(), start, end, budget: b, currency, local_currency: loc || null,
    })
    onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block"><span className={cls.label}>Nom</span>
        <input className={cls.input} value={name} autoFocus={!initial} placeholder="ex : Japon 2027" onChange={(e) => { setName(e.target.value); setError('') }} /></label>

      <div className="grid grid-cols-2 gap-3">
        <label><span className={cls.label}>Début</span>
          <input type="date" className={cls.input} value={start} onChange={(e) => { setStart(e.target.value); if (end < e.target.value) setEnd(e.target.value) }} /></label>
        <label><span className={cls.label}>Fin</span>
          <input type="date" className={cls.input} value={end} min={start} onChange={(e) => setEnd(e.target.value)} /></label>
      </div>

      <div className="grid grid-cols-[1fr_6rem] gap-2">
        <label><span className={cls.label}>Budget (facultatif)</span>
          <input className={cls.input} inputMode="decimal" placeholder="ex : 3000" value={budget} onChange={(e) => { setBudget(e.target.value); setError('') }} /></label>
        <label><span className={cls.label}>Devise</span>
          <select className={cls.input} value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
          </select></label>
      </div>

      <label className="block"><span className={cls.label}>Devise du pays (facultatif)</span>
        <input className={`${cls.input} uppercase`} maxLength={3} placeholder="ex : JPY" value={local} onChange={(e) => { setLocal(e.target.value.toUpperCase()); setError('') }} />
        <span className="mt-1 block text-xs text-muted">Préremplie quand tu ajoutes un « montant en devise » à une dépense.</span></label>

      {error && <p className="text-sm text-neg">{error}</p>}

      <div className="flex gap-2">
        <button className={`${cls.primary} flex-1`} type="submit">Enregistrer</button>
        {initial && !confirmDel && <button type="button" className={cls.danger} onClick={() => setConfirmDel(true)}>Supprimer</button>}
      </div>
      {initial && confirmDel && (
        <div className="space-y-3 rounded-xl bg-neg/10 p-3">
          <p className="text-sm">
            Supprimer « {initial.name} » ?{count > 0 ? ` Ses ${count} dépense(s) restent dans tes comptes, simplement détachées du voyage.` : ''}
          </p>
          <div className="flex gap-2">
            <button type="button" className={`${cls.danger} flex-1`} onClick={async () => { await removeTrip(initial); onDeleted() }}>Supprimer</button>
            <button type="button" className={`${cls.ghost} flex-1`} onClick={() => setConfirmDel(false)}>Annuler</button>
          </div>
        </div>
      )}
    </form>
  )
}
