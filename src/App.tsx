import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  db, save, remove, removeAccount, uid,
  type Account, type AccountType, type Status, type Transaction,
} from './db'
import SwipeRow from './components/SwipeRow'
import Orders from './Orders'
import { BROKERS, brokerIdOf, getBroker, guessBroker } from './fees'
import { Hidden, Money, input, btn, primary, ghost, today, toCents, fromCents, useUndo } from './ui'

const STATUS: Record<Status, string> = {
  normal: 'Normal',
  a_verifier: 'À vérifier',
  a_rembourser: 'À rembourser',
  remboursement_attendu: 'Remboursement attendu',
}
const BADGE: Record<Status, string> = {
  normal: '',
  a_verifier: 'bg-amber-200 text-amber-950',
  a_rembourser: 'bg-rose-200 text-rose-950',
  remboursement_attendu: 'bg-sky-200 text-sky-950',
}
const TYPES: Record<AccountType, string> = { courant: 'Compte courant', epargne: 'Épargne', pea: 'PEA', especes: 'Espèces' }
const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'CAD']

type Tab = 'depenses' | 'bourse' | 'comptes'
const TAB_LABELS: Record<Tab, string> = { depenses: 'Dépenses', bourse: 'Bourse', comptes: 'Comptes' }

export default function App() {
  const [tab, setTab] = useState<Tab>('depenses')
  const [hidden, setHidden] = useState(() => localStorage.getItem('hidden') === '1')
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('theme', dark ? 'dark' : 'light')
  }, [dark])
  useEffect(() => localStorage.setItem('hidden', hidden ? '1' : '0'), [hidden])

  return (
    <Hidden.Provider value={hidden}>
      <div className="mx-auto max-w-2xl px-4 pb-24 pt-4">
        <header className="mb-4 flex items-center justify-between">
          <h1 className="text-xl font-semibold">Mes finances</h1>
          <div className="flex gap-2">
            <button className={ghost} onClick={() => setHidden(!hidden)} aria-label="Mode confidentiel">
              {hidden ? 'Afficher' : 'Masquer'}
            </button>
            <button className={ghost} onClick={() => setDark(!dark)} aria-label="Changer de thème">
              {dark ? 'Clair' : 'Sombre'}
            </button>
          </div>
        </header>

        <nav className="mb-4 flex gap-2">
          {(Object.keys(TAB_LABELS) as Tab[]).map((t) => (
            <button key={t} onClick={() => setTab(t)}
              className={`${btn} flex-1 ${tab === t ? 'bg-emerald-700 text-white' : 'border border-stone-300 dark:border-stone-600'}`}>
              {TAB_LABELS[t]}
            </button>
          ))}
        </nav>

        {tab === 'depenses' && <Expenses />}
        {tab === 'bourse' && <Orders />}
        {tab === 'comptes' && <Accounts />}
      </div>
    </Hidden.Provider>
  )
}

/* ---------------- Dépenses ---------------- */

