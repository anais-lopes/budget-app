import { useState } from 'react'
import { remove, save, uid, type Goal } from '../../data/db'
import { balanceOf, fromCents, toCents, today, type Data } from '../../data/data'
import { goalStats } from '../../core/goals'
import { AmountInput, Card, cls, Money, Sheet } from '../../components/ui'

const CURRENCIES = ['EUR', 'AED', 'USD', 'GBP', 'CHF', 'CAD']
const fmtDate = (d: string) => new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)).toLocaleDateString('fr-FR')

type Open = { type: 'form'; goal: Goal | null } | { type: 'add'; goal: Goal } | null

/** Objectifs d'épargne : progression, échéance et effort mensuel à fournir. */
export default function Goals({ d }: { d: Data }) {
  const [open, setOpen] = useState<Open>(null)
  const on = today()
  const goals = [...d.goals].sort((a, b) => (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') || a.name.localeCompare(b.name, 'fr'))

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Objectifs d’épargne</h2>
        <button className="text-sm text-accent" onClick={() => setOpen({ type: 'form', goal: null })}>+ Nouvel objectif</button>
      </div>

      {goals.length === 0 && (
        <Card className="py-8 text-center">
          <p className="mb-1 text-lg font-medium">Aucun objectif pour l’instant</p>
          <p className="mb-4 text-sm text-muted">Voyage, apport, fonds d’urgence… fixe un montant et une échéance : tu verras combien mettre de côté chaque mois.</p>
          <button className={cls.primary} onClick={() => setOpen({ type: 'form', goal: null })}>Créer un objectif</button>
        </Card>
      )}

      {goals.map((g) => {
        const acc = g.account_id ? d.accById.get(g.account_id) : undefined
        const saved = acc ? balanceOf(acc, d.txs, d.transfers) : g.saved
        const s = goalStats(g, saved, on)
        return (
          <Card key={g.id} className="space-y-2">
            <button className="block w-full text-left" onClick={() => setOpen({ type: 'form', goal: g })}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate font-medium">{g.name}</span>
                <span className={`shrink-0 text-sm ${s.done ? 'text-pos' : 'text-muted'}`}>{s.done ? 'Atteint' : `${Math.floor(s.ratio * 100)} %`}</span>
              </div>
              <div className="mt-2 h-2 rounded-full bg-card2">
                <div className={`h-2 rounded-full ${s.done ? 'bg-pos' : 'bg-accent'}`} style={{ width: `${s.ratio * 100}%` }} />
              </div>
              <p className="mt-2 text-sm text-muted">
                <Money cents={saved} currency={g.currency} className="text-ink" /> sur <Money cents={g.target} currency={g.currency} />
                {g.deadline && <> · d’ici le {fmtDate(g.deadline)}</>}
              </p>
            </button>

            {s.perMonth !== null && s.monthsLeft !== null && (
              <div className="flex items-baseline justify-between border-t border-white/5 pt-2 text-sm">
                <span className="text-muted">À mettre de côté ({s.monthsLeft} mois)</span>
                <span className="font-medium"><Money cents={s.perMonth} currency={g.currency} /> / mois</span>
              </div>
            )}
            {s.overdue && <p className="border-t border-white/5 pt-2 text-sm text-neg">Échéance dépassée : il manque <Money cents={s.remaining} currency={g.currency} />.</p>}

            <div className="flex items-center justify-between text-sm">
              {acc
                ? <span className="text-xs text-muted">Suit le solde de « {acc.name} »</span>
                : <button className="text-accent" onClick={() => setOpen({ type: 'add', goal: g })}>+ Versement</button>}
              {!s.done && !s.overdue && s.remaining > 0 && !g.deadline && (
                <span className="text-xs text-muted">Reste <Money cents={s.remaining} currency={g.currency} /></span>
              )}
            </div>
          </Card>
        )
      })}

      {open?.type === 'form' && (
        <Sheet title={open.goal ? 'Modifier l’objectif' : 'Nouvel objectif'} onClose={() => setOpen(null)}>
          <GoalForm d={d} initial={open.goal} onClose={() => setOpen(null)} />
        </Sheet>
      )}
      {open?.type === 'add' && (
        <Sheet title={open.goal.name} onClose={() => setOpen(null)} compact>
          <AddSavings goal={open.goal} onClose={() => setOpen(null)} />
        </Sheet>
      )}
    </div>
  )
}

/* ---------- Versement manuel ---------- */

function AddSavings({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const [amount, setAmount] = useState('')
  const [error, setError] = useState('')

  async function apply(sign: 1 | -1) {
    const c = toCents(amount)
    if (!(c > 0)) return setError('Saisis un montant valide.')
    await save('goals', { ...goal, saved: Math.max(0, goal.saved + sign * c) })
    onClose()
  }

  return (
    <div className="space-y-3">
      <div>
        <span className={cls.label}>Montant ({goal.currency})</span>
        <AmountInput value={amount} currency={goal.currency} autoFocus onChange={(v) => { setAmount(v); setError('') }} />
      </div>
      {error && <p className="text-sm text-neg">{error}</p>}
      <div className="flex gap-2">
        <button className={`${cls.primary} flex-1`} onClick={() => apply(1)}>Ajouter</button>
        <button className={`${cls.ghost} flex-1`} onClick={() => apply(-1)}>Retirer</button>
      </div>
    </div>
  )
}

/* ---------- Création / modification ---------- */

function GoalForm({ d, initial, onClose }: { d: Data; initial: Goal | null; onClose: () => void }) {
  const [name, setName] = useState(initial?.name ?? '')
  const [target, setTarget] = useState(initial ? fromCents(initial.target) : '')
  const [deadline, setDeadline] = useState(initial?.deadline ?? '')
  const [accountId, setAccountId] = useState(initial?.account_id ?? '')
  const [currency, setCurrency] = useState(initial?.currency ?? d.accounts[0]?.currency ?? 'EUR')
  const [saved, setSaved] = useState(initial ? fromCents(initial.saved) : '')
  const [error, setError] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)

  const acc = d.accById.get(accountId)
  const cur = acc?.currency ?? currency

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const t = toCents(target)
    if (!name.trim()) return setError('Donne un nom à l’objectif.')
    if (!(t > 0)) return setError('Saisis un montant cible valide.')
    const s = saved.trim() ? toCents(saved) : 0
    if (Number.isNaN(s) || s < 0) return setError('Montant déjà épargné invalide.')
    await save('goals', {
      id: initial?.id ?? uid(), updated_at: 0, deleted_at: null,
      name: name.trim(), target: t, currency: cur, deadline: deadline || null,
      account_id: accountId || null, saved: s,
    })
    onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block"><span className={cls.label}>Nom</span>
        <input className={cls.input} value={name} onChange={(e) => { setName(e.target.value); setError('') }} placeholder="Ex : Voyage, apport, fonds d’urgence" autoFocus /></label>

      <div>
        <span className={cls.label}>Montant cible ({cur})</span>
        <AmountInput value={target} currency={cur} onChange={(v) => { setTarget(v); setError('') }} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label><span className={cls.label}>Échéance (optionnel)</span>
          <input type="date" className={cls.input} value={deadline} min={today()} onChange={(e) => setDeadline(e.target.value)} /></label>
        <label><span className={cls.label}>Devise</span>
          <select className={`${cls.input} disabled:opacity-50`} value={cur} disabled={!!acc} onChange={(e) => setCurrency(e.target.value)}>
            {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
          </select></label>
      </div>

      <label className="block"><span className={cls.label}>Compte lié (optionnel)</span>
        <select className={cls.input} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          <option value="">Aucun : je note mes versements moi-même</option>
          {d.accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
        </select>
      </label>

      {acc ? (
        <p className="text-xs text-muted">La progression suit le solde de « {acc.name} ». Évite de lier deux objectifs au même compte : ils compteraient la même somme.</p>
      ) : (
        <div>
          <span className={cls.label}>Déjà épargné ({cur})</span>
          <AmountInput value={saved} currency={cur} onChange={setSaved} />
        </div>
      )}

      {error && <p className="text-sm text-neg">{error}</p>}

      <div className="flex gap-2 pt-1">
        <button className={`${cls.primary} flex-1`} type="submit">Enregistrer</button>
        {initial && !confirmDel && <button type="button" className={cls.danger} onClick={() => setConfirmDel(true)}>Supprimer</button>}
        {initial && confirmDel && <button type="button" className={cls.danger} onClick={async () => { await remove('goals', initial); onClose() }}>Confirmer ?</button>}
      </div>
    </form>
  )
}
