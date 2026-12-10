import { useState } from 'react'
import { remove, save, uid, type Frequency, type Recurring, type Transfer } from './db'
import { fromCents, toCents, today, type Data } from './data'
import { generateDue, lastOnOrBefore } from './recurring'
import RecurrenceFields, { RepeatSwitch } from './RecurrenceFields'
import { AmountInput, cls, KindToggle } from './ui'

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
    })
    onClose()
  }

  async function del() {
    if (rec) await remove('recurrings', rec)
    else if (initial) await remove('transfers', initial)
    onClose()
  }

  if
