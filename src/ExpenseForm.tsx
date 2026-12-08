import { useState } from 'react'
import { remove, save, uid, type Frequency, type Recurring, type Status, type Transaction, type TxKind } from './db'
import { fromCents, toCents, today, type Data } from './data'
import { FREQ, generateDue, lastOnOrBefore } from './recurring'
import { cls, STATUS } from './ui'

/**
 * Formulaire unique pour : une dépense/un revenu ponctuel, ou une opération récurrente.
 *  - initial : transaction existante à modifier
 *  - rec     : récurrence existante à modifier
 *  - repeatDefault : ouvre directement en mode « récurrente »
 */
export default function ExpenseForm({ initial, rec, repeatDefault, d, onClose }: {
  initial: Transaction | null
  rec: Recurring | null
  repeatDefault?: boolean
  d: Data
  onClose: () => void
}) {
  const { accounts, cats } = d
  const base = initial ?? rec
  const catsOf = (k: TxKind) => cats.filter((c) => (c.kind ?? 'depense') === k)

  const [kind, setKind] = useState<TxKind>(base?.kind ?? 'depense')
  const [amount, setAmount] = useState(base ? fromCents(base.amount) : '')
  const [date, setDate] = useState(initial?.date ?? rec?.start_date ?? today())
  const [accountId, setAccountId] = useState(base?.account_id ?? accounts[0].id)
  const [categoryId, setCategoryId] = useState(base?.category_id ?? catsOf(kind)[0]?.id ?? '')
  const [note, setNote] = useState(base?.note ?? '')
  const [status, setStatus] = useState<Status>(initial?.status ?? 'normal')
  const [repeat, setRepeat] = useState(!!rec || !!repeatDefault)
  const [freq, setFreq] = useState<Frequency>(rec?.freq ?? 'mensuel')
  const [endDate, setEndDate] = useState(rec?.end_date ?? '')
  const [active, setActive] = useState(rec?.active ?? true)
  const [error, setError] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)

  const canToggleRepeat = !initial && !rec
  const currency = accounts.find((a) => a.id === accountId)?.currency ?? 'EUR'

  function changeKind(k: TxKind) {
    setKind(k)
    if (!catsOf(k).some((c) => c.id === categoryId)) setCategoryId(catsOf(k)[0]?.id ?? '')
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const cents = toCents(amount)
    if (!cents || cents <= 0) return setError('Saisis un montant valide.')
    if (!categoryId) return setError('Choisis une catégorie.')

    if (repeat) {
      if (endDate && endDate < date) return setError('La date de fin est avant la première échéance.')
      let generated = rec?.generated_until ?? null
      // Réactivation : on ne rattrape pas les échéances manquées pendant la pause
      if (rec && !rec.active && active) generated = lastOnOrBefore(date, freq, today())
      await save('recurrings', {
        id: rec?.id ?? uid(), updated_at: 0, deleted_at: null,
        kind, amount: cents, account_id: accountId, category_id: categoryId, note,
        freq, start_date: date, end_date: endDate || null, active, generated_until: generated,
      })
      await generateDue(today())
      return onClose()
    }

    await save('transactions', {
      id: initial?.id ?? uid(), updated_at: 0, deleted_at: null,
      kind, amount: cents, date, account_id: accountId, category_id: categoryId, note, status,
      recurring_id: initial?.recurring_id ?? null,
    })
    onClose()
  }

  async function del() {
    if (rec) await remove('recurrings', rec)
    else if (initial) await remove('transactions', initial)
    onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="flex rounded-xl bg-card2 p-1">
        {(['depense', 'revenu'] as const).map((k) => (
          <button key={k} type="button" onClick={() => changeKind(k)}
            className={`flex-1 rounded-lg py-2 text-sm font-medium ${kind === k ? 'bg-accent text-white' : 'text-muted'}`}>
            {k === 'depense' ? 'Dépense' : 'Revenu'}
          </button>
        ))}
      </div>

      <div className="text-center">
        <input
          className={`w-full bg-transparent text-center text-5xl font-semibold outline-none placeholder:text-muted/40 ${kind === 'revenu' ? 'text-pos' : ''}`}
          inputMode="decimal" placeholder="0" value={amount} autoFocus
          onChange={(e) => { setAmount(e.target.value); setError('') }}
        />
        <div className="text-sm text-muted">{currency}</div>
        {error && <p className="mt-2 text-sm text-neg">{error}</p>}
      </div>

      <div>
        <span className={cls.label}>Catégorie</span>
        <div className="flex flex-wrap gap-2">
          {catsOf(kind).map((c) => (
            <button key={c.id} type="button" onClick={() => setCategoryId(c.id)}
              className={`flex items-center gap-2 rounded-full px-3 py-2 text-sm ${categoryId === c.id ? 'bg-accent text-white' : 'bg-card2 text-muted'}`}>
              <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />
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
          <span className={cls.label}>{repeat ? 'À partir du' : 'Date'}</span>
          <input type="date" className={cls.input} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </div>

      <label className="block">
        <span className={cls.label}>Note</span>
        <input className={cls.input} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optionnel" />
      </label>

      {!repeat && (
        <label className="block">
          <span className={cls.label}>Statut</span>
          <select className={cls.input} value={status} onChange={(e) => setStatus(e.target.value as Status)}>
            {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
      )}

      {/* Récurrence */}
      {canToggleRepeat && (
        <button type="button" role="switch" aria-checked={repeat} onClick={() => setRepeat(!repeat)}
          className="flex w-full items-center justify-between rounded-xl bg-card2 px-3 py-3 text-left">
          <span>Répéter cette opération</span>
          <span className={`flex h-6 w-11 items-center rounded-full p-0.5 ${repeat ? 'bg-accent' : 'bg-bg'}`}>
            <span className={`h-5 w-5 rounded-full bg-white transition-transform ${repeat ? 'translate-x-5' : ''}`} />
          </span>
        </button>
      )}

      {repeat && (
        <div className="space-y-3 rounded-xl bg-card2 p-3">
          <div className="flex flex-wrap gap-2">
            {(Object.keys(FREQ) as Frequency[]).map((f) => (
              <button key={f} type="button" className={cls.chip(freq === f)} onClick={() => setFreq(f)}>{FREQ[f]}</button>
            ))}
          </div>
          <label className="block">
            <span className={cls.label}>Jusqu’au (optionnel)</span>
            <input type="date" className={`${cls.input} !bg-card`} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </label>
          {rec && (
            <button type="button" role="switch" aria-checked={active} onClick={() => setActive(!active)}
              className="flex w-full items-center justify-between py-1 text-left">
              <span>Active</span>
              <span className={`flex h-6 w-11 items-center rounded-full p-0.5 ${active ? 'bg-accent' : 'bg-bg'}`}>
                <span className={`h-5 w-5 rounded-full bg-white transition-transform ${active ? 'translate-x-5' : ''}`} />
              </span>
            </button>
          )}
          <p className="text-xs text-muted">
            Les échéances passées sont créées automatiquement, et les suivantes à chaque ouverture de l’appli.
          </p>
        </div>
      )}

      {initial?.recurring_id && (
        <p className="text-xs text-muted">↻ Générée par une opération récurrente : seule cette échéance est modifiée.</p>
      )}

      <div className="flex gap-2 pt-1">
        <button className={`${cls.primary} flex-1`} type="submit">Enregistrer</button>
        {(initial || rec) && !confirmDel && <button className={cls.danger} type="button" onClick={() => setConfirmDel(true)}>Supprimer</button>}
        {(initial || rec) && confirmDel && <button className={cls.danger} type="button" onClick={del}>Confirmer ?</button>}
      </div>
    </form>
  )
}
