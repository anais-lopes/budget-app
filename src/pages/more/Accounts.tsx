import { useState } from 'react'
import { removeAccount, save, uid, type Account, type AccountType } from '../../data/db'
import { fromCents, toCents, type Data } from '../../data/data'
import { AmountInput, Card, cls, Sheet } from '../../components/ui'
import { guessBroker } from '../../core/brokers'

const LABELS: Record<AccountType, string> = {
  courant: 'Compte courant', epargne: 'Épargne', pea: 'PEA (ancien)', especes: 'Espèces',
  titres: 'Compte-titres', assurance_vie: 'Assurance-vie', autre: 'Autre',
}
// 'pea' reste connu pour les anciens comptes, mais le PEA se gère désormais dans « Investir ».
const CREATABLE: AccountType[] = ['courant', 'epargne', 'especes', 'titres', 'assurance_vie', 'autre']
const CURRENCIES = ['EUR', 'AED', 'USD', 'GBP', 'CHF', 'CAD']
// Teintes assez foncées pour que le texte blanc reste lisible
const ACCOUNT_COLORS = ['#6D4AE0', '#1F6FB5', '#0E8A8A', '#2E8B57', '#B4457A', '#C2662D', '#C0392B', '#475569']
const BANK_SUGGESTIONS = ['Boursorama', 'Fortuneo', 'Trade Republic']

/** Gestion des comptes : création, modification, suppression. Les soldes sont affichés sur l'accueil. */
export default function Accounts({ d }: { d: Data }) {
  const [form, setForm] = useState<Account | 'new' | null>(null)

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Mes comptes</h2>
        <button className="text-sm text-accent" onClick={() => setForm('new')}>+ Nouveau compte</button>
      </div>

      {d.accounts.length > 0 && (
        <Card className="divide-y divide-white/5 !py-1">
          {d.accounts.map((a) => (
            <button key={a.id} onClick={() => setForm(a)} className="flex w-full items-center gap-3 py-3 text-left">
              <span className="h-3 w-3 shrink-0 rounded-full bg-card2" style={a.color ? { background: a.color } : undefined} />
              <span className="flex-1 truncate">{a.name}</span>
              <span className="text-muted" aria-hidden="true">›</span>
            </button>
          ))}
        </Card>
      )}

      {form && (
        <Sheet title={form === 'new' ? 'Nouveau compte' : 'Modifier le compte'} onClose={() => setForm(null)}>
          <AccountForm d={d} initial={form === 'new' ? null : form} onDone={() => setForm(null)} />
        </Sheet>
      )}
    </div>
  )
}

/* ---------- Création / modification ---------- */

function AccountForm({ d, initial, onDone }: { d: Data; initial: Account | null; onDone: () => void }) {
  const [name, setName] = useState(initial?.name ?? '')
  const [type, setType] = useState<AccountType>(initial?.type ?? 'courant')
  const [currency, setCurrency] = useState(initial?.currency ?? 'EUR')
  const [balance, setBalance] = useState(initial ? fromCents(initial.opening_balance) : '')
  const [date, setDate] = useState(initial?.opening_date ?? `${new Date().getFullYear()}-01-01`)
  const [bank, setBank] = useState(initial?.bank ?? '')
  const [color, setColor] = useState(initial?.color ?? '')
  const guessed = guessBroker(name)?.short ?? ''
  const bankOptions = [...new Set([...BANK_SUGGESTIONS, ...d.accounts.map((a) => a.bank?.trim() ?? '')].filter(Boolean))]
  const [confirmDel, setConfirmDel] = useState(false)

  // Changer la devise d'un compte qui a déjà des mouvements fausserait tous ses montants.
  const used = !!initial && (
    d.txs.some((t) => t.account_id === initial.id) ||
    d.transfers.some((x) => x.from_id === initial.id || x.to_id === initial.id) ||
    d.recurrings.some((r) => r.account_id === initial.id || r.to_account_id === initial.id)
  )
  const types = initial && !CREATABLE.includes(initial.type) ? [initial.type, ...CREATABLE] : CREATABLE

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    const opening = toCents(balance || '0')
    await save('accounts', {
      id: initial?.id ?? uid(), updated_at: 0, deleted_at: null,
      name: name.trim(), type, currency, opening_balance: Number.isNaN(opening) ? 0 : opening, opening_date: date,
      bank: bank.trim() || undefined, color: color || undefined,
    })
    onDone()
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <input className={cls.input} placeholder="Nom (ex : Livret A)" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      <input list="banks-list" className={cls.input} placeholder={guessed ? `Banque : ${guessed} (détectée)` : 'Banque (ex : Boursorama)'}
        value={bank} onChange={(e) => setBank(e.target.value)} />
      <datalist id="banks-list">{bankOptions.map((b) => <option key={b} value={b} />)}</datalist>

      <div>
        <span className={cls.label}>Couleur</span>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-label="Aucune couleur" onClick={() => setColor('')}
            className={`h-9 w-9 rounded-full bg-card2 text-muted ${color === '' ? 'ring-2 ring-accent' : ''}`}>∅</button>
          {ACCOUNT_COLORS.map((c) => (
            <button key={c} type="button" aria-label={`Couleur ${c}`} onClick={() => setColor(c)} style={{ background: c }}
              className={`h-9 w-9 rounded-full ${color === c ? 'ring-2 ring-white ring-offset-2 ring-offset-card' : ''}`} />
          ))}
        </div>
      </div>

      <div className={`rounded-2xl p-4 ${color ? 'text-white' : 'bg-card2'}`} style={color ? { background: color } : undefined}>
        <div className="font-medium">{name.trim() || 'Nom du compte'}</div>
        <div className={`text-xs ${color ? 'text-white/75' : 'text-muted'}`}>{bank.trim() || guessed || 'Sans banque'} · {LABELS[type]}</div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <select className={cls.input} value={type} onChange={(e) => setType(e.target.value as AccountType)}>
          {types.map((k) => <option key={k} value={k}>{LABELS[k]}</option>)}
        </select>
        <select className={`${cls.input} disabled:opacity-50`} value={currency} disabled={used} onChange={(e) => setCurrency(e.target.value)}>
          {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
        </select>
        <label><span className={cls.label}>Solde de départ</span>
          <AmountInput value={balance} currency={currency} onChange={setBalance} /></label>
        <label><span className={cls.label}>Au</span>
          <input type="date" className={cls.input} value={date} onChange={(e) => setDate(e.target.value)} /></label>
      </div>
      {used && <p className="text-xs text-muted">La devise ne peut plus être changée : ce compte a déjà des opérations.</p>}
      {(type === 'titres' || type === 'assurance_vie') && (
        <p className="text-xs text-muted">Pour ce type de compte, mets à jour le solde de départ (et sa date) pour refléter la valeur actuelle.</p>
      )}
      <div className="flex gap-2">
        <button className={`${cls.primary} flex-1`} type="submit">{initial ? 'Enregistrer' : 'Créer le compte'}</button>
        {initial && !confirmDel && <button type="button" className={cls.danger} onClick={() => setConfirmDel(true)}>Supprimer</button>}
        {initial && confirmDel && (
          <button type="button" className={cls.danger} onClick={async () => { await removeAccount(initial); onDone() }}>Confirmer ?</button>
        )}
      </div>
      {initial && confirmDel && <p className="text-xs text-muted">Ses opérations ne seront plus affichées.</p>}
    </form>
  )
}
