import { useMemo, useState } from 'react'
import { monthLabel, shiftMonth, today, type Data } from '../../data/data'
import { avgSpent, history, monthBudget, type Ctx } from '../../core/budget'
import { Card, cls, Icon, LEVEL, Money, Row, Sheet } from '../../components/ui'
import BudgetForm from './BudgetForm'
import HistoryChart from './HistoryChart'
import Goals from './Goals'

const LABEL = { ok: '', warn: 'Limite proche', over: 'Dépassé' }

export default function Budgets({ d }: { d: Data }) {
  const on = today()
  const [month, setMonth] = useState(on.slice(0, 7))
  const [sel, setSel] = useState<string | null>(null)
  const [editing, setEditing] = useState<{ catId: string | null } | null>(null)
  const [view, setView] = useState<'budgets' | 'objectifs'>('budgets')

  const curs = useMemo(() => [...new Set([...d.accounts.map((a) => a.currency), ...d.budgets.map((b) => b.currency)])], [d.accounts, d.budgets])
  const cur = sel && curs.includes(sel) ? sel : curs[0] ?? 'EUR'

  const ctx: Ctx = useMemo(
    () => ({ cats: d.cats, txs: d.txs, accById: d.accById, budgets: d.budgets, recurrings: d.recurrings, month, on }),
    [d.cats, d.txs, d.accById, d.budgets, d.recurrings, month, on],
  )
  const mb = useMemo(() => monthBudget(ctx, cur), [ctx, cur])
  const hist = useMemo(() => history(ctx, cur, 6), [ctx, cur])
  const alerts = [
    ...(mb.global !== null && mb.level && mb.level !== 'ok' ? [{ name: 'Budget global', level: mb.level, over: mb.spent - mb.global }] : []),
    ...mb.lines.filter((l) => l.budget && l.level && l.level !== 'ok')
      .map((l) => ({ name: d.catById.get(l.catId)?.name ?? '?', level: l.level!, over: l.spent - l.budget! })),
  ]
  const hasAnyBudget = d.budgets.some((b) => b.currency === cur && b.amount > 0)

  if (d.accounts.length === 0) return <Card className="text-center text-muted">Crée d’abord un compte dans « Plus ».</Card>

  const lv = mb.level ?? 'ok'
  const editName = editing?.catId ? d.catById.get(editing.catId)?.name ?? '' : 'Budget global'

  return (
    <div className="space-y-4">
      <div className="flex rounded-xl bg-card2 p-1">
        {([['budgets', 'Budgets'], ['objectifs', 'Objectifs d’épargne']] as const).map(([k, label]) => (
          <button key={k} type="button" onClick={() => setView(k)}
            className={`flex-1 rounded-lg py-2 text-sm font-medium ${view === k ? 'bg-accent text-bg' : 'text-muted'}`}>{label}</button>
        ))}
      </div>

      {view === 'objectifs' ? <Goals d={d} /> : <>
      {/* Mois + devise */}
      <div className="flex items-center justify-between rounded-2xl bg-card p-2">
        <button className="p-2 text-muted" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Mois précédent"><Icon name="left" /></button>
        <div className="font-medium capitalize">{monthLabel(month)}</div>
        <button className="p-2 text-muted" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Mois suivant"><Icon name="right" /></button>
      </div>
      {curs.length > 1 && (
        <div className="flex gap-2">{curs.map((c) => <button key={c} className={cls.chip(c === cur)} onClick={() => setSel(c)}>{c}</button>)}</div>
      )}

      {/* Budget global */}
      {mb.global === null ? (
        <Card className="py-8 text-center">
          <p className="mb-1 text-lg font-medium">Fixe ton budget du mois</p>
          <p className="mb-4 text-sm text-muted">
            Un budget global, des budgets par catégorie, ou les deux. Tu verras ce qu’il te reste, ce que tu peux dépenser par jour, et tu seras alerté en cas de dépassement.
          </p>
          <button className={cls.primary} onClick={() => setEditing({ catId: null })}>Définir un budget global</button>
        </Card>
      ) : (
        <Card>
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted">{mb.implicit ? 'Budget du mois (somme des catégories)' : 'Budget du mois'}</p>
            <div className="flex items-center gap-2">
              {lv !== 'ok' && <span className={`text-xs ${LEVEL[lv].text}`}>{LABEL[lv]}</span>}
              <button className="p-1 text-muted" onClick={() => setEditing({ catId: null })} aria-label="Modifier le budget global"><Icon name="sliders" className="h-5 w-5" /></button>
            </div>
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <Money cents={Math.abs(mb.remaining!)} currency={cur} className={`text-4xl font-semibold ${lv === 'over' ? 'text-neg' : ''}`} />
            <span className="text-sm text-muted">{mb.remaining! >= 0 ? 'restants' : 'de dépassement'}</span>
          </div>
          <div className="mt-3 h-2 rounded-full bg-card2">
            <div className={`h-2 rounded-full ${LEVEL[lv].bar}`} style={{ width: `${Math.min(100, (mb.ratio ?? 0) * 100)}%` }} />
          </div>
          <p className="mt-2 text-sm text-muted">
            <Money cents={mb.spent} currency={cur} /> dépensés sur <Money cents={mb.global} currency={cur} /> · {Math.round((mb.ratio ?? 0) * 100)} %
          </p>

          {mb.isCurrent && (
            <div className="mt-3 border-t border-white/5 pt-2">
              {mb.upcoming > 0 && <Row label="Dépenses récurrentes à venir"><Money cents={mb.upcoming} currency={cur} tone="expense" /></Row>}
              <Row label={`Disponible par jour (${mb.daysLeft} j restants)`}>
                <Money cents={mb.daily ?? 0} currency={cur} className="font-semibold" />
              </Row>
              {mb.projected !== null && (
                <Row label="Projection fin de mois">
                  <Money cents={mb.projected} currency={cur} className={mb.projected > mb.global ? 'text-neg' : ''} />
                </Row>
              )}
              {mb.available !== null && mb.available <= 0 && (
                <p className="mt-1 text-xs text-neg">Il ne reste plus rien de disponible une fois les récurrences à venir déduites.</p>
              )}
            </div>
          )}
          {mb.implicit && <p className="mt-2 text-xs text-muted">Définis un budget global (⚙) pour remplacer cette somme.</p>}
        </Card>
      )}

      {/* Alertes */}
      {alerts.length > 0 && (
        <Card>
          <p className="mb-2 text-sm text-muted">Alertes</p>
          <div className="space-y-1.5">
            {alerts.map((a) => (
              <div key={a.name} className="flex items-center justify-between text-sm">
                <span>{a.name}</span>
                <span className={LEVEL[a.level].text}>
                  {a.level === 'over' ? <>dépassé de <Money cents={a.over} currency={cur} /></> : 'limite proche'}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Catégories */}
      <Card className="divide-y divide-white/5 !py-1">
        {mb.lines.map((l) => {
          const cat = d.catById.get(l.catId)
          const lvl = l.level ?? 'ok'
          return (
            <button key={l.catId} onClick={() => setEditing({ catId: l.catId })} className="block w-full py-3 text-left">
              <div className="flex items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: cat?.color }} />
                  <span className="truncate">{cat?.name}</span>
                </span>
                <span className="shrink-0 text-sm">
                  {l.budget ? (
                    <><Money cents={l.spent} currency={cur} /><span className="text-muted"> / <Money cents={l.budget} currency={cur} /></span></>
                  ) : l.spent > 0 ? (
                    <Money cents={l.spent} currency={cur} className="text-muted" />
                  ) : (
                    <span className="text-xs text-muted">Définir un budget</span>
                  )}
                </span>
              </div>
              {l.budget && (
                <>
                  <div className="mt-2 h-1.5 rounded-full bg-card2">
                    <div className={`h-1.5 rounded-full ${LEVEL[lvl].bar}`} style={{ width: `${Math.min(100, (l.ratio ?? 0) * 100)}%` }} />
                  </div>
                  <div className="mt-1 flex justify-between text-xs">
                    <span className={LEVEL[lvl].text || 'text-muted'}>
                      {l.remaining! >= 0 ? 'Reste ' : 'Dépassé de '}<Money cents={Math.abs(l.remaining!)} currency={cur} />
                    </span>
                    <span className="text-muted">{Math.round((l.ratio ?? 0) * 100)} %</span>
                  </div>
                </>
              )}
            </button>
          )
        })}
      </Card>

      {/* Historique */}
      {(hasAnyBudget || hist.some((h) => h.spent > 0)) && (
        <Card>
          <p className="mb-2 text-sm text-muted">6 derniers mois · dépenses et budget</p>
          <HistoryChart data={hist} />
          <p className="mt-1 text-xs text-muted">Barres : dépenses (rouge si le budget est dépassé) · trait blanc : budget global.</p>
        </Card>
      )}

      {editing && (
        <Sheet title={editName} onClose={() => setEditing(null)}>
          <BudgetForm
            rows={d.budgets} catId={editing.catId} cur={cur} month={month}
            monthName={monthLabel(month)} avg={avgSpent(ctx, cur, editing.catId)} onClose={() => setEditing(null)}
          />
        </Sheet>
      )}
      </>}
    </div>
  )
}
