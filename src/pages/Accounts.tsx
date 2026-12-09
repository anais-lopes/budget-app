import { useMemo, useState } from 'react'
import { removeAccount, save, uid, type Account, type AccountType } from '../db'
import { balanceOf, fmtDay, shiftMonth, signed, toCents, today, fromCents, type Data } from '../data'
import { Card, cls, Confirm, Money, Sheet } from '../ui'
import SwipeRow from '../components/SwipeRow'
import { guessBroker } from '../brokers'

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

/** Banque d'un compte : celle saisie, sinon devinée d'après le nom (ex : « Livret A Boursorama »). */
const bankOf = (a: Pick<Account, 'name' | 'bank'>) => a.bank?.trim() || guessBroker(a.name)?.short || ''

function groupByBank(accounts: Account[]) {
  const m = new Map<string, { key: string; label: string; accs: Account[] }>()
  for (const a of accounts) {
    const label = bankOf(a)
    const key = label.toLowerCase()
    const g = m.get(key) ?? { key, label, accs: [] }
    g.accs.push(a)
    m.set(key, g)
  }
  // banques par ordre alphabétique, comptes sans banque à la fin
  return [...m.values()].sort((x, y) => (x.label === '' ? 1 : y.label === '' ? -1 : x.label.localeCompare(y.label, 'fr')))
}

export default function Accounts({ d }: { d: Data }) {
  const [detail, setDetail] = useState<Account | null>(null)
  const [form, setForm] = useState<Account | 'new' | null>(null)
  const [toDelete, setToDelete] = useState<Account | null>(null)
  const groups = useMemo(() => groupByBank(d.accounts), [d.accounts])
  const totalsOf = (accs: Account[]) => {
    const m = new Map<string, number>()
    for (const a of accs) m.set(a.currency, (m.get(a.currency) ?? 0) + balanceOf(a, d.txs, d.transfers))
    return [...m.entries()]
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Mes comptes</h2>
        <button className="text-sm text-accent" onClick={() => setForm('new')}>+ Nouveau compte</button>
      </div>

      {d.accounts.length === 0 && <Card className="text-center text-muted">Aucun compte pour l’instant.</Card>}

      {groups.map((g) => (
        <div key={g.key} className="space-y-3">
          {(groups.length > 1 || g.label) && (
            <div className="flex items-baseline justify-between px-1 pt-1">
              <h3 className="text-sm font-semibold">{g.label || 'Autres comptes'}</h3>
              <span className="text-sm text-muted">
                {totalsOf(g.accs).map(([cur, cents], i) => (
                  <span key={cur}>{i > 0 && ' · '}<Money cents={cents} currency={cur} /></span>
                ))}
              </span>
            </div>
          )}
          {g.accs.map((a) => (
            <SwipeRow key={a.id} bg="bg-bg" className="rounded-2xl" onSwipe={() => setToDelete(a)}>
              <button className="block w-full text-left" onClick={() => setDetail(a)}>
                <Card className={`flex items-center justify-between ${a.color ? 'text-white' : ''}`} style={a.color ? { background: a.color } : undefined}>
                  <div>
                    <div className="font-medium">{a.name}</div>
                    <div className={`text-xs ${a.color ? 'text-white/75' : 'text-muted'}`}>{LABELS[a.type]} · {a.currency}</div>
                  </div>
                  <Money cents={balanceOf(a, d.txs, d.transfers)} currency={a.currency} className="text-lg font-semibold" />
                </Card>
              </button>
            </SwipeRow>
          ))}
        </div>
      ))}

      {toDelete && (() => {
        const nTx = d.txs.filter((t) => t.account_id === toDelete.id).length
        const nTr = d.transfers.filter((x) => x.from_id === toDelete.id || x.to_id === toDelete.id).length
        const links = nTx + nTr > 0 ? ` Ses ${nTx} opération(s) et ${nTr} virement(s) seront aussi supprimés.` : ''
        return (
          <Confirm
            title="Supprimer le compte ?"
            message={`« ${toDelete.name} » sera supprimé.${links}`}
            onYes={async () => { await removeAccount(toDelete); setToDelete(null) }}
            onNo={() => setToDelete(null)}
          />
        )
      })()}

      {detail && (
        <Sheet title={detail.name} onClose={() => setDetail(null)}>
          <AccountDetail a={detail} d={d} onEdit={() => { setForm(detail); setDetail(null) }} />
        </Sheet>
      )}
      {form && (
        <Sheet title={form === 'new' ? 'Nouveau compte' : 'Modifier le compte'} onClose={() => setForm(null)}>
          <AccountForm d={d} initial={form === 'new' ? null : form} onDone={() => setForm(null)} />
        </Sheet>
      )}
    </div>
  )
}

