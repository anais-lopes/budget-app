import { useState } from 'react'
import { remove, save, uid, type Account, type AccountType } from '../db'
import { assetsByCurrency, balanceOf, toCents, type Data } from '../data'
import { Card, Confirm, cls, Money, Sheet } from '../ui'

const TYPES: Record<AccountType, string> = { courant: 'Compte courant', epargne: 'Épargne', pea: 'PEA', especes: 'Espèces' }
const CURRENCIES = ['EUR', 'AED', 'USD', 'GBP', 'CHF', 'CAD']

export default function Wealth({ d }: { d: Data }) {
  const [adding, setAdding] = useState(false)
  const [toDelete, setToDelete] = useState<Account | null>(null)
  const totals = assetsByCurrency(d.accounts, d.txs)

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <p className="text-sm text-muted">Mes avoirs</p>
        {totals.length === 0 && <p className="text-muted">Aucun compte pour l’instant.</p>}
        {totals.map(([cur, t]) => (
          <div key={cur} className="grid grid-cols-3 gap-2 text-sm">
            <div><span className="text-muted">Disponible</span><br /><Money cents={t.dispo} currency={cur} className="font-medium" /></div>
            <div><span className="text-muted">Investi</span><br /><Money cents={t.investi} currency={cur} className="font-medium" /></div>
            <div><span className="text-muted">Total</span><br /><Money cents={t.dispo + t.investi} currency={cur} className="font-semibold" /></div>
          </div>
        ))}
      </Card>

      <div className="space-y-2">
        {d.accounts.map((a) => (
          <Card key={a.id} className="flex items-center justify-between">
            <div>
              <div className="font-medium">{a.name}</div>
              <div className="text-xs text-muted">{TYPES[a.type]} · {a.currency}</div>
            </div>
            <div className="flex items-center gap-3">
              <Money cents={balanceOf(a, d.txs)} currency={a.currency} className="text-lg font-semibold" />
              <button className="p-1 text-sm text-muted" onClick={() => setToDelete(a)} aria-label={`Supprimer ${a.name}`}>✕</button>
            </div>
          </Card>
        ))}
      </div>

      <button className={`${cls.primary} w-full`} onClick={() => setAdding(true)}>Nouveau compte</button>

      {adding && <Sheet title="Nouveau compte" onClose={() => setAdding(false)}><AccountForm onDone={() => setAdding(false)} /></Sheet>}
      {toDelete && (
        <Confirm
          title="Supprimer le compte ?"
          message={`« ${toDelete.name} » et ses dépenses ne seront plus affichés.`}
          onNo={() => setToDelete(null)}
          onYes={async () => { await remove('accounts', toDelete); setToDelete(null) }}
        />
      )}
    </div>
  )
}

function AccountForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('')
  const [type, setType] = useState<AccountType>('courant')
  const [currency, setCurrency] = useState('EUR')
  const [balance, setBalance] = useState('')
  const [date, setDate] = useState(`${new Date().getFullYear()}-01-01`)

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    const opening = toCents(balance || '0')
    await save('accounts', {
      id: uid(), updated_at: 0, deleted_at: null,
      name: name.trim(), type, currency, opening_balance: Number.isNaN(opening) ? 0 : opening, opening_date: date,
    })
    onDone()
  }

  return (
    <form onSubmit={add} className="space-y-3">
      <input className={cls.input} placeholder="Nom (ex : Boursorama)" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      <div className="grid grid-cols-2 gap-3">
        <select className={cls.input} value={type} onChange={(e) => setType(e.target.value as AccountType)}>
          {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className={cls.input} value={currency} onChange={(e) => setCurrency(e.target.value)}>
          {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
        </select>
        <label><span className={cls.label}>Solde de départ</span>
          <input className={cls.input} inputMode="decimal" value={balance} onChange={(e) => setBalance(e.target.value)} /></label>
        <label><span className={cls.label}>Au</span>
          <input type="date" className={cls.input} value={date} onChange={(e) => setDate(e.target.value)} /></label>
      </div>
      <button className={`${cls.primary} w-full`} type="submit">Créer le compte</button>
    </form>
  )
}
