import { useState } from 'react'
import type { Budget } from '../../data/db'
import { fromCents, toCents } from '../../data/data'
import { budgetFor, saveBudget } from '../../core/budget'
import { cls, Money } from '../../components/ui'

export default function BudgetForm({ rows, catId, cur, month, monthName, avg, onClose }: {
  rows: Budget[]
  catId: string | null
  cur: string
  month: string
  monthName: string
  avg: number
  onClose: () => void
}) {
  const current = budgetFor(rows, catId, cur, month)
  const [amount, setAmount] = useState(current ? fromCents(current) : '')
  const [error, setError] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const cents = toCents(amount)
    if (!(cents > 0)) return setError('Saisis un montant supérieur à 0.')
    await saveBudget(rows, { catId, cur, month, amount: cents })
    onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="text-center">
        <input
          className="w-full bg-transparent text-center text-5xl font-semibold outline-none placeholder:text-muted/40"
          inputMode="decimal" placeholder="0" value={amount} autoFocus
          onChange={(e) => { setAmount(e.target.value); setError('') }}
        />
        <div className="text-sm text-muted">{cur} par mois</div>
        {error && <p className="mt-2 text-sm text-neg">{error}</p>}
      </div>

      {avg > 0 && (
        <button type="button" className="w-full rounded-xl bg-card2 px-3 py-3 text-left text-sm" onClick={() => setAmount(fromCents(avg))}>
          <span className="text-muted">Moyenne des 3 derniers mois : </span>
          <Money cents={avg} currency={cur} className="font-medium" />
          <span className="text-accent"> · utiliser</span>
        </button>
      )}

      <p className="text-xs text-muted">
        S’applique à partir de {monthName} et aux mois suivants. Les mois précédents ne sont pas modifiés.
      </p>

      <div className="flex gap-2">
        <button className={`${cls.primary} flex-1`} type="submit">Enregistrer</button>
        {current !== null && (
          <button type="button" className={cls.danger} onClick={async () => { await saveBudget(rows, { catId, cur, month, amount: 0 }); onClose() }}>
            Retirer
          </button>
        )}
      </div>
    </form>
  )
}