/* ---------- Détail : solde, évolution, historique ---------- */

function AccountDetail({ a, d, onEdit }: { a: Account; d: Data; onEdit: () => void }) {
  const on = today()
  const points = useMemo(() => {
    const cur = on.slice(0, 7)
    return Array.from({ length: 6 }, (_, k) => {
      const m = shiftMonth(cur, k - 5)
      const end = k === 5 ? on : `${m}-${String(new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate()).padStart(2, '0')}`
      return { label: new Intl.DateTimeFormat('fr-FR', { month: 'short' }).format(new Date(+m.slice(0, 4), +m.slice(5, 7) - 1, 1)).replace('.', ''), value: balanceOf(a, d.txs, d.transfers, end) }
    })
  }, [a, d.txs, d.transfers, on])

  const moves = useMemo(() => {
    const out: { id: string; date: string; label: string; cents: number; transfer: boolean }[] = []
    for (const t of d.txs) {
      if (t.account_id === a.id && t.date >= a.opening_date)
        out.push({ id: t.id, date: t.date, label: t.note || d.catById.get(t.category_id)?.name || '?', cents: signed(t), transfer: false })
    }
    for (const x of d.transfers) {
      if (x.date < a.opening_date) continue
      if (x.from_id === a.id) out.push({ id: x.id, date: x.date, label: `Virement vers ${d.accById.get(x.to_id)?.name ?? '?'}`, cents: -x.amount, transfer: true })
      if (x.to_id === a.id) out.push({ id: x.id + '+', date: x.date, label: `Virement depuis ${d.accById.get(x.from_id)?.name ?? '?'}`, cents: x.to_amount, transfer: true })
    }
    return out.sort((p, q) => q.date.localeCompare(p.date)).slice(0, 30)
  }, [a, d])

  return (
    <div className="space-y-4">
      <div>
        <Money cents={points[5].value} currency={a.currency} className="text-4xl font-semibold" />
        <div className="text-sm text-muted">{LABELS[a.type]} · {a.currency}</div>
      </div>
      <BalanceChart points={points} />
      <div>
        <p className="mb-1 text-sm text-muted">Historique</p>
        {moves.length === 0 && <p className="py-2 text-muted">Aucun mouvement.</p>}
        <div className="divide-y divide-white/5">
          {moves.map((m) => (
            <div key={m.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <div className="truncate">{m.label}</div>
                <div className="text-xs text-muted">{fmtDay(m.date)}</div>
              </div>
              <Money cents={m.cents} currency={a.currency} tone={m.transfer ? 'signed' : 'gain'} className="shrink-0 font-medium" />
            </div>
          ))}
        </div>
      </div>
      <button className={`${cls.ghost} w-full`} onClick={onEdit}>Modifier le compte</button>
    </div>
  )
}

function BalanceChart({ points }: { points: { label: string; value: number }[] }) {
  const W = 300, H = 110, top = 12, bottom = 22
  const vals = points.map((p) => p.value)
  const min = Math.min(...vals), span = Math.max(...vals) - min || 1
  const xy = points.map((p, i) => [10 + (i * (W - 20)) / (points.length - 1), top + (1 - (p.value - min) / span) * (H - top - bottom)] as const)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Évolution du solde sur 6 mois">
      <polyline points={xy.map(([x, y]) => `${x},${y}`).join(' ')} fill="none" stroke="#A78BFA" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {xy.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r="3" fill="#A78BFA" />
          <text x={x} y={H - 6} textAnchor="middle" fontSize="10" fill={i === points.length - 1 ? '#F5F7FA' : '#9BA9BB'}>{points[i].label}</text>
        </g>
      ))}
    </svg>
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
      <input className={cls.input} placeholder="Nom (ex : Boursorama)" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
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
          <input className={cls.input} inputMode="decimal" value={balance} onChange={(e) => setBalance(e.target.value)} /></label>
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
