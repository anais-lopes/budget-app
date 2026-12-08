import { useMemo, useState } from 'react'
import type { Status, Transaction } from '../db'
import { fmtDay, monthLabel, shiftMonth, sumByCurrency, today, type Data } from '../data'
import { Card, cls, Icon, Money, STATUS, TxRow } from '../ui'

export default function Transactions({ d, onEdit }: { d: Data; onEdit: (t: Transaction) => void }) {
  const [month, setMonth] = useState(today().slice(0, 7))
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<'all' | Status>('all')

  const inMonth = useMemo(() => d.txs.filter((t) => t.date.startsWith(month)), [d.txs, month])
  const totals = useMemo(() => sumByCurrency(inMonth, d.accById), [inMonth, d.accById])

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = inMonth
      .filter((t) => status === 'all' || t.status === status)
      .filter((t) =>
        !needle ||
        `${t.note} ${d.catById.get(t.category_id)?.name ?? ''} ${d.accById.get(t.account_id)?.name ?? ''}`.toLowerCase().includes(needle),
      )
      .sort((a, b) => b.date.localeCompare(a.date) || b.updated_at - a.updated_at)
    const m = new Map<string, Transaction[]>()
    for (const t of list) {
      const g = m.get(t.date)
      if (g) g.push(t)
      else m.set(t.date, [t])
    }
    return [...m.entries()]
  }, [inMonth, q, status, d.catById, d.accById])

  return (
    <div className="space-y-4">
      {/* Sélecteur de mois */}
      <div className="flex items-center justify-between rounded-2xl bg-card p-2">
        <button className="p-2 text-muted" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Mois précédent">
          <Icon name="left" />
        </button>
        <div className="text-center">
          <div className="font-medium capitalize">{monthLabel(month)}</div>
          <div className="text-sm text-muted">
            {totals.length === 0 ? '—' : totals.map(([cur, t], i) => (
              <span key={cur}>{i > 0 && ' · '}<Money cents={t} currency={cur} tone="expense" /></span>
            ))}
          </div>
        </div>
        <button className="p-2 text-muted" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Mois suivant">
          <Icon name="right" />
        </button>
      </div>

      {/* Recherche + filtre */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
          <input className={`${cls.input} pl-10`} placeholder="Rechercher" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className={`${cls.input} !w-auto`} value={status} onChange={(e) => setStatus(e.target.value as 'all' | Status)}>
          <option value="all">Tous</option>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>

      {groups.length === 0 && <Card className="text-center text-muted">Aucune dépense.</Card>}
      {groups.map(([date, rows]) => (
        <div key={date}>
          <h3 className="mb-1 px-1 text-sm capitalize text-muted">{fmtDay(date)}</h3>
          <Card className="divide-y divide-white/5 !py-1">
            {rows.map((t) => <TxRow key={t.id} t={t} d={d} onClick={() => onEdit(t)} />)}
          </Card>
        </div>
      ))}
    </div>
  )
}
