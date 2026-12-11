import { useState } from 'react'
import { INTEREST_CAT, type Transaction } from '../../data/db'
import { sumByCurrency, today, type Data } from '../../data/data'
import { Card, Money, Sheet, TxRow } from '../../components/ui'
import ExpenseForm from '../../forms/ExpenseForm'

/** Carte discrète : intérêts perçus (en général une fois par an sur un livret). Ils comptent comme un revenu. */
export default function Interests({ d }: { d: Data }) {
  const [open, setOpen] = useState<'new' | Transaction | null>(null)
  const [all, setAll] = useState(false)
  if (d.accounts.length === 0) return null

  const list = d.txs.filter((t) => t.category_id === INTEREST_CAT).sort((a, b) => b.date.localeCompare(a.date))
  const year = today().slice(0, 4)
  const thisYear = sumByCurrency(list.filter((t) => t.date.startsWith(year)), d.accById)
  const shown = all ? list : list.slice(0, 3)

  return (
    <Card className="space-y-2 overflow-hidden">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium text-interest">Intérêts</h2>
        <button className="text-sm text-interest" onClick={() => setOpen('new')}>+ Ajouter</button>
      </div>

      {list.length === 0 ? (
        <p className="text-sm text-muted">Aucun intérêt enregistré. Ils sont comptés comme un revenu.</p>
      ) : (
        <>
          <p className="text-sm text-muted">
            {year} :{' '}
            {thisYear.length === 0
              ? 'aucun'
              : thisYear.map(([cur, cents], i) => (
                  <span key={cur}>{i > 0 && ' · '}<Money cents={cents} currency={cur} className="font-medium text-ink" /></span>
                ))}
          </p>
          <div className="divide-y divide-white/5">
            {shown.map((t) => <TxRow key={t.id} t={t} d={d} showDate onClick={() => setOpen(t)} />)}
          </div>
          {list.length > 3 && (
            <button className="text-xs text-muted" onClick={() => setAll(!all)}>{all ? 'Réduire' : `Voir tout (${list.length})`}</button>
          )}
        </>
      )}

      {open && (
        <Sheet title={open === 'new' ? 'Nouvel intérêt' : 'Modifier l’opération'} onClose={() => setOpen(null)}>
          <ExpenseForm initial={open === 'new' ? null : open} rec={null} startInterest={open === 'new'} d={d} onClose={() => setOpen(null)} />
        </Sheet>
      )}
    </Card>
  )
}
