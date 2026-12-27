import { useMemo } from 'react'
import type { Transaction } from '../../data/db'
import {
  activeTrip, balanceOf, daysUntil, bankOf, bucketOf, BUCKETS, isIncome, monthLabel, shiftMonth, sumByCurrency, sumTotals, today, tripDays, warrantiesEndingSoon, ZERO_TOTALS,
  type Data, type Totals,
} from '../../data/data'
import type { PeaData } from '../../data/peaData'
import { summarize } from '../../core/pea'
import { getBroker, guessBroker } from '../../core/brokers'
import { Card, Money, STATUS, BADGE, type Tab } from '../../components/ui'
import { TripBudgetBar, tripDayNumber, tripTotals } from '../more/Trips'

type ByCur = Map<string, Totals>
interface Line { id: string; name: string; cur: string; cents: number }
interface BankGroup { key: string; label: string; color?: string; byCur: ByCur; hasAccounts: boolean; lines: Line[] }

function add(m: ByCur, cur: string, bucket: keyof Totals, cents: number) {
  const t = m.get(cur) ?? ZERO_TOTALS()
  t[bucket] += cents
  m.set(cur, t)
}

export default function Home({ d, p, goTo }: { d: Data; p: PeaData; onEdit?: (t: Transaction) => void; goTo: (t: Tab) => void }) {
  const { accounts, txs, accById } = d
  const month = today().slice(0, 7)
  const prev = shiftMonth(month, -1)
  const soon = warrantiesEndingSoon(d.warranties)
  const openWarranties = () => {
    goTo('plus')
    window.setTimeout(() => document.getElementById('garanties')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }

  /* ---------- avoirs : par banque, puis total ---------- */
  const banks = useMemo(() => {
    const m = new Map<string, BankGroup>()
    const group = (label: string) => {
      const key = label.toLowerCase()
      const g: BankGroup = m.get(key) ?? { key, label, byCur: new Map(), hasAccounts: false, lines: [] }
      m.set(key, g)
      return g
    }
    for (const a of accounts) {
      const g = group(bankOf(a))
      const bal = balanceOf(a, txs, d.transfers)
      g.hasAccounts = true
      g.color ??= a.color
      g.lines.push({ id: a.id, name: a.name, cur: a.currency, cents: bal })
      add(g.byCur, a.currency, bucketOf(a.type), bal)
    }
    for (const plan of p.plans) {
      const label = getBroker(plan.broker)?.short || guessBroker(plan.name)?.short || ''
      const value = summarize(plan, p.ops, p.assets).totalValue
      const g = group(label)
      g.lines.push({ id: plan.id, name: plan.name, cur: 'EUR', cents: value })
      add(g.byCur, 'EUR', 'investi', value)
    }
    // banques par ordre alphabétique, comptes sans banque à la fin
    return [...m.values()].sort((x, y) => (x.label === '' ? 1 : y.label === '' ? -1 : x.label.localeCompare(y.label, 'fr')))
  }, [accounts, txs, d.transfers, p.plans, p.ops, p.assets])

  const total = useMemo(() => {
    const m: ByCur = new Map()
    for (const g of banks) for (const [cur, t] of g.byCur) for (const [b] of BUCKETS) add(m, cur, b, t[b])
    return [...m.entries()]
  }, [banks])

  /* ---------- ce mois-ci ---------- */
  const monthTxs = useMemo(() => txs.filter((t) => t.date.startsWith(month)), [txs, month])
  const exp = useMemo(() => new Map(sumByCurrency(monthTxs.filter((t) => !isIncome(t)), accById)), [monthTxs, accById])
  const inc = useMemo(() => new Map(sumByCurrency(monthTxs.filter(isIncome), accById)), [monthTxs, accById])
  const prevExp = useMemo(
    () => new Map(sumByCurrency(txs.filter((t) => !isIncome(t) && t.date.startsWith(prev)), accById)),
    [txs, prev, accById],
  )
  const curs = [...new Set([...inc.keys(), ...exp.keys()])]

  /* ---------- voyage en cours ---------- */
  const trip = activeTrip(d.trips)
  const tripNow = useMemo(() => (trip ? tripTotals(trip, d) : null), [trip, d])

  const todo = (['a_verifier', 'a_rembourser', 'remboursement_attendu'] as const)
    .map((s) => ({ s, n: txs.filter((t) => t.status === s).length }))
    .filter((x) => x.n > 0)

  if (accounts.length === 0 && p.plans.length === 0)
    return (
      <Card className="py-10 text-center">
        <p className="mb-1 text-lg font-medium">Bienvenue 👋</p>
        <p className="mb-4 text-muted">Commence par créer ton premier compte.</p>
        <button className="rounded-xl bg-accent px-4 py-3 font-medium text-bg" onClick={() => goTo('plus')}>
          Créer un compte
        </button>
      </Card>
    )

  return (
    <div className="space-y-4">
      {/* Voyage en cours (n'apparaît que pendant un voyage) */}
      {trip && tripNow && (
        <button className="block w-full text-left" onClick={() => goTo('plus')}>
          <Card className="space-y-2 ring-1 ring-accent/40">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate font-semibold">✈ {trip.name}</span>
              <span className="shrink-0 text-muted">Jour {tripDayNumber(trip)} / {tripDays(trip)}</span>
            </div>
            {/* un total par devise de compte : aucune dépense n'est ignorée si le compte n'est pas dans la devise du voyage */}
            <div className="flex flex-wrap gap-x-3 text-2xl font-semibold">
              {tripNow.byCur.length === 0
                ? <Money cents={0} currency={trip.currency} />
                : tripNow.byCur.map(([cur, v]) => <Money key={cur} cents={v} currency={cur} />)}
            </div>
            {trip.budget ? <TripBudgetBar spent={tripNow.spent} budget={trip.budget} currency={trip.currency} /> : null}
          </Card>
        </button>
      )}

      {/* Total des avoirs */}
      <Card className="bg-gradient-to-br from-brand to-card">
        <p className="text-sm text-muted">Total des avoirs</p>
        {total.map(([cur, t]) => (
          <div key={cur} className="mt-1">
            <Money cents={sumTotals(t)} currency={cur} total className="text-4xl font-semibold" />
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {BUCKETS.filter(([b]) => t[b] !== 0).map(([b, label]) => (
                <span key={b}><span className="text-muted">{label} </span><Money cents={t[b]} currency={cur} total /></span>
              ))}
            </div>
          </div>
        ))}
      </Card>

      {/* Une bulle par banque : total en gros, détail des comptes en petit */}
      <div className="grid grid-cols-2 gap-3">
        {banks.map((g, i) => {
          const colored = !!g.color
          const wide = banks.length % 2 === 1 && i === banks.length - 1
          return (
            <button key={g.key} onClick={() => goTo(g.hasAccounts ? 'plus' : 'investir')}
              className={`flex flex-col justify-start rounded-3xl p-4 text-left active:opacity-80 ${wide ? 'col-span-2' : ''} ${colored ? 'text-white' : 'bg-card'}`}
              style={colored ? { background: g.color } : undefined}>
              <p className={`truncate text-sm font-semibold ${colored ? 'text-white/90' : 'text-muted'}`}>{g.label || 'Autres comptes'}</p>
              {[...g.byCur.entries()].map(([cur, t]) => {
                const lines = g.lines.filter((l) => l.cur === cur)
                return (
                  <div key={cur} className="mt-1">
                    <Money cents={sumTotals(t)} currency={cur} className="block text-xl font-semibold" />
                    {lines.length > 1 && (
                      <div className={`mt-1.5 space-y-0.5 text-xs ${colored ? 'text-white/75' : 'text-muted'}`}>
                        {lines.map((l) => (
                          <div key={l.id} className="flex justify-between gap-2">
                            <span className="truncate">{l.name}</span>
                            <Money cents={l.cents} currency={cur} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </button>
          )
        })}
      </div>

      {/* Ce mois-ci */}
      <Card>
        <p className="text-sm capitalize text-muted">Ce mois-ci · {monthLabel(month)}</p>
        {curs.length === 0 && <p className="mt-1 text-muted">Aucune opération ce mois-ci.</p>}
        {curs.map((cur) => {
          const i = inc.get(cur) ?? 0
          const e = exp.get(cur) ?? 0
          const before = prevExp.get(cur)
          const pct = before ? Math.round(((e - before) / before) * 100) : null
          return (
            <div key={cur} className="mt-2">
              <div className="grid grid-cols-3 gap-2">
                <div><span className="text-xs text-muted">Revenus</span><br /><Money cents={i} currency={cur} tone="gain" className="font-semibold" /></div>
                <div><span className="text-xs text-muted">Dépenses</span><br /><Money cents={e} currency={cur} tone="expense" className="font-semibold" /></div>
                <div><span className="text-xs text-muted">Solde</span><br /><Money cents={i - e} currency={cur} tone="gain" className="font-semibold" /></div>
              </div>
              {pct !== null && (
                <p className={`mt-1 text-xs ${pct > 0 ? 'text-neg' : pct < 0 ? 'text-pos' : 'text-muted'}`}>
                  Dépenses {pct > 0 ? '+' : ''}{pct} % vs mois précédent
                </p>
              )}
            </div>
          )
        })}
      </Card>

      {/* Rappel : garanties qui se terminent dans les 30 jours */}
      {soon.length > 0 && (
        <button className="flex w-full items-center gap-3 rounded-2xl bg-interest/15 p-4 text-left active:opacity-80" onClick={openWarranties}>
          <span className="text-xl" aria-hidden="true">🧾</span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-interest">
              {soon.length > 1 ? `${soon.length} garanties se terminent bientôt` : 'Une garantie se termine bientôt'}
            </span>
            <span className="block truncate text-xs text-muted">
              {soon.slice(0, 3).map((w) => { const n = daysUntil(w.end); return `${w.name} (${n === 0 ? 'aujourd’hui' : `${n} j`})` }).join(' · ')}
            </span>
          </span>
          <span className="text-muted" aria-hidden="true">›</span>
        </button>
      )}

      {/* À traiter (seulement s'il y a quelque chose) */}
      {todo.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {todo.map(({ s, n }) => (
            <button key={s} onClick={() => goTo('transactions')} className={`rounded-full px-3 py-1.5 text-sm ${BADGE[s]}`}>
              {n} · {STATUS[s]}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
