import { useState } from 'react'
import { remove, save, uid, type Frequency, type Recurring, type Transfer } from '../data/db'
import { fromCents, toCents, today, type Data } from '../data/data'
import { generateDue, lastOnOrBefore } from '../core/recurring'
import RecurrenceFields, { RepeatSwitch } from './RecurrenceFields'
import { AmountInput, cls, KindToggle } from '../components/ui'

/**
 * Virement entre deux de tes comptes (ponctuel ou récurrent).
 * `onKind` : fourni quand le formulaire est ouvert depuis « + », pour pouvoir revenir à Dépense / Revenu.
 */
export default function TransferForm({ initial, rec, repeatDefault, d, onClose, onKind }: {
  initial: Transfer | null
  rec: Recurring | null
  repeatDefault?: boolean
  d: Data
  onClose: () => void
  onKind?: (k: 'depense' | 'revenu' | 'virement') => void
}) {
  const { accounts } = d
  const fromInit = initial?.from_id ?? rec?.account_id ?? accounts[0]?.id ?? ''
  const toInit = initial?.to_id ?? rec?.to_account_id ?? accounts.find((a) => a.id !== fromInit)?.id ?? ''

  const [fromId, setFromId] = useState(fromInit)
  const [toId, setToId] = useState(toInit)
  const [amount, setAmount] = useState(initial || rec ? fromCents(initial?.amount ?? rec!.amount) : '')
  const [received, setReceived] = useState(initial || rec ? fromCents(initial?.to_amount ?? rec?.to_amount ?? rec!.amount) : '')
  const [date, setDate] = useState(initial?.date ?? rec?.start_date ?? today())
  const [note, setNote] = useState(initial?.note ?? rec?.note ?? '')
  const [repeat, setRepeat] = useState(!!rec || !!repeatDefault)
  const [freq, setFreq] = useState<Frequency>(rec?.freq ?? 'mensuel')
  const [endDate, setEndDate] = useState(rec?.end_date ?? '')
  const [active, setActive] = useState(rec?.active ?? true)
  const [error, setError] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)

  const canToggleRepeat = !initial && !rec
  const from = accounts.find((a) => a.id === fromId)
  const to = accounts.find((a) => a.id === toId)
  const cross = !!from && !!to && from.currency !== to.currency
  const amt = toCents(amount)
  const rcv = toCents(received)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!(amt > 0)) return setError('Saisis un montant valide.')
    if (!fromId || !toId || fromId === toId) return setError('Choisis deux comptes différents.')
    const toAmount = cross ? rcv : amt
    if (!(toAmount > 0)) return setError(`Saisis le montant reçu en ${to?.currency}.`)

    if (repeat) {
      if (endDate && endDate < date) return setError('La date de fin est avant la première échéance.')
      let generated = rec?.generated_until ?? null
      if (rec && !rec.active && active) generated = lastOnOrBefore(date, freq, today())
      await save('recurrings', {
        id: rec?.id ?? uid(), updated_at: 0, deleted_at: null, kind: 'virement',
        amount: amt, account_id: fromId, to_account_id: toId, to_amount: toAmount, category_id: '', note,
        freq, start_date: date, end_date: endDate || null, active, generated_until: generated,
      })
      await generateDue(today())
      return onClose()
    }

    await save('transfers', {
      id: initial?.id ?? uid(), updated_at: 0, deleted_at: null, date, from_id: fromId, to_id: toId,
      amount: amt, to_amount: toAmount, note, recurring_id: initial?.recurring_id ?? null,
      pointed: initial?.pointed ?? false,
    })
    onClose()
  }

  async function del() {
    if (rec) await remove('recurrings', rec)
    else if (initial) await remove('transfers', initial)
    onClose()
  }

  if (accounts.length < 2)
    return (
      <div className="space-y-4">
        {onKind && <KindToggle value="virement" onChange={onKind} transfer />}
        <p className="text-muted">Il faut au moins deux comptes pour faire un virement. Crée-en un second dans « Plus ».</p>
      </div>
    )

  return (
    <form onSubmit={submit} className="space-y-4">
      {onKind && <KindToggle value="virement" onChange={onKind} transfer />}

      <div className="text-center">
        <AmountInput
          className="w-full bg-transparent text-center text-5xl font-semibold outline-none placeholder:text-muted/40"
          placeholder="0" value={amount} autoFocus center reserve currency={from?.currency}
          onChange={(v) => { setAmount(v); setError('') }}
        />
        <div className="text-sm text-muted">{from?.currency ?? ''}</div>
        <p className="mt-1 min-h-5 text-sm text-neg">{error}</p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label><span className={cls.label}>Depuis</span>
          <select className={cls.input} value={fromId} onChange={(e) => setFromId(e.target.value)}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
          </select></label>
        <label><span className={cls.label}>Vers</span>
          <select className={cls.input} value={toId} onChange={(e) => setToId(e.target.value)}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
          </select></label>
      </div>

      {cross && (
        <label className="block">
          <span className={cls.label}>Montant reçu ({to?.currency})</span>
          <input className={cls.input} inputMode="decimal" value={received} onChange={(e) => { setReceived(e.target.value); setError('') }} />
          {amt > 0 && rcv > 0 && (
            <span className="mt-1 block text-xs text-muted">Taux appliqué : 1 {from?.currency} = {(rcv / amt).toFixed(4).replace('.', ',')} {to?.currency}</span>
          )}
        </label>
      )}

      <div className="grid grid-cols-2 gap-3">
        <label><span className={cls.label}>{repeat ? 'À partir du' : 'Date'}</span>
          <input type="date" className={cls.input} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label><span className={cls.label}>Note</span>
          <input className={cls.input} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optionnel" /></label>
      </div>

      {canToggleRepeat && <RepeatSwitch on={repeat} onToggle={() => setRepeat(!repeat)} />}
      {repeat && <RecurrenceFields freq={freq} setFreq={setFreq} endDate={endDate} setEndDate={setEndDate} editing={!!rec} active={active} setActive={setActive} />}

      <p className="text-xs text-muted">Un virement entre tes comptes n’est ni un revenu ni une dépense : il ne compte pas dans les budgets.</p>

      <div className="flex gap-2 pt-1">
        <button className={`${cls.primary} flex-1`} type="submit">Enregistrer</button>
        {(initial || rec) && !confirmDel && <button className={cls.danger} type="button" onClick={() => setConfirmDel(true)}>Supprimer</button>}
        {(initial || rec) && confirmDel && <button className={cls.danger} type="button" onClick={del}>Confirmer ?</button>}
      </div>
    </form>
  )
}
