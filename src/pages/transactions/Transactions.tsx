import { useMemo, useState } from 'react'
import { remove, save, type Recurring, type Status, type Transaction, type Transfer } from '../../data/db'
import { fmtDay, isIncome, monthLabel, shiftMonth, sumByCurrency, toCents, today, type Data } from '../../data/data'
import { Card, cls, Icon, Money, STATUS, TransferRow, TxRow, useUndo } from '../../components/ui'
import Recurrings from './Recurrings'

type Item = { kind: 'tx'; t: Transaction } | { kind: 'tr'; t: Transfer }
type Kind = 'all' | 'depense' | 'revenu' | 'virement'
const PAGE = 150

export default function Transactions({ d, onEdit, onEditTr, onEditRec, onNewRec }: {
  d: Data
  onEdit: (t: Transaction) => void
  onEditTr: (t: Transfer) => void
  onEditRec: (r: Recurring) => void
  onNewRec: () => void
}) {
  const [sub, setSub] = useState<'historique' | 'recurrentes'>('historique')
  const [month, setMonth] = useState(today().slice(0, 7))
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<Kind>('all')
  const [panel, setPanel] = useState(false)
  const [status, setStatus] = useState<'all' | Status>('all')
  const [accountId, setAccountId] = useState('')
  const [catId, setCatId] = useState('')
  const [min, setMin] = useState('')
  const [max, setMax] = useState('')
  const [allTime, setAllTime] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  const undo = useUndo()

  async function delTx(t: Transaction) {
    await remove('transactions', t)
    undo('Opération supprimée', () => save('transactions', { ...t, deleted_at: null }))
  }
  async function delTr(t: Transfer) {
    await remove('transfers', t)
    undo('Virement supprimé', () => save('transfers', { ...t, deleted_at: null }))
  }

  const activeFilters = [status !== 'all', accountId, catId, min, max, allTime].filter(Boolean).length
  const reset = () => { setStatus('all'); setAccountId(''); setCatId(''); setMin(''); setMax(''); setAllTime(false) }

  const items = useMemo((): Item[] => {
    const needle = q.trim().toLowerCase()
    const minC = min ? toCents(min) : NaN
    const maxC = max ? toCents(max) : NaN
    const inRange = (c: number) => (Number.isNaN(minC) || c >= minC) && (Number.isNaN(maxC) || c <= maxC)
    const inPeriod = (date: string) => allTime || date.startsWith(month)
    const out: Item[] = []

    for (const t of d.txs) {
      if (!inPeriod(t.date) || kind === 'virement') continue
      if (kind !== 'all' && (kind === 'revenu') !== isIncome(t)) continue
      if (status !== 'all' && t.status !== status) continue
      if (accountId && t.account_id !== accountId) continue
      if (catId && t.category_id !== catId) continue
      if (!inRange(t.amount)) continue
      if (needle && !`${t.note} ${d.catById.get(t.category_id)?.name ?? ''} ${d.accById.get(t.account_id)?.name ?? ''}`.toLowerCase().includes(needle)) continue
      out.push({ kind: 'tx', t })
    }
    if (kind === 'all' || kind === 'virement') {
      for (const t of d.transfers) {
        if (!inPeriod(t.date) || status !== 'all' || catId) continue
        if (accountId && t.from_id !== accountId && t.to_id !== accountId) continue
        if (!inRange(t.amount)) continue
        if (needle && !`${t.note} ${d.accById.get(t.from_id)?.name ?? ''} ${d.accById.get(t.to_id)?.name ?? ''} virement`.toLowerCase().includes(needle)) continue
        out.push({ kind: 'tr', t })
      }
    }
    return out.sort((a, b) => b.t.date.localeCompare(a.t.date) || b.t.updated_at - a.t.updated_at)
  }, [d.txs, d.transfers, d.catById, d.accById, q, kind, status, accountId, catId, min, max, allTime, month])

  // Totaux des résultats affichés (les virements n'y comptent pas)
  const { inc, exp, curs } = useMemo(() => {
    const txs = items.flatMap((i) => (i.kind === 'tx' ? [i.t] : []))
    const inc = new Map(sumByCurrency(txs.filter(isIncome), d.accById))
    const exp = new Map(sumByCurrency(txs.filter((t) => !isIncome(t)), d.accById))
    return { inc, exp, curs: [...new Set([...inc.keys(), ...exp.keys()])] }
  }, [items, d.accById])

  const groups = useMemo(() => {
    const m = new Map<string, Item[]>()
    for (const it of items.slice(0, limit)) {
      const g = m.get(it.t.date)
      if (g) g.push(it)
      else m.set(it.t.date, [it])
    }
    return [...m.entries()]
  }, [items, limit])

  return (
    <div className="space-y-4">
      <div className="flex rounded-xl bg-card p-1">
        {([['historique', 'Historique'], ['recurrentes', 'Récurrentes']] as const).map(([id, label]) => (
          <button key={id} onClick={() => setSub(id)}
            className={`flex-1 rounded-lg py-2 text-sm ${sub === id ? 'bg-card2 text-ink' : 'text-muted'}`}>{label}</button>
        ))}
      </div>

      {sub === 'recurrentes' ? (
        <Recurrings d={d} onEdit={onEditRec} onNew={onNewRec} />
      ) : (
        <>
          {/* Période + totaux */}
          <div className="flex items-center justify-between rounded-2xl bg-card p-2">
            {allTime ? <span className="w-10" /> : (
              <button className="p-2 text-muted" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Mois précédent"><Icon name="left" /></button>
            )}
            <div className="text-center">
              <div className="font-medium capitalize">{allTime ? 'Toutes périodes' : monthLabel(month)}</div>
              <div className="text-sm">
                {curs.length === 0 ? <span className="text-muted">{items.length > 0 ? `${items.length} virement(s)` : '—'}</span> : curs.map((cur) => (
                  <div key={cur}>
                    <Money cents={inc.get(cur) ?? 0} currency={cur} tone="gain" />
                    <span className="text-muted"> · </span>
                    <Money cents={exp.get(cur) ?? 0} currency={cur} tone="expense" />
                  </div>
                ))}
              </div>
            </div>
            {allTime ? <span className="w-10" /> : (
              <button className="p-2 text-muted" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Mois suivant"><Icon name="right" /></button>
            )}
          </div>

          {/* Recherche + filtres */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
              <input className={`${cls.input} pl-10`} placeholder="Rechercher" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE) }} />
            </div>
            <button onClick={() => setPanel(!panel)} aria-label="Filtres"
              className={`relative rounded-xl px-3 ${panel || activeFilters > 0 ? 'bg-accent text-bg' : 'bg-card2 text-muted'}`}>
              <Icon name="sliders" className="h-5 w-5" />
              {activeFilters > 0 && <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-neg text-[10px] text-white">{activeFilters}</span>}
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {([['all', 'Tout'], ['depense', 'Dépenses'], ['revenu', 'Revenus'], ['virement', 'Virements']] as const).map(([k, label]) => (
              <button key={k} className={cls.chip(kind === k)} onClick={() => { setKind(k); setLimit(PAGE) }}>{label}</button>
            ))}
          </div>

          {panel && (
            <Card className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <label><span className={cls.label}>Compte</span>
                  <select className={cls.input} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                    <option value="">Tous</option>
                    {d.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select></label>
                <label><span className={cls.label}>Catégorie</span>
                  <select className={cls.input} value={catId} onChange={(e) => setCatId(e.target.value)}>
                    <option value="">Toutes</option>
                    <optgroup label="Dépenses">{d.cats.filter((c) => (c.kind ?? 'depense') === 'depense' && !c.trip).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
                    <optgroup label="Voyage">{d.cats.filter((c) => c.trip).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
                    <optgroup label="Revenus">{d.cats.filter((c) => c.kind === 'revenu').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
                  </select></label>
                <label><span className={cls.label}>Montant min.</span>
                  <input className={cls.input} inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} /></label>
                <label><span className={cls.label}>Montant max.</span>
                  <input className={cls.input} inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} /></label>
              </div>
              <label><span className={cls.label}>Statut</span>
                <select className={cls.input} value={status} onChange={(e) => setStatus(e.target.value as 'all' | Status)}>
                  <option value="all">Tous</option>
                  {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select></label>
              <div className="flex items-center justify-between">
                <button className={cls.chip(allTime)} onClick={() => { setAllTime(!allTime); setLimit(PAGE) }}>Toutes les périodes</button>
                {activeFilters > 0 && <button className="text-sm text-accent" onClick={reset}>Réinitialiser</button>}
              </div>
            </Card>
          )}

          {items.length === 0 && <Card className="text-center text-muted">Aucune opération.</Card>}
          {groups.map(([date, rows]) => (
            <div key={date}>
              <h3 className="mb-1 px-1 text-sm capitalize text-muted">{fmtDay(date)}</h3>
              <Card className="divide-y divide-white/5 overflow-hidden !py-0">
                {rows.map((it) => it.kind === 'tx'
                  ? <TxRow key={it.t.id} t={it.t} d={d} onClick={() => onEdit(it.t)} onSwipe={() => delTx(it.t)} />
                  : <TransferRow key={it.t.id} t={it.t} d={d} onClick={() => onEditTr(it.t)} onSwipe={() => delTr(it.t)} />)}
              </Card>
            </div>
          ))}
          {items.length > limit && (
            <button className={`${cls.ghost} w-full`} onClick={() => setLimit(limit + PAGE)}>Afficher plus ({items.length - limit} restantes)</button>
          )}
        </>
      )}
    </div>
  )
}