function Expenses() {
  const [month, setMonth] = useState(today().slice(0, 7))
  const [editing, setEditing] = useState<Transaction | 'new' | null>(null)
  const undo = useUndo()

  const accounts = useLiveQuery(() => db.accounts.filter((a) => !a.deleted_at).toArray(), []) ?? []
  const cats = useLiveQuery(() => db.categories.filter((c) => !c.deleted_at).toArray(), []) ?? []
  const all = useLiveQuery(() => db.transactions.filter((t) => !t.deleted_at).toArray(), []) ?? []

  // On ignore les dépenses dont le compte a été supprimé.
  const list = useMemo(
    () =>
      all
        .filter((t) => t.date.startsWith(month) && accounts.some((a) => a.id === t.account_id))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [all, month, accounts],
  )
  const acc = (id: string) => accounts.find((a) => a.id === id)
  const cat = (id: string) => cats.find((c) => c.id === id)

  const recap = useMemo(() => {
    const m = new Map<string, { catId: string; currency: string; total: number }>()
    for (const t of list) {
      const cur = accounts.find((a) => a.id === t.account_id)?.currency ?? 'EUR'
      const k = `${t.category_id}|${cur}`
      const e = m.get(k) ?? { catId: t.category_id, currency: cur, total: 0 }
      e.total += t.amount
      m.set(k, e)
    }
    return [...m.values()].sort((a, b) => b.total - a.total)
  }, [list, accounts])
  const max = Math.max(1, ...recap.map((r) => r.total))

  async function del(t: Transaction) {
    await remove('transactions', t)
    undo.offer('Dépense supprimée', () => save('transactions', { ...t, deleted_at: null }))
  }

  if (accounts.length === 0)
    return <p className="rounded-md border border-dashed p-6 text-center">Commence par créer un compte dans l’onglet « Comptes ».</p>

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <input type="month" className={input} value={month} onChange={(e) => setMonth(e.target.value)} />
        <button className={primary} onClick={() => setEditing('new')}>Ajouter</button>
      </div>

      {editing && (
        <ExpenseForm
          initial={editing === 'new' ? null : editing}
          accounts={accounts}
          cats={cats}
          onClose={() => setEditing(null)}
        />
      )}

      <section className="space-y-2 rounded-lg border border-stone-200 p-3 dark:border-stone-700">
        <h2 className="font-semibold">Récap du mois</h2>
        {recap.length === 0 && <p className="text-sm opacity-70">Aucune dépense ce mois-ci.</p>}
        {recap.map((r) => (
          <div key={r.catId + r.currency}>
            <div className="flex justify-between text-sm">
              <span>{cat(r.catId)?.name ?? '?'}</span>
              <Money cents={r.total} currency={r.currency} />
            </div>
            <div className="h-2 rounded bg-stone-200 dark:bg-stone-700">
              <div className="h-2 rounded" style={{ width: `${(r.total / max) * 100}%`, background: cat(r.catId)?.color }} />
            </div>
          </div>
        ))}
      </section>

      <ul className="divide-y divide-stone-200 dark:divide-stone-700">
        {list.map((t) => (
          <li key={t.id}>
            <SwipeRow onSwipe={() => del(t)}>
              <div className="flex items-center gap-3 py-3">
                <span className="h-8 w-1.5 rounded" style={{ background: cat(t.category_id)?.color }} />
                <div className="min-w-0 flex-1">
                  <div className="truncate">{t.note || cat(t.category_id)?.name}</div>
                  <div className="text-xs opacity-70">
                    {t.date} · {acc(t.account_id)?.name}
                    {t.status !== 'normal' && (
                      <span className={`ml-2 rounded px-1.5 py-0.5 ${BADGE[t.status]}`}>{STATUS[t.status]}</span>
                    )}
                  </div>
                </div>
                <div className="font-medium"><Money cents={t.amount} currency={acc(t.account_id)?.currency ?? 'EUR'} /></div>
                <button className="text-sm underline" onClick={() => setEditing(t)}>Modifier</button>
              </div>
            </SwipeRow>
          </li>
        ))}
      </ul>
      {undo.bar}
    </div>
  )
}

function ExpenseForm({ initial, accounts, cats, onClose }: {
  initial: Transaction | null
  accounts: Account[]
  cats: { id: string; name: string }[]
  onClose: () => void
}) {
  const [amount, setAmount] = useState(initial ? fromCents(initial.amount) : '')
  const [date, setDate] = useState(initial?.date ?? today())
  const [accountId, setAccountId] = useState(initial?.account_id ?? accounts[0].id)
  const [categoryId, setCategoryId] = useState(initial?.category_id ?? cats[0]?.id ?? '')
  const [note, setNote] = useState(initial?.note ?? '')
  const [status, setStatus] = useState<Status>(initial?.status ?? 'normal')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const cents = toCents(amount)
    if (!cents || cents <= 0) return alert('Montant invalide')
    await save('transactions', {
      id: initial?.id ?? uid(), updated_at: 0, deleted_at: null,
      amount: cents, date, account_id: accountId, category_id: categoryId, note, status,
    })
    onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-emerald-700 p-3">
      <div className="grid grid-cols-2 gap-3">
        <label>Montant<input className={input} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></label>
        <label>Date<input type="date" className={input} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label>Compte
          <select className={input} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
          </select>
        </label>
        <label>Catégorie
          <select className={input} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      </div>
      <label className="block">Note<input className={input} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <label className="block">Statut
        <select className={input} value={status} onChange={(e) => setStatus(e.target.value as Status)}>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <div className="flex gap-2">
        <button className={primary} type="submit">Enregistrer</button>
        <button className={ghost} type="button" onClick={onClose}>Annuler</button>
      </div>
    </form>
  )
}

/* ---------------- Comptes ---------------- */

