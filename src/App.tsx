import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, save, remove, uid, type Account, type AccountType, type Status, type Transaction } from './db'
import { evalAmount, toCents } from './calc'

const Hidden = createContext(false)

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
const TYPES: Record<AccountType, string> = {
  courant: 'Compte courant', epargne: 'Épargne', pea: 'PEA', especes: 'Espèces',
  titres: 'Compte-titres', assurance_vie: 'Assurance-vie', autre: 'Autre',
}
const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'CAD']
const WITHDRAWAL_COLOR = '#0ea5e9'

const today = () => new Date().toISOString().slice(0, 10)
const fromCents = (c: number) => (c / 100).toString()
const fmt = (cents: number, currency: string) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency }).format(cents / 100)

/** Solde d'un compte : dépenses sorties, retraits entrants (pour les comptes Espèces). */
function balanceOf(a: Account, txs: Transaction[]) {
  return txs.reduce((s, t) => {
    if (t.date < a.opening_date) return s
    if (t.account_id === a.id) s -= t.amount
    if (t.cash_account_id === a.id) s += t.amount
    return s
  }, a.opening_balance)
}

function Money({ cents, currency }: { cents: number; currency: string }) {
  const hidden = useContext(Hidden)
  if (hidden) return <span>••••</span>
  return <span>{fmt(cents, currency)}</span>
}

const input = 'w-full rounded-md border border-stone-300 bg-white px-3 py-2 dark:border-stone-600 dark:bg-[#1c2d26]'
const btn = 'rounded-md px-3 py-2 font-medium'
const primary = `${btn} bg-emerald-700 text-white hover:bg-emerald-800`
const ghost = `${btn} border border-stone-300 dark:border-stone-600`

/** Champ montant : accepte des calculs (9+15) et affiche le résultat en direct. */
function AmountField({ label, value, onChange, currency = 'EUR', autoFocus }: {
  label: string
  value: string
  onChange: (v: string) => void
  currency?: string
  autoFocus?: boolean
}) {
  const v = evalAmount(value)
  const isCalc = /[-+*/x×÷()]/i.test(value.replace(/^\s*-/, ''))
  return (
    <label>
      {label}
      <input className={input} inputMode="text" placeholder="ex : 9+15" value={value}
        onChange={(e) => onChange(e.target.value)} autoFocus={autoFocus} />
      {value.trim() !== '' && v === null && (
        <span className="mt-1 block text-sm text-rose-600">Calcul invalide</span>
      )}
      {value.trim() !== '' && v !== null && isCalc && (
        <span className="mt-1 block text-sm font-medium text-emerald-700 dark:text-emerald-400">
          = {fmt(Math.round(v * 100), currency)}
        </span>
      )}
    </label>
  )
}

export default function App() {
  const [tab, setTab] = useState<'depenses' | 'cash' | 'comptes'>('depenses')
  const [hidden, setHidden] = useState(() => localStorage.getItem('hidden') === '1')
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('theme', dark ? 'dark' : 'light')
  }, [dark])
  useEffect(() => localStorage.setItem('hidden', hidden ? '1' : '0'), [hidden])

  const TABS = { depenses: 'Dépenses', cash: 'Cash', comptes: 'Comptes' } as const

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
          {(Object.keys(TABS) as (keyof typeof TABS)[]).map((t) => (
            <button key={t} onClick={() => setTab(t)}
              className={`${btn} flex-1 ${tab === t ? 'bg-emerald-700 text-white' : 'border border-stone-300 dark:border-stone-600'}`}>
              {TABS[t]}
            </button>
          ))}
        </nav>

        {tab === 'depenses' ? <Expenses /> : tab === 'cash' ? <Cash /> : <Accounts />}
      </div>
    </Hidden.Provider>
  )
}

/* ---------------- Dépenses ---------------- */

