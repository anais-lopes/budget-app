import { useMemo } from 'react'
import type { Transaction } from '../db'
import { assetsByCurrency, fmtDay, isIncome, monthLabel, shiftMonth, sumByCurrency, today, type Data } from '../data'
import { nextAfter } from '../recurring'
import { monthBudget, type Ctx } from '../budget'
import type { PeaData } from '../peaData'
import { summarize, fmtPct } from '../pea'
import { Card, LEVEL, Money, STATUS, BADGE, TxRow, type Tab } from '../ui'

export default function Home({ d, p, onEdit, goTo }: { d: Data; p: PeaData; onEdit: (t: Transaction) => void; goTo: (t: Tab) => void }) {
  const { accounts, txs, accById, catById, colorOf } = d
  const month = today().slice(0, 7)
  const prev = shiftMonth(month, -1)

  const pea = useMemo(() => p.plans.map((pl) => summarize(pl, p.ops, p.assets)), [p.plans, p.ops, p.assets])
  const peaValue = pea.reduce((s, x) => s + x.totalValue, 0)
  const peaGain = pea.reduce((s, x) => s + x.globalGain, 0)
  const peaBase = pea.reduce((s, x) => s + x.netContributed, 0)

  const assets = useMemo(() => {
    const m = new Map(assetsByCurrency(accounts, txs, d.transfers))
    if (p.plans.length > 0) {
      const e = m.get('EUR') ?? { dispo: 0, investi: 0 }
      m.set('EUR', { ...e, investi: e.investi + peaValue })
    }
    return [...m.entries()]
  }, [accounts, txs, d.transfers, p.plans.length, peaValue])

  const monthTxs = useMemo(() => txs.filter((t) => t.date.startsWith(month)), [txs, month])
  const expMonth = useMemo(() => monthTxs.filter((t) => !isIncome(t)), [monthTxs])
  const exp = useMemo(() => new Map(sumByCurrency(expMonth, accById)), [expMonth, accById])
  const inc = useMemo(() => new Map(sumByCurrency(monthTxs.filter(isIncome), accById)), [monthTxs, accById])
  const prevExp = useMemo(
    () => new Map(sumByCurrency(txs.filter((t) => !isIncome(t) && t.date.startsWith(prev)), accById)),
    [txs, prev, accById],
  )
  const curs = [...new Set([...inc.keys(), ...exp.keys()])]

  const recap = useMemo(() => {
    const m = new Map<string, { catId: string; currency: string; total: number }>()
    for (const t of expMonth) {
      const currency = accById.get(t.account_id)?.currency ?? 'EUR'
      const k = `${t.category_id}|${currency}`
      const e = m.get(k) ?? { catId: t.category_id, currency, total: 0 }
      e.total += t.amount
      m.set(k, e)
    }
    return [...m.values()].sort((a, b) => b.total - a.total).slice(0, 5)
  }, [expMonth, accById])
  const max = Math.max(1, ...recap.map((r) => r.total))

  const budgetCtx: Ctx = useMemo(
    () => ({ cats: d.cats, txs, accById, budgets: d.budgets, recurrings: d.recurrings, month, on: today() }),
    [d.cats, txs, accById, d.budgets, d.recurrings, month],
  )
  const budgets = useMemo(
    () => [...new Set(d.budgets.map((b) => b.currency))].map((cur) => monthBudget(budgetCtx, cur)).filter((m) => m.global !== null),
    [d.budgets, budgetCtx],
  )

  const upcoming = useMemo(
    () => d.recurrings
      .filter((r) => r.active)
      .map((r) => ({ r, next: nextAfter(r, today()) }))
      .filter((x): x is { r: typeof x.r; next: string } => x.next !== null)
      .sort((a, b) => a.next.localeCompare(b.next))
      .slice(0, 3),
    [d.recurrings],
  )

  const todo = (['a_verifier', 'a_rembourser', 'remboursement_attendu'] as const)
    .map((s) => ({ s, n: txs.filter((t) => t.status === s).length }))
    .filter((x) => x.n > 0)

  const recent = useMemo(
    () => [...txs].sort((a, b) => b.date.localeCompare(a.date) || b.updated_at - a.updated_at).slice(0, 5),
    [txs],
  )

  if (accounts.length === 0)
    return (
      <Card className="py-10 text-center">
        <p className="mb-1 text-lg font-medium">Bienvenue 👋</p>
        <p className="mb-4 text-muted">Commence par créer ton premier compte.</p>
        <button className="rounded-xl bg-accent px-4 py-3 font-medium text-white" onClick={() => goTo('plus')}>
          Créer un compte
        </button>
      </Card>
    )

  return (
    <div className="space-y-4">
      {/* Avoirs */}
      <Card className="bg-gradient-to-br from-brand to-card">
        <p className="text-sm text-muted">Total des avoirs</p>
        {assets.map(([cur, t]) => (
          <div key={cur} className="mt-1">
            <Money cents={t.dispo + t.investi} currency={cur} className="text-4xl font-semibold" />
            <p className="mt-1 text-sm text-muted">
              Disponible <Money cents={t.dispo} currency={cur} /> · Investi <Money cents={t.investi} currency={cur} />
            </p>
          </div>
        ))}
      </Card>

      {/* PEA */}
      {p.plans.length > 0 && (
        <button className="block w-full text-left" onClick={() => goTo('investir')}>
          <Card className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted">PEA · plus-value globale</p>
              <Money cents={peaGain} tone="gain" className="text-xl font-semibold" />
              {peaBase > 0 && <span className="ml-2 text-sm text-muted">{fmtPct(peaGain / peaBase)}</span>}
            </div>
            <Money cents={peaValue} className="text-lg" />
          </Card>
        </button>
      )}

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
                <div><span className="text-xs text-muted">Revenus</span><br /><Money cents={i} currency={cur} tone="gain" className="text-lg font-semibold" /></div>
                <div><span className="text-xs text-muted">Dépenses</span><br /><Money cents={e} currency={cur} tone="expense" className="text-lg font-semibold" /></div>
                <div><span className="text-xs text-muted">Solde</span><br /><Money cents={i - e} currency={cur} tone="gain" className="text-lg font-semibold" /></div>
              </div>
              {pct !== null && (
                <p className={`mt-1 text-xs ${pct > 0 ? 'text-neg' : pct < 0 ? 'text-pos' : 'text-muted'}`}>
                  Dépenses {pct > 0 ? '+' : ''}{pct} % vs mois précédent
                </p>
              )}
            </div>
          )
        })}

        {recap.length > 0 && (
          <div className="mt-4 space-y-3">
            <p className="text-sm text-muted">Dépenses par catégorie</p>
            {recap.map((r) => (
              <div key={r.catId + r.currency}>
                <div className="mb-1 flex justify-between text-sm">
                  <span>{catById.get(r.catId)?.name ?? '?'}</span>
                  <Money cents={r.total} currency={r.currency} className="text-muted" />
                </div>
                <div className="h-1.5 rounded-full bg-card2">
                  <div className="h-1.5 rounded-full" style={{ width: `${(r.total / max) * 100}%`, background: colorOf(r.catId) }} />
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Budget du mois */}
      {budgets.map((m) => {
        const lv = m.level ?? 'ok'
        const flagged = m.lines.filter((l) => l.budget && l.level && l.level !== 'ok')
        return (
          <button key={m.cur} className="block w-full text-left" onClick={() => goTo('budgets')}>
            <Card>
              <div className="flex items-center justify-between">
                <p className="text-sm text-muted">Budget du mois</p>
                {lv !== 'ok' && <span className={`text-xs ${LEVEL[lv].text}`}>{lv === 'over' ? 'Dépassé' : 'Limite proche'}</span>}
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <Money cents={Math.abs(m.remaining!)} currency={m.cur} className={`text-2xl font-semibold ${lv === 'over' ? 'text-neg' : ''}`} />
                <span className="text-sm text-muted">{m.remaining! >= 0 ? 'restants' : 'de dépassement'}</span>
              </div>
              <div className="mt-2 h-1.5 rounded-full bg-card2">
                <div className={`h-1.5 rounded-full ${LEVEL[lv].bar}`} style={{ width: `${Math.min(100, (m.ratio ?? 0) * 100)}%` }} />
              </div>
              {m.daily !== null && <p className="mt-2 text-sm text-muted">≈ <Money cents={m.daily} currency={m.cur} className="text-ink" /> par jour pendant {m.daysLeft} jours</p>}
              {flagged.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {flagged.map((l) => (
                    <span key={l.catId} className={`rounded-full px-2.5 py-1 text-xs ${l.level === 'over' ? 'bg-neg/15 text-neg' : 'bg-amber-400/15 text-amber-300'}`}>
                      {catById.get(l.catId)?.name}
                    </span>
                  ))}
                </div>
              )}
            </Card>
          </button>
        )
      })}

      {/* Prochaines échéances */}
      {upcoming.length > 0 && (
        <Card>
          <p className="mb-1 text-sm text-muted">Prochaines échéances</p>
          <div className="divide-y divide-white/5">
            {upcoming.map(({ r, next }) => (
              <div key={r.id} className="flex items-center justify-between py-2.5">
                <div>
                  <div>{r.note || catById.get(r.category_id)?.name || '?'}</div>
                  <div className="text-xs text-muted">{fmtDay(next)}</div>
                </div>
                <Money cents={r.amount} currency={accById.get(r.account_id)?.currency ?? 'EUR'} tone={r.kind === 'revenu' ? 'gain' : 'expense'} />
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* À traiter */}
      {todo.length > 0 && (
        <Card>
          <p className="mb-2 text-sm text-muted">À traiter</p>
          <div className="flex flex-wrap gap-2">
            {todo.map(({ s, n }) => (
              <button key={s} onClick={() => goTo('transactions')} className={`rounded-full px-3 py-1.5 text-sm ${BADGE[s]}`}>
                {n} · {STATUS[s]}
              </button>
            ))}
          </div>
        </Card>
      )}

      {/* Récentes */}
      <Card>
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted">Dernières opérations</p>
          <button className="text-sm text-accent" onClick={() => goTo('transactions')}>Tout voir</button>
        </div>
        <div className="divide-y divide-white/5">
          {recent.length === 0 && <p className="py-3 text-muted">Rien pour l’instant. Appuie sur « + ».</p>}
          {recent.map((t) => <TxRow key={t.id} t={t} d={d} showDate onClick={() => onEdit(t)} />)}
        </div>
      </Card>
    </div>
  )
}
