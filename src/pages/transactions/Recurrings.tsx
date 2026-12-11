import { useMemo } from 'react'
import type { Recurring } from '../../data/db'
import { fmtDay, today, type Data } from '../../data/data'
import { FREQ, monthlyEquivalent, nextAfter } from '../../core/recurring'
import { Card, Money } from '../../components/ui'

export default function Recurrings({ d, onEdit, onNew }: { d: Data; onEdit: (r: Recurring) => void; onNew: () => void }) {
  const on = today()

  const rows = useMemo(
    () => d.recurrings
      .map((r) => ({ r, next: r.active ? nextAfter(r, on) : null }))
      .sort((a, b) => Number(b.r.active) - Number(a.r.active) || (a.next ?? '9999').localeCompare(b.next ?? '9999')),
    [d.recurrings, on],
  )

  const perMonth = useMemo(() => {
    const m = new Map<string, { inc: number; exp: number }>()
    for (const { r, next } of rows) {
      if (!r.active || !next) continue
      const cur = d.accById.get(r.account_id)?.currency ?? 'EUR'
      const e = m.get(cur) ?? { inc: 0, exp: 0 }
      if (r.kind === 'revenu') e.inc += monthlyEquivalent(r)
      else e.exp += monthlyEquivalent(r)
      m.set(cur, e)
    }
    return [...m.entries()]
  }, [rows, d.accById])

  return (
    <div className="space-y-4">
      <button className="w-full rounded-xl bg-accent px-4 py-3 font-medium text-bg active:opacity-80" onClick={onNew}>
        Nouvelle opération récurrente
      </button>

      {perMonth.length > 0 && (
        <Card>
          <p className="mb-2 text-sm text-muted">Par mois (estimation)</p>
          {perMonth.map(([cur, t]) => (
            <div key={cur} className="grid grid-cols-3 gap-2 text-sm">
              <div><span className="text-muted">Revenus</span><br /><Money cents={t.inc} currency={cur} tone="gain" className="font-semibold" /></div>
              <div><span className="text-muted">Dépenses</span><br /><Money cents={t.exp} currency={cur} tone="expense" className="font-semibold" /></div>
              <div><span className="text-muted">Solde</span><br /><Money cents={t.inc - t.exp} currency={cur} tone="gain" className="font-semibold" /></div>
            </div>
          ))}
        </Card>
      )}

      {rows.length === 0 && (
        <Card className="text-center text-muted">
          Aucune opération récurrente. Idéal pour un loyer, un salaire ou un abonnement.
        </Card>
      )}

      {rows.length > 0 && (
        <Card className="divide-y divide-white/5 !py-1">
          {rows.map(({ r, next }) => {
            const a = d.accById.get(r.account_id)
            const finished = r.active && !next
            return (
              <button key={r.id} onClick={() => onEdit(r)} className={`flex w-full items-center gap-3 py-3 text-left ${r.active && !finished ? '' : 'opacity-60'}`}>
                <span className="h-9 w-1 shrink-0 rounded-full" style={{ background: d.colorOf(r.category_id) }} />
                <div className="min-w-0 flex-1">
                  <div className="truncate">{r.note || d.catById.get(r.category_id)?.name || '?'}</div>
                  <div className="text-xs text-muted">
                    {FREQ[r.freq]} · {!r.active ? 'en pause' : finished ? 'terminée' : `prochaine : ${fmtDay(next!)}`}
                  </div>
                </div>
                <Money cents={r.amount} currency={a?.currency ?? 'EUR'} tone={r.kind === 'revenu' ? 'gain' : r.kind === 'virement' ? undefined : 'expense'} className={`font-medium ${r.kind === 'virement' ? 'text-transfer' : ''}`} />
              </button>
            )
          })}
        </Card>
      )}
    </div>
  )
}
