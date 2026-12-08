import { useState } from 'react'
import { remove, save, uid, type Status, type Transaction } from './db'
import { fromCents, toCents, today, type Data } from './data'
import { cls, STATUS } from './ui'

export default function ExpenseForm({ initial, d, onClose }: { initial: Transaction | null; d: Data; onClose: () => void }) {
  const { accounts, cats } = d
  const [amount, setAmount] = useState(initial ? fromCents(initial.amount) : '')
  const [date, setDate] = useState(initial?.date ?? today())
  const [accountId, setAccountId] = useState(initial?.account_id ?? accounts[0].id)
  const [categoryId, setCategoryId] = useState(initial?.category_id ?? cats[0]?.id ?? '')
  const [note, setNote] = useState(initial?.note ?? '')
  const [status, setStatus] = useState<Status>(initial?.status ?? 'normal')
  const [error, setError] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)

  const currency = accounts.find((a) => a.id === accountId)?.currency ?? 'EUR'

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const cents = toCents(amount)
    if (!cents || cents <= 0) return setError('Saisis un montant valide.')
    await save('transactions', {
      id: initial?.id ?? uid(), updated_at: 0, deleted_at: null,
      amount: cents, date, account_id: accountId, category_id: categoryId, note, status,
    })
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
        <div className="text-sm text-muted">{currency}</div>
        {error && <p className="mt-2 text-sm text-neg">{error}</p>}
      </div>

      <div>
        <span className={cls.label}>Catégorie</span>
        <div className="flex flex-wrap gap-2">
          {cats.map((c) => (
            <button key={c.id} type="button" onClick={() => setCategoryId(c.id)}
              className={`flex items-center gap-2 rounded-full px-3 py-2 text-sm ${categoryId === c.id ? 'bg-accent text-white' : 'bg-card2 text-muted'}`}>
              <span className="h-2 w-2 rounded-full" style={{ background: d.colorOf(c.id) }} />
              {c.name}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label>
          <span className={cls.label}>Compte</span>
          <select className={cls.input} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
          </select>
        </label>
        <label>
          <span className={cls.label}>Date</span>
          <input type="date" className={cls.input} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </div>

      <label className="block">
        <span className={cls.label}>Note</span>
        <input className={cls.input} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optionnel" />
      </label>

      <label className="block">
        <span className={cls.label}>Statut</span>
        <select className={cls.input} value={status} onChange={(e) => setStatus(e.target.value as Status)}>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>

      <div className="flex gap-2 pt-1">
        <button className={`${cls.primary} flex-1`} type="submit">Enregistrer</button>
        {initial && !confirmDel && (
          <button className={cls.danger} type="button" onClick={() => setConfirmDel(true)}>Supprimer</button>
        )}
        {initial && confirmDel && (
          <button className={cls.danger} type="button" onClick={async () => { await remove('transactions', initial); onClose() }}>
            Confirmer ?
          </button>
        )}
      </div>
    </form>
  )
}
