import { useState } from 'react'
import { INTEREST_CAT, remove, save, uid, type Frequency, type Recurring, type Status, type Transaction, type TxKind } from '../data/db'
import { activeTrip, fromCents, toCents, today, type Data } from '../data/data'
import { generateDue, lastOnOrBefore } from '../core/recurring'
import RecurrenceFields, { RepeatSwitch } from './RecurrenceFields'
import TransferForm from './TransferForm'
import { AmountInput, cls, KindToggle, STATUS } from '../components/ui'

/**
 * Formulaire de dépense / revenu : ponctuel ou récurrent.
 *  - initial : transaction existante à modifier
 *  - rec     : récurrence existante à modifier
 *  - dup     : transaction à dupliquer (champs préremplis, nouvelle opération datée d'aujourd'hui)
 *  - repeatDefault : ouvre directement en mode « récurrente »
 *  - startWithdrawal : ouvre directement en mode « retrait d'espèces » (virement vers un compte Espèces)
 *  - startInterest : ouvre directement en revenu, catégorie « Intérêts »
 * À la création, l'onglet « Virement » bascule sur TransferForm.
 */
export default function ExpenseForm({ initial, rec, dup, repeatDefault, startWithdrawal, startInterest, d, onClose, onDuplicate }: {
  initial: Transaction | null
  rec: Recurring | null
  dup?: Transaction | null
  repeatDefault?: boolean
  startWithdrawal?: boolean
  startInterest?: boolean
  d: Data
  onClose: () => void
  onDuplicate?: (t: Transaction) => void
}) {
  const { accounts, cats, trips } = d
  const base = initial ?? rec ?? dup ?? null
  /** Catégories proposées : celles de voyage pour une dépense de voyage, les catégories habituelles sinon. */
  const catsOf = (k: TxKind, trip = false) =>
    cats.filter((c) => (c.kind ?? 'depense') === k && (k === 'depense' && trip ? !!c.trip : !c.trip))
  const baseKind: TxKind = base && base.kind !== 'virement' ? base.kind : 'depense'
  const baseTx = initial ?? dup ?? null

  const interest0 = !!startInterest && !base
  // Voyage : celui de l'opération modifiée, sinon le voyage en cours pour une nouvelle dépense
  const trip0 = baseTx ? baseTx.trip_id ?? '' : !base && !repeatDefault && !startWithdrawal && !startInterest ? activeTrip(trips)?.id ?? '' : ''
  const [kind, setKind] = useState<TxKind | 'virement'>(interest0 ? 'revenu' : baseKind)
  const [amount, setAmount] = useState(base ? fromCents(base.amount) : '')
  const [date, setDate] = useState(initial?.date ?? rec?.start_date ?? today())
  const [withdrawal, setWithdrawal] = useState(!!startWithdrawal)
  const [cashId, setCashId] = useState('')
  const [accountId, setAccountId] = useState(
    base?.account_id ??
      (startWithdrawal ? accounts.find((a) => a.type !== 'especes')?.id : interest0 ? accounts.find((a) => a.type === 'epargne')?.id : undefined) ??
      accounts[0].id,
  )
  const [tripId, setTripId] = useState(trip0)
  const [categoryId, setCategoryId] = useState(base?.category_id ?? (interest0 ? INTEREST_CAT : catsOf(baseKind, !!trip0)[0]?.id ?? ''))
  const [fxOpen, setFxOpen] = useState(!!baseTx?.fx_amount)
  const [fxAmount, setFxAmount] = useState(baseTx?.fx_amount ? fromCents(baseTx.fx_amount) : '')
  const [fxCur, setFxCur] = useState(baseTx?.fx_currency ?? d.tripById.get(trip0)?.local_currency ?? '')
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

  // Retrait d'espèces : enregistré comme un virement (compte bancaire → compte Espèces), pas comme une dépense
  const isW = withdrawal && kind === 'depense' && canToggleRepeat
  const sources = isW ? accounts.filter((a) => a.type !== 'especes') : accounts
  const cashOptions = accounts.filter((a) => a.type === 'especes' && a.currency === currency && a.id !== accountId)
  const cashEff = cashOptions.some((a) => a.id === cashId) ? cashId : cashOptions[0]?.id ?? ''

  function toggleWithdrawal(on: boolean) {
    setWithdrawal(on)
    if (on && accounts.find((a) => a.id === accountId)?.type === 'especes') {
      const first = accounts.find((a) => a.type !== 'especes')
      if (first) setAccountId(first.id)
    }
  }

  // Une dépense ponctuelle (ni revenu, ni récurrence, ni retrait) peut être rattachée à un voyage
  const tripAllowed = (k: TxKind | 'virement', rep: boolean) => k === 'depense' && !rep && !isW
  const tripOn = tripAllowed(kind, repeat) && !!tripId
  // Voyages proposés : en cours, à venir ou terminés depuis moins de 2 mois (+ celui déjà choisi)
  const recent = new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10)
  const tripChoices = trips.filter((t) => t.end >= recent || t.id === tripId)

  /** Garde une catégorie cohérente quand le type, la récurrence ou le voyage change. */
  function fixCat(k: TxKind | 'virement', trip: boolean) {
    if (k === 'virement') return
    const list = catsOf(k, trip)
    if (!list.some((c) => c.id === categoryId)) setCategoryId(list[0]?.id ?? '')
  }

  function changeKind(k: TxKind | 'virement') {
    setKind(k)
    fixCat(k, tripAllowed(k, repeat) && !!tripId)
  }

  function chooseTrip(id: string) {
    setTripId(id)
    fixCat(kind, !!id)
    const local = d.tripById.get(id)?.local_currency
    if (local && !fxAmount) setFxCur(local)
  }

  function toggleRepeat() {
    setRepeat(!repeat)
    fixCat(kind, tripAllowed(kind, !repeat) && !!tripId)
  }

  if (kind === 'virement')
    return <TransferForm initial={null} rec={null} repeatDefault={repeat} d={d} onClose={onClose} onKind={changeKind} />

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const cents = toCents(amount)
    if (!cents || cents <= 0) return setError('Saisis un montant valide.')
    const k = kind as TxKind

    if (isW) {
      if (sources.length === 0) return setError('Un retrait part d’un compte bancaire : crée-en un dans « Plus ».')
      if (!cashEff) return setError(`Crée d’abord un compte Espèces en ${currency} dans « Plus ».`)
      await save('transfers', {
        id: uid(), updated_at: 0, deleted_at: null, date, from_id: accountId, to_id: cashEff,
        amount: cents, to_amount: cents, note: note || 'Retrait', recurring_id: null,
      })
      return onClose()
    }
    if (!categoryId) return setError('Choisis une catégorie.')

    // Montant en devise (facultatif, informatif : aucun taux de change n'est appliqué)
    let fx_amount: number | null = null
    let fx_currency: string | null = null
    if (fxOpen && fxAmount.trim() && !repeat) {
      fx_amount = toCents(fxAmount)
      fx_currency = fxCur.trim().toUpperCase()
      if (!fx_amount || fx_amount <= 0) return setError('Montant en devise invalide.')
      if (!/^[A-Z]{3}$/.test(fx_currency)) return setError('Devise : 3 lettres, ex. JPY, USD, THB.')
    }

    if (repeat) {
      if (endDate && endDate < date) return setError('La date de fin est avant la première échéance.')
      let generated = rec?.generated_until ?? null
      // Réactivation : on ne rattrape pas les échéances manquées pendant la pause
      if (rec && !rec.active && active) generated = lastOnOrBefore(date, freq, today())
      await save('recurrings', {
        id: rec?.id ?? uid(), updated_at: 0, deleted_at: null,
        kind: k, amount: cents, account_id: accountId, category_id: categoryId, note,
        freq, start_date: date, end_date: endDate || null, active, generated_until: generated,
      })
      await generateDue(today())
      return onClose()
    }

    await save('transactions', {
      id: initial?.id ?? uid(), updated_at: 0, deleted_at: null,
      kind: k, amount: cents, date, account_id: accountId, category_id: categoryId, note, status,
      recurring_id: initial?.recurring_id ?? null,
      pointed: initial?.pointed ?? false,
      trip_id: tripOn ? tripId : null,
      fx_amount, fx_currency,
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
      <KindToggle value={kind} onChange={changeKind} transfer={canToggleRepeat} />

      {canToggleRepeat && (
        <label className={`flex items-center gap-3 ${kind === 'depense' ? '' : 'invisible'}`}>
          <input type="checkbox" className="h-5 w-5 accent-accent" checked={withdrawal} onChange={(e) => toggleWithdrawal(e.target.checked)} />
          <span className="text-sm">Retrait d’espèces</span>
        </label>
      )}

      <div className="text-center">
        <AmountInput
          className={`w-full bg-transparent text-center text-5xl font-semibold outline-none placeholder:text-muted/40 ${kind === 'revenu' ? (categoryId === INTEREST_CAT ? 'text-interest' : 'text-pos') : ''}`}
          placeholder="0" value={amount} autoFocus center reserve currency={currency}
          onChange={(v) => { setAmount(v); setError('') }}
        />
        <div className="text-sm text-muted">{currency}</div>
        <p className="mt-1 min-h-5 text-sm text-neg">{error}</p>
      </div>

      {tripAllowed(kind, repeat) && tripChoices.length > 0 && (
        <div>
          <span className={cls.label}>Voyage</span>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={cls.chip(!tripId)} onClick={() => chooseTrip('')}>Aucun</button>
            {tripChoices.map((t) => (
              <button key={t.id} type="button" className={cls.chip(tripId === t.id)} onClick={() => chooseTrip(t.id)}>✈ {t.name}</button>
            ))}
          </div>
        </div>
      )}

      {!isW && (
      <div>
        <span className={cls.label}>{tripOn ? 'Catégorie de voyage' : 'Catégorie'}</span>
        <div className="flex flex-wrap gap-2">
          {catsOf(kind, tripOn).map((c) => (
            <button key={c.id} type="button" onClick={() => setCategoryId(c.id)}
              className={`flex items-center gap-2 rounded-full px-3 py-2 text-sm ${categoryId === c.id ? 'bg-accent text-bg' : 'bg-card2 text-muted'}`}>
              <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />
              {c.name}
            </button>
          ))}
        </div>
      </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <label>
          <span className={cls.label}>{isW ? 'Retiré depuis' : 'Compte'}</span>
          <select className={cls.input} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {sources.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
          </select>
        </label>
        <label>
          <span className={cls.label}>{repeat ? 'À partir du' : 'Date'}</span>
          <input type="date" className={cls.input} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        {isW && (
          <label className="col-span-2">
            <span className={cls.label}>Vers (espèces)</span>
            <select className={cls.input} value={cashEff} onChange={(e) => setCashId(e.target.value)}>
              {cashOptions.length === 0 && <option value="">Aucun compte Espèces en {currency}</option>}
              {cashOptions.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
        )}
      </div>

      {!isW && !repeat && (fxOpen ? (
        <div>
          <span className={cls.label}>Montant en devise (facultatif)</span>
          <div className="grid grid-cols-[1fr_6rem] gap-2">
            <input className={cls.input} inputMode="decimal" placeholder="ex : 2000" value={fxAmount}
              onChange={(e) => { setFxAmount(e.target.value); setError('') }} />
            <input className={`${cls.input} uppercase`} placeholder="JPY" maxLength={3} value={fxCur}
              onChange={(e) => { setFxCur(e.target.value.toUpperCase()); setError('') }} />
          </div>
          <button type="button" className="mt-1 text-xs text-muted" onClick={() => { setFxOpen(false); setFxAmount('') }}>Retirer le montant en devise</button>
        </div>
      ) : (
        <button type="button" className="text-sm text-accent" onClick={() => setFxOpen(true)}>+ Montant en devise</button>
      ))}

      <label className="block">
        <span className={cls.label}>Note</span>
        <input className={cls.input} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optionnel" />
      </label>

      {!repeat && !isW && (
        <label className="block">
          <span className={cls.label}>Statut</span>
          <select className={cls.input} value={status} onChange={(e) => setStatus(e.target.value as Status)}>
            {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
      )}

      {isW && <p className="text-xs text-muted">Un retrait est un virement vers ton compte Espèces : il ne compte pas comme une dépense.</p>}

      {canToggleRepeat && !isW && <RepeatSwitch on={repeat} onToggle={toggleRepeat} />}
      {repeat && !isW && <RecurrenceFields freq={freq} setFreq={setFreq} endDate={endDate} setEndDate={setEndDate} editing={!!rec} active={active} setActive={setActive} />}

      {initial?.recurring_id && (
        <p className="text-xs text-muted">↻ Générée par une opération récurrente : seule cette échéance est modifiée.</p>
      )}

      <div className="flex gap-2 pt-1">
        <button className={`${cls.primary} flex-1`} type="submit">Enregistrer</button>
        {initial && onDuplicate && <button className={cls.ghost} type="button" onClick={() => onDuplicate(initial)}>Dupliquer</button>}
        {(initial || rec) && !confirmDel && <button className={cls.danger} type="button" onClick={() => setConfirmDel(true)}>Supprimer</button>}
        {(initial || rec) && confirmDel && <button className={cls.danger} type="button" onClick={del}>Confirmer ?</button>}
      </div>
    </form>
  )
}
