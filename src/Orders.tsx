import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, save, remove, uid, type Account, type InstrumentType, type Order } from './db'
import SwipeRow from './components/SwipeRow'
import { BROKERS, INSTRUMENTS, brokerIdOf, computeCosts } from './fees'
import { Money, input, primary, ghost, today, toCents, num, useUndo } from './ui'

const f2 = (cents: number) => (cents / 100).toFixed(2)

export default function Orders() {
  const allAccounts = useLiveQuery(() => db.accounts.filter((a) => !a.deleted_at).toArray(), []) ?? []
  const orders = useLiveQuery(() => db.orders.filter((o) => !o.deleted_at).toArray(), []) ?? []
  const [editing, setEditing] = useState<Order | 'new' | null>(null)
  const undo = useUndo()

  const accounts = allAccounts.filter((a) => a.type === 'pea')
  const acc = (id: string) => accounts.find((a) => a.id === id)

  const list = useMemo(
    () =>
      orders
        .filter((o) => accounts.some((a) => a.id === o.account_id))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [orders, accounts],
  )

  if (accounts.length === 0)
    return (
      <p className="rounded-md border border-dashed p-6 text-center">
        Crée d’abord un compte de type PEA dans l’onglet « Comptes ».
      </p>
    )

  async function del(o: Order) {
    await remove('orders', o)
    undo.offer('Ordre supprimé', () => save('orders', { ...o, deleted_at: null }))
  }

  return (
    <div className="space-y-4">
      <button className={`${primary} w-full`} onClick={() => setEditing('new')}>Ajouter un ordre</button>

      {editing && (
        <OrderForm initial={editing === 'new' ? null : editing} accounts={accounts} onClose={() => setEditing(null)} />
      )}

      {list.length === 0 && <p className="text-sm opacity-70">Aucun ordre pour l’instant.</p>}

      <ul className="divide-y divide-stone-200 dark:divide-stone-700">
        {list.map((o) => {
          const currency = acc(o.account_id)?.currency ?? 'EUR'
          return (
            <li key={o.id}>
              <SwipeRow onSwipe={() => del(o)}>
                <div className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate">
                      {o.side === 'achat' ? 'Achat' : 'Vente'} · {o.label || INSTRUMENTS[o.instrument]}
                    </div>
                    <div className="text-xs opacity-70">
                      {o.date} · {o.quantity} × · {acc(o.account_id)?.name}
                    </div>
                    <div className="text-xs opacity-70">
                      Frais <Money cents={o.fees} currency={currency} />
                      {o.tax > 0 && <> + TTF <Money cents={o.tax} currency={currency} /></>}
                    </div>
                  </div>
                  <div className="font-medium"><Money cents={o.amount} currency={currency} /></div>
                  <button className="text-sm underline" onClick={() => setEditing(o)}>Modifier</button>
                </div>
              </SwipeRow>
            </li>
          )
        })}
      </ul>
      {undo.bar}
    </div>
  )
}

function OrderForm({ initial, accounts, onClose }: { initial: Order | null; accounts: Account[]; onClose: () => void }) {
  const [accountId, setAccountId] = useState(initial?.account_id ?? accounts[0].id)
  const [side, setSide] = useState<Order['side']>(initial?.side ?? 'achat')
  const [instrument, setInstrument] = useState<InstrumentType>(initial?.instrument ?? 'etf')
  const [label, setLabel] = useState(initial?.label ?? '')
  const [date, setDate] = useState(initial?.date ?? today())
  const [qty, setQty] = useState(initial ? String(initial.quantity) : '')
  const [price, setPrice] = useState(
    initial && initial.quantity > 0 ? String(Number((initial.amount / initial.quantity / 100).toFixed(4))) : '',
  )
  const [brokerPick, setBrokerPick] = useState<string | null>(null)

  // Frais : calculés automatiquement tant que l'utilisateur n'y touche pas.
  const [fees, setFees] = useState(initial ? f2(initial.fees) : '')
  const [tax, setTax] = useState(initial ? f2(initial.tax) : '')
  const [touched, setTouched] = useState(!!initial)

  const account = accounts.find((a) => a.id === accountId) ?? accounts[0]
  const brokerId = brokerPick ?? brokerIdOf(account)

  const gross = useMemo(() => {
    const q = num(qty)
    const p = num(price)
    return q > 0 && p > 0 ? Math.round(q * p * 100) : 0
  }, [qty, price])

  const costs = computeCosts(brokerId, instrument, side, gross)

  useEffect(() => {
    if (!touched) {
      setFees(f2(costs.fees))
      setTax(f2(costs.tax))
    }
  }, [touched, costs.fees, costs.tax])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!gross) return alert('Quantité ou cours invalide')
    const feesC = toCents(fees || '0')
    const taxC = toCents(tax || '0')
    if (!(feesC >= 0) || !(taxC >= 0)) return alert('Frais invalides')

    // Mémorise le courtier choisi sur le compte : on ne le redemande plus.
    if (brokerPick !== null && brokerPick !== account.broker) {
      await save('accounts', { ...account, broker: brokerPick })
    }
    await save('orders', {
      id: initial?.id ?? uid(), updated_at: 0, deleted_at: null,
      account_id: account.id, date, side, instrument, label: label.trim(),
      quantity: num(qty), amount: gross, fees: feesC, tax: taxC,
    })
    onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-emerald-700 p-3">
      <div className="grid grid-cols-2 gap-3">
        <label>Compte PEA
          <select className={input} value={account.id} onChange={(e) => { setAccountId(e.target.value); setBrokerPick(null) }}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
        <label>Courtier
          <select className={input} value={brokerId} onChange={(e) => setBrokerPick(e.target.value)}>
            {brokerId === '' && <option value="" disabled>Choisir…</option>}
            {BROKERS.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            <option value="autre">Autre (frais à saisir)</option>
          </select>
        </label>
        <label>Sens
          <select className={input} value={side} onChange={(e) => setSide(e.target.value as Order['side'])}>
            <option value="achat">Achat</option>
            <option value="vente">Vente</option>
          </select>
        </label>
        <label>Date<input type="date" className={input} value={date} onChange={(e) => setDate(e.target.value)} /></label>
      </div>

      <label className="block">Type
        <select className={input} value={instrument} onChange={(e) => setInstrument(e.target.value as InstrumentType)}>
          {Object.entries(INSTRUMENTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className="block">Titre (nom ou ticker)
        <input className={input} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="ex : CW8" />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label>Quantité<input className={input} inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus /></label>
        <label>Cours unitaire<input className={input} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
      </div>

      <div className="space-y-2 rounded-md bg-stone-100 p-3 dark:bg-[#1c2d26]">
        <div className="flex items-center justify-between text-sm">
          <span>Montant brut : <b>{f2(gross)} {account.currency}</b></span>
          {touched && (
            <button type="button" className="underline" onClick={() => setTouched(false)}>Recalculer</button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label>Courtage<input className={input} inputMode="decimal" value={fees}
            onChange={(e) => { setFees(e.target.value); setTouched(true) }} /></label>
          <label>TTF<input className={input} inputMode="decimal" value={tax}
            onChange={(e) => { setTax(e.target.value); setTouched(true) }} /></label>
        </div>
        <p className="text-xs opacity-70">
          {touched ? 'Valeurs modifiées à la main. ' : 'Calculé automatiquement : '}
          {costs.plan}
        </p>
      </div>

      <div className="flex gap-2">
        <button className={primary} type="submit">Enregistrer</button>
        <button className={ghost} type="button" onClick={onClose}>Annuler</button>
      </div>
    </form>
  )
}
