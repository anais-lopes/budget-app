import { useMemo, useState } from 'react'
import type { Recurring, Status, Transaction } from '../db'
import { fmtDay, isIncome, monthLabel, shiftMonth, sumByCurrency, today, type Data } from '../data'
import { Card, cls, Icon, Money, STATUS, TxRow } from '../ui'
import Recurrings from './Recurrings'

export default function Transactions({ d, onEdit, onEditRec, onNewRec }: {
  d: Data
  onEdit: (t: Transaction) => void
  onEditRec: (r: Recurring) => void
  onNewRec: () => void
}) {
  const [sub, setSub] = useState<'historique' | 'recurrentes'>('historique')
  const [month, setMonth] = useState(today().slice(0, 7))
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<'all' | Status>('all')
  const [kind, setKind] = useState<'all' | 'depense' | 'revenu'>('all')

  const inMonth = useMemo(() => d.txs.filter((t) => t.date.startsWith(month)), [d.txs, month])
  const { inc, exp, curs } = useMemo(() => {
    const inc = new Map(sumByCurrency(inMonth.filter(isIncome), d.accById))
    const exp = new Map(sumByCurrency(inMonth.filter((t) => !isIncome(t)), d.accById))
    return { inc, exp, curs: [...new Set([...inc.keys(), ...exp.keys()])] }
  }, [inMonth, d.accById])

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = inMonth
      .filter((t) => kind === 'all' || (kind === 'revenu') === isIncome(t))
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
  }, [inMonth, q, status, kind, d.catById, d.accById])

  return (
    <div className="space-y-4">
      <div className="flex rounded-xl bg-card p-1">
        {([['historique', 'Historique'], ['recurrentes', 'Récurrentes']] as const).map(([id, label]) => (
          <button key={id} onClick={() => setSub(id)}
            className={`flex-1 rounded-lg py-2 text-sm ${sub === id ? 'bg-card2 text-ink' : 'text-muted'}`}>{label}</button>
        ))}
      </div>

      {sub === 'recurrentes' ? (
        <Recurrings d={d} onEdit={onEditRec} onNew={onNewRec} />
      ) : (
        <>
          {/* Sélecteur de mois */}
          <div className="flex items-center justify-between rounded-2xl bg-card p-2">
            <button className="p-2 text-muted" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Mois précédent">
              <Icon name="left" />
            </button>
            <div className="text-center">
              <div className="font-medium capitalize">{monthLabel(month)}</div>
              <div className="text-sm">
                {curs.length === 0 ? <span className="text-muted">—</span> : curs.map((cur) => (
                  <div key={cur}>
                    <Money cents={inc.get(cur) ?? 0} currency={cur} tone="gain" />
                    <span className="text-muted"> · </span>
                    <Money cents={exp.get(cur) ?? 0} currency={cur} tone="expense" />
                  </div>
                ))}
              </div>
            </div>
            <button className="p-2 text-muted" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Mois suivant">
              <Icon name="right" />
            </button>
          </div>

          {/* Filtres */}
          <div className="flex gap-2">
            {([['all', 'Tout'], ['depense', 'Dépenses'], ['revenu', 'Revenus']] as const).map(([k, label]) => (
              <button key={k} className={cls.chip(kind === k)} onClick={() => setKind(k)}>{label}</button>
            ))}
          </div>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
              <input className={`${cls.input} pl-10`} placeholder="Rechercher" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <select className={`${cls.input} !w-auto`} value={status} onChange={(e) => setStatus(e.target.value as 'all' | Status)}>
              <option value="all">Tous statuts</option>
              {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>

          {groups.length === 0 && <Card className="text-center text-muted">Aucune opération.</Card>}
          {groups.map(([date, rows]) => (
            <div key={date}>
              <h3 className="mb-1 px-1 text-sm capitalize text-muted">{fmtDay(date)}</h3>
              <Card className="divide-y divide-white/5 !py-1">
                {rows.map((t) => <TxRow key={t.id} t={t} d={d} onClick={() => onEdit(t)} />)}
              </Card>
            </div>
          ))}
        </>
      )}
    </div>
  )
}