function Expenses() {
  const [month, setMonth] = useState(today().slice(0, 7))
  const [editing, setEditing] = useState<Transaction | 'new' | null>(null)

  const accounts = useLiveQuery(() => db.accounts.filter((a) => !a.deleted_at).toArray(), []) ?? []
  const cats = useLiveQuery(() => db.categories.filter((c) => !c.deleted_at).toArray(), []) ?? []
  const all = useLiveQuery(() => db.transactions.filter((t) => !t.deleted_at).toArray(), []) ?? []

  const list = useMemo(
    () => all.filter((t) => t.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date)),
    [all, month],
  )
  const acc = (id: string) => accounts.find((a) => a.id === id)
  const cat = (id: string) => cats.find((c) => c.id === id)

  // Les retraits ne sont pas des dépenses : exclus du récap
  const recap = useMemo(() => {
    const m = new Map<string, { catId: string; currency: string; total: number }>()
    for (const t of list) {
      if (t.cash_account_id) continue
      const cur = accounts.find((a) => a.id === t.account_id)?.currency ?? 'EUR'
      const k = `${t.category_id}|${cur}`
      const e = m.get(k) ?? { catId: t.category_id, currency: cur, total: 0 }
      e.total += t.amount
      m.set(k, e)
    }
    return [...m.values()].sort((a, b) => b.total - a.total)
  }, [list, accounts])
  const max = Math.max(1, ...recap.map((r) => r.total))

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
          <li key={t.id} className="flex items-center gap-3 py-3">
            <span className="h-8 w-1.5 rounded"
              style={{ background: t.cash_account_id ? WITHDRAWAL_COLOR : cat(t.category_id)?.color }} />
            <div className="min-w-0 flex-1">
              <div className="truncate">
                {t.cash_account_id
                  ? `Retrait → ${acc(t.cash_account_id)?.name ?? 'Espèces'}`
                  : t.note || cat(t.category_id)?.name}
              </div>
              <div className="text-xs opacity-70">
                {t.date} · {acc(t.account_id)?.name}
                {t.cash_account_id && t.note && <> · {t.note}</>}
                {t.status !== 'normal' && (
                  <span className={`ml-2 rounded px-1.5 py-0.5 ${BADGE[t.status]}`}>{STATUS[t.status]}</span>
                )}
              </div>
            </div>
            <div className="font-medium"><Money cents={t.amount} currency={acc(t.account_id)?.currency ?? 'EUR'} /></div>
            <button className="text-sm underline" onClick={() => setEditing(t)}>Modifier</button>
            <button className="text-sm text-rose-600 underline"
              onClick={() => confirm('Supprimer cette opération ?') && remove('transactions', t)}>Suppr.</button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ExpenseForm({ initial, accounts, cats, onClose, startAsWithdrawal = false }: {
  initial: Transaction | null
  accounts: Account[]
  cats: { id: string; name: string }[]
  onClose: () => void
  startAsWithdrawal?: boolean
}) {
  const [isWithdrawal, setIsWithdrawal] = useState(!!initial?.cash_account_id || startAsWithdrawal)
  const [amount, setAmount] = useState(initial ? fromCents(initial.amount) : '')
  const [date, setDate] = useState(initial?.date ?? today())
  const [accountId, setAccountId] = useState(
    initial?.account_id ??
      (startAsWithdrawal ? accounts.find((a) => a.type !== 'especes')?.id : undefined) ??
      accounts[0].id,
  )
  const [categoryId, setCategoryId] = useState(initial?.category_id || cats[0]?.id || '')
  const [cashId, setCashId] = useState(initial?.cash_account_id ?? '')
  const [note, setNote] = useState(initial?.note ?? '')
  const [status, setStatus] = useState<Status>(initial?.status ?? 'normal')

  const source = accounts.find((a) => a.id === accountId)
  // Un retrait part d'un compte non-espèces et arrive sur un compte Espèces de même devise
  const sources = isWithdrawal ? accounts.filter((a) => a.type !== 'especes') : accounts
  const cashOptions = accounts.filter((a) => a.type === 'especes' && a.currency === source?.currency)
  const cashEff = cashOptions.some((a) => a.id === cashId) ? cashId : cashOptions[0]?.id ?? ''

  function toggleWithdrawal(on: boolean) {
    setIsWithdrawal(on)
    if (on && source?.type === 'especes') {
      const first = accounts.find((a) => a.type !== 'especes')
      if (first) setAccountId(first.id)
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const cents = toCents(amount)
    if (!cents || cents <= 0) return alert('Montant invalide')
    if (isWithdrawal) {
      if (sources.length === 0) return alert('Un retrait doit partir d’un compte non-espèces.')
      if (!cashEff) return alert(`Crée d’abord un compte Espèces en ${source?.currency} dans l’onglet « Comptes ».`)
    }
    await save('transactions', {
      id: initial?.id ?? uid(), updated_at: 0, deleted_at: null,
      amount: cents, date, account_id: accountId,
      category_id: isWithdrawal ? '' : categoryId || cats[0]?.id || '',
      note, status,
      ...(isWithdrawal ? { cash_account_id: cashEff } : {}),
    })
    onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-emerald-700 p-3">
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={isWithdrawal} onChange={(e) => toggleWithdrawal(e.target.checked)} />
        Retrait d’espèces
      </label>
      <div className="grid grid-cols-2 gap-3">
        <AmountField label="Montant" value={amount} onChange={setAmount} currency={source?.currency} autoFocus />
        <label>Date<input type="date" className={input} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label>{isWithdrawal ? 'Retiré depuis' : 'Compte'}
          <select className={input} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {sources.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
          </select>
        </label>
        {isWithdrawal ? (
          <label>Vers (espèces)
            <select className={input} value={cashEff} onChange={(e) => setCashId(e.target.value)}>
              {cashOptions.length === 0 && <option value="">Aucun compte Espèces ({source?.currency})</option>}
              {cashOptions.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
        ) : (
          <label>Catégorie
            <select className={input} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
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

/* ---------------- Cash ---------------- */

function Cash() {
  const [month, setMonth] = useState(today().slice(0, 7))
  const [adding, setAdding] = useState(false)

  const accounts = useLiveQuery(() => db.accounts.filter((a) => !a.deleted_at).toArray(), []) ?? []
  const cats = useLiveQuery(() => db.categories.filter((c) => !c.deleted_at).toArray(), []) ?? []
  const txs = useLiveQuery(() => db.transactions.filter((t) => !t.deleted_at).toArray(), []) ?? []

  const cash = accounts.filter((a) => a.type === 'especes')
  const cashIds = new Set(cash.map((a) => a.id))

  if (cash.length === 0)
    return (
      <p className="rounded-md border border-dashed p-6 text-center">
        Crée un compte de type « Espèces » dans l’onglet « Comptes » pour suivre ton cash.
      </p>
    )

  const inMonth = txs.filter((t) => t.date.startsWith(month))
  const moves = inMonth
    .filter((t) => cashIds.has(t.account_id) || (t.cash_account_id && cashIds.has(t.cash_account_id)))
    .sort((a, b) => b.date.localeCompare(a.date))
  const cat = (id: string) => cats.find((c) => c.id === id)

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <input type="month" className={input} value={month} onChange={(e) => setMonth(e.target.value)} />
        <button className={primary} onClick={() => setAdding(true)}>Retrait</button>
      </div>

      {adding && <ExpenseForm initial={null} accounts={accounts} cats={cats} startAsWithdrawal onClose={() => setAdding(false)} />}

      {cash.map((c) => {
        const withdrawn = inMonth.filter((t) => t.cash_account_id === c.id).reduce((s, t) => s + t.amount, 0)
        const spent = inMonth.filter((t) => t.account_id === c.id).reduce((s, t) => s + t.amount, 0)
        return (
          <section key={c.id} className="space-y-2 rounded-lg border border-stone-200 p-3 dark:border-stone-700">
            <div className="flex items-baseline justify-between">
              <h2 className="font-semibold">{c.name}</h2>
              <b className="text-lg"><Money cents={balanceOf(c, txs)} currency={c.currency} /></b>
            </div>
            <div className="grid grid-cols-2 text-sm">
              <div>Retiré ce mois<br /><b><Money cents={withdrawn} currency={c.currency} /></b></div>
              <div>Dépensé ce mois<br /><b><Money cents={spent} currency={c.currency} /></b></div>
            </div>
          </section>
        )
      })}

      <ul className="divide-y divide-stone-200 dark:divide-stone-700">
        {moves.length === 0 && <li className="py-3 text-sm opacity-70">Aucun mouvement ce mois-ci.</li>}
        {moves.map((t) => {
          const isIn = !!t.cash_account_id && cashIds.has(t.cash_account_id)
          const c = cash.find((x) => x.id === (isIn ? t.cash_account_id : t.account_id))!
          return (
            <li key={t.id} className="flex items-center gap-3 py-3">
              <span className="h-8 w-1.5 rounded" style={{ background: isIn ? WITHDRAWAL_COLOR : cat(t.category_id)?.color }} />
              <div className="min-w-0 flex-1">
                <div className="truncate">{isIn ? 'Retrait' : t.note || cat(t.category_id)?.name}</div>
                <div className="text-xs opacity-70">{t.date} · {c.name}</div>
              </div>
              <div className={`font-medium ${isIn ? 'text-emerald-700 dark:text-emerald-400' : ''}`}>
                {isIn ? '+' : '−'} <Money cents={t.amount} currency={c.currency} />
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/* ---------------- Comptes ---------------- */

function Accounts() {
  const accounts = useLiveQuery(() => db.accounts.filter((a) => !a.deleted_at).toArray(), []) ?? []
  const txs = useLiveQuery(() => db.transactions.filter((t) => !t.deleted_at).toArray(), []) ?? []
  const [name, setName] = useState('')
  const [type, setType] = useState<AccountType>('courant')
  const [currency, setCurrency] = useState('EUR')
  const [balance, setBalance] = useState('')
  const [date, setDate] = useState(`${new Date().getFullYear()}-01-01`)

  const totals = useMemo(() => {
    const m = new Map<string, { dispo: number; investi: number }>()
    for (const a of accounts) {
      const e = m.get(a.currency) ?? { dispo: 0, investi: 0 }
      if (a.type === 'pea') e.investi += balanceOf(a, txs)
      else e.dispo += balanceOf(a, txs)
      m.set(a.currency, e)
    }
    return [...m.entries()]
  }, [accounts, txs])

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    const opening = balance.trim() ? toCents(balance) : 0
    if (Number.isNaN(opening)) return alert('Solde de départ invalide')
    await save('accounts', {
      id: uid(), updated_at: 0, deleted_at: null,
      name: name.trim(), type, currency, opening_balance: opening, opening_date: date,
    })
    setName(''); setBalance('')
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
          <li key={a.id} className="flex items-center justify-between py-3">
            <div>{a.name}<div className="text-xs opacity-70">{TYPES[a.type]} · {a.currency}</div></div>
            <div className="flex items-center gap-3">
              <b><Money cents={balanceOf(a, txs)} currency={a.currency} /></b>
              <button className="text-sm text-rose-600 underline"
                onClick={() => confirm(`Supprimer « ${a.name} » ?`) && remove('accounts', a)}>Suppr.</button>
            </div>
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
          <AmountField label="Solde de départ" value={balance} onChange={setBalance} currency={currency} />
          <label>Au<input type="date" className={input} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        </div>
        <button className={primary} type="submit">Créer le compte</button>
      </form>
    </div>
  )
}
