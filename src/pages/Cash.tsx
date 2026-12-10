import { useState } from 'react'
import type { Transaction, Transfer } from '../db'
import { balanceOf, monthLabel, shiftMonth, today, type Data } from '../data'
import { Card, Icon, Money, Sheet, TransferRow, TxRow } from '../ui'
import ExpenseForm from '../ExpenseForm'
import TransferForm from '../TransferForm'

type Item = { kind: 'tx'; t: Transaction } | { kind: 'tr'; t: Transfer }
type Open = { type: 'new' } | { type: 'tx'; t: Transaction } | { type: 'tr'; t: Transfer } | null

/** Suivi de l'argent liquide : solde des comptes Espèces, retraits et dépenses du mois. */
export default function Cash({ d }: { d: Data }) {
  const [month, setMonth] = useState(today().slice(0, 7))
  const [open, setOpen] = useState<Open>(null)
  const cash = d.accounts.filter((a) => a.type === 'especes')
  const ids = new Set(cash.map((a) => a.id))

  if (cash.length === 0)
    return (
      <Card className="space-y-1">
        <h2 className="text-lg font-semibold">Cash</h2>
        <p className="text-sm text-muted">Crée un compte de type « Espèces » (« + Nouveau compte » ci-dessous) pour suivre ton argent liquide.</p>
      </Card>
    )

  const inMonth = (date: string) => date.startsWith(month)
  const items: Item[] = [
    ...d.txs.filter((t) => ids.has(t.account_id) && inMonth(t.date)).map((t): Item => ({ kind: 'tx', t })),
    ...d.transfers.filter((t) => (ids.has(t.from_id) || ids.has(t.to_id)) && inMonth(t.date)).map((t): Item => ({ kind: 'tr', t })),
  ].sort((a, b) => b.t.date.localeCompare(a.t.date))

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Cash</h2>
        <button className="text-sm text-accent" onClick={() => setOpen({ type: 'new' })}>+ Retrait</button>
      </div>

      {cash.map((c) => {
        const withdrawn = d.transfers.filter((x) => x.to_id === c.id && inMonth(x.date)).reduce((s, x) => s + x.to_amount, 0)
        const spent = d.txs.filter((t) => t.account_id === c.id && t.kind === 'depense' && inMonth(t.date)).reduce((s, t) => s + t.amount, 0)
        return (
          <Card key={c.id} className="space-y-2">
            <div className="flex items-baseline justify-between">
              <span className="font-medium">{c.name}</span>
              <Money cents={balanceOf(c, d.txs, d.transfers)} currency={c.currency} className="text-xl font-semibold" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div><div className="text-muted">Retiré ({monthLabel(month)})</div><Money cents={withdrawn} currency={c.currency} className="font-medium" /></div>
              <div><div className="text-muted">Dépensé ({monthLabel(month)})</div><Money cents={spent} currency={c.currency} tone="expense" className="font-medium" /></div>
            </div>
          </Card>
        )
      })}

      <div className="flex items-center justify-between px-1">
        <button className="p-2 text-muted" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Mois précédent"><Icon name="left" className="h-5 w-5" /></button>
        <span className="text-sm capitalize">{monthLabel(month)}</span>
        <button className="p-2 text-muted" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Mois suivant"><Icon name="right" className="h-5 w-5" /></button>
      </div>

      <Card className="divide-y divide-white/5 overflow-hidden py-0">
        {items.length === 0 && <p className="py-4 text-center text-sm text-muted">Aucun mouvement de cash ce mois-ci.</p>}
        {items.map((it) =>
          it.kind === 'tx'
            ? <TxRow key={it.t.id} t={it.t} d={d} showDate onClick={() => setOpen({ type: 'tx', t: it.t })} />
            : <TransferRow key={it.t.id} t={it.t} d={d} onClick={() => setOpen({ type: 'tr', t: it.t })} />,
        )}
      </Card>

      {open && (
        <Sheet
          title={open.type === 'new' ? 'Retrait d’espèces' : open.type === 'tx' ? 'Modifier l’opération' : 'Modifier le virement'}
          onClose={() => setOpen(null)}
        >
          {open.type === 'new' && <ExpenseForm initial={null} rec={null} startWithdrawal d={d} onClose={() => setOpen(null)} />}
          {open.type === 'tx' && <ExpenseForm initial={open.t} rec={null} d={d} onClose={() => setOpen(null)} />}
          {open.type === 'tr' && <TransferForm initial={open.t} rec={null} d={d} onClose={() => setOpen(null)} />}
        </Sheet>
      )}
    </div>
  )
}