function Accounts() {
  const accounts = useLiveQuery(() => db.accounts.filter((a) => !a.deleted_at).toArray(), []) ?? []
  const txs = useLiveQuery(() => db.transactions.filter((t) => !t.deleted_at).toArray(), []) ?? []
  const orders = useLiveQuery(() => db.orders.filter((o) => !o.deleted_at).toArray(), []) ?? []
  const [name, setName] = useState('')
  const [type, setType] = useState<AccountType>('courant')
  const [currency, setCurrency] = useState('EUR')
  const [broker, setBroker] = useState('')
  const [balance, setBalance] = useState('')
  const [date, setDate] = useState(`${new Date().getFullYear()}-01-01`)

  // Solde = départ − dépenses − frais de courtage et TTF des ordres.
  const balanceOf = (a: Account) =>
    a.opening_balance
    - txs.filter((t) => t.account_id === a.id && t.date >= a.opening_date).reduce((s, t) => s + t.amount, 0)
    - orders.filter((o) => o.account_id === a.id && o.date >= a.opening_date).reduce((s, o) => s + o.fees + o.tax, 0)

  const totals = useMemo(() => {
    const m = new Map<string, { dispo: number; investi: number }>()
    for (const a of accounts) {
      const e = m.get(a.currency) ?? { dispo: 0, investi: 0 }
      if (a.type === 'pea') e.investi += balanceOf(a)
      else e.dispo += balanceOf(a)
      m.set(a.currency, e)
    }
    return [...m.entries()]
  }, [accounts, txs, orders])

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    await save('accounts', {
      id: uid(), updated_at: 0, deleted_at: null,
      name: name.trim(), type, currency, opening_balance: toCents(balance || '0'), opening_date: date,
      broker: type === 'pea' ? broker || guessBroker(name)?.id : undefined,
    })
    setName(''); setBalance(''); setBroker('')
  }

  function del(a: Account) {
    const nTx = txs.filter((t) => t.account_id === a.id).length
    const nOrd = orders.filter((o) => o.account_id === a.id).length
    const extra = nTx + nOrd > 0
      ? `\n\nCela supprimera aussi ${nTx} dépense(s) et ${nOrd} ordre(s) liés à ce compte.`
      : ''
    if (confirm(`Supprimer « ${a.name} » ?${extra}`)) removeAccount(a)
  }

  return (
    <div className="space-y-4">
      <section className="space-y-1 rounded-lg border border-stone-200 p-3 dark:border-stone-700">
        <h2 className="font-semibold">Mes avoirs</h2>
        {totals.length === 0 && <p className="text-sm opacity-70">Aucun compte pour l’instant.</p>}
        {totals.map(([cur, t]) => (
          <div key={cur} className="grid grid-cols-3 text-sm">
            <div>Disponible<br /><b><Money cents={t.dispo} currency={cur} /></b></div>
            <div>Investi<br /><b><Money cents={t.investi} currency={cur} /></b></div>
            <div>Total<br /><b><Money cents={t.dispo + t.investi} currency={cur} /></b></div>
          </div>
        ))}
      </section>

      <ul className="divide-y divide-stone-200 dark:divide-stone-700">
        {accounts.map((a) => (
          <li key={a.id}>
            <SwipeRow onSwipe={() => del(a)}>
              <div className="flex items-center justify-between py-3">
                <div>
                  {a.name}
                  <div className="text-xs opacity-70">
                    {TYPES[a.type]} · {a.currency}
                    {a.type === 'pea' && getBroker(brokerIdOf(a)) && <> · {getBroker(brokerIdOf(a))!.name}</>}
                  </div>
                </div>
                <b><Money cents={balanceOf(a)} currency={a.currency} /></b>
              </div>
            </SwipeRow>
          </li>
        ))}
      </ul>

      <form onSubmit={add} className="space-y-3 rounded-lg border border-stone-200 p-3 dark:border-stone-700">
        <h2 className="font-semibold">Nouveau compte</h2>
        <input className={input} placeholder="Nom (ex : Boursorama)" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="grid grid-cols-2 gap-3">
          <select className={input} value={type} onChange={(e) => setType(e.target.value as AccountType)}>
            {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select className={input} value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
          </select>
          {type === 'pea' && (
            <select className={`${input} col-span-2`} value={broker} onChange={(e) => setBroker(e.target.value)}>
              <option value="">Courtier : détecter d’après le nom</option>
              {BROKERS.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              <option value="autre">Autre (frais à saisir)</option>
            </select>
          )}
          <label>Solde de départ<input className={input} inputMode="decimal" value={balance} onChange={(e) => setBalance(e.target.value)} /></label>
          <label>Au<input type="date" className={input} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        </div>
        <button className={primary} type="submit">Créer le compte</button>
      </form>
    </div>
  )
}
