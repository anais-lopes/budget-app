import { useState } from 'react'
import { remove, save, uid, type PeaOp, type PeaOpKind, type PeaPlan } from '../../db'
import { fromCents, toCents, today } from '../../data'
import type { PeaData } from '../../peaData'
import { feeFor, fromE4, gross, heldQty, KINDS, num, toE4 } from '../../pea'
import { AmountInput, cls, Money } from '../../ui'
import SecuritySuggest from '../../SecuritySuggest'

const KIND_LIST: PeaOpKind[] = ['versement', 'achat', 'vente', 'dividende', 'retrait', 'frais']

export default function OpForm({ plan, p, initial, onClose }: { plan: PeaPlan; p: PeaData; initial: PeaOp | null; onClose: () => void }) {
  const isTrade0 = initial?.kind === 'achat' || initial?.kind === 'vente'
  const [kind, setKind] = useState<PeaOpKind>(initial?.kind ?? 'versement')
  const [date, setDate] = useState(initial?.date ?? today())
  const [amount, setAmount] = useState(initial && !isTrade0 ? fromCents(initial.amount) : '')
  const [note, setNote] = useState(initial?.note ?? '')
  const [assetId, setAssetId] = useState(initial?.asset_id ?? p.assets[0]?.id ?? 'new')
  const [newName, setNewName] = useState('')
  const [newSymbol, setNewSymbol] = useState('')
  const [qty, setQty] = useState(isTrade0 ? String(initial!.qty) : '')
  const [price, setPrice] = useState(isTrade0 ? fromE4(initial!.price_e4) : '')
  const [fees, setFees] = useState(isTrade0 ? fromCents(initial!.fees) : '')
  const [feesTouched, setFeesTouched] = useState(isTrade0)
  const [commission, setCommission] = useState(isTrade0 && initial!.tax > 0 ? fromCents(initial!.tax) : '')
  const [error, setError] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)

  const trade = kind === 'achat' || kind === 'vente'
  const asset = p.assets.find((a) => a.id === assetId) ?? null
  const isNew = assetId === 'new' && kind === 'achat'

  // Montants calculés : courtage (grille, modifiable) + commission (saisie)
  const g = gross(num(qty), toE4(price))
  const autoFees = feeFor(plan.fees, g)
  const feesC = feesTouched ? Math.max(0, toCents(fees) || 0) : autoFees
  const commC = Math.max(0, toCents(commission || '0') || 0)
  const total = kind === 'achat' ? g + feesC + commC : g - feesC - commC

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const base = { id: initial?.id ?? uid(), updated_at: 0, deleted_at: null, plan_id: plan.id, date, kind, note }

    if (!trade) {
      const cents = toCents(amount)
      if (!(cents > 0)) return void setError('Saisis un montant valide.')
      await save('pea_ops', { ...base, asset_id: null, qty: 0, price_e4: 0, amount: cents, fees: 0, tax: 0 })
      return onClose()
    }

    const q = num(qty), pr = toE4(price)
    if (!(q > 0)) return void setError('Saisis une quantité valide.')
    if (!(pr > 0)) return void setError('Saisis un cours valide.')
    if (kind === 'vente') {
      if (!asset) return void setError('Choisis le titre vendu.')
      if (q > heldQty(plan, p.ops, p.assets, asset.id, initial?.id) + 1e-9) return void setError('Tu vends plus de titres que tu n’en détiens.')
    }
    if (isNew && !newName.trim()) return void setError('Donne un nom au titre.')

    let aid = assetId
    if (isNew) {
      aid = uid()
      await save('pea_assets', { id: aid, updated_at: 0, deleted_at: null, name: newName.trim(), symbol: newSymbol.trim(), ttf: false, price_e4: pr, price_date: date })
    } else if (asset && date >= asset.price_date) {
      await save('pea_assets', { ...asset, price_e4: pr, price_date: date }) // dernier cours connu = cours de la dernière opération
    }
    // `tax` = commission (nom du champ conservé pour les données existantes)
    await save('pea_ops', { ...base, asset_id: aid, qty: q, price_e4: pr, amount: g, fees: feesC, tax: commC })
    onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {KIND_LIST.map((k) => (
          <button key={k} type="button" className={cls.chip(kind === k)} onClick={() => { setKind(k); setError('') }}>{KINDS[k]}</button>
        ))}
      </div>

      <label className="block"><span className={cls.label}>Date</span>
        <input type="date" className={cls.input} value={date} onChange={(e) => setDate(e.target.value)} /></label>

      {!trade && (
        <>
          <label className="block"><span className={cls.label}>Montant (€)</span>
            <AmountInput value={amount} autoFocus currency="EUR" onChange={(v) => { setAmount(v); setError('') }} /></label>
          <label className="block"><span className={cls.label}>Note</span>
            <input className={cls.input} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optionnel" /></label>
        </>
      )}

      {trade && (
        <>
          <label className="block"><span className={cls.label}>Titre</span>
            <select className={cls.input} value={assetId} onChange={(e) => setAssetId(e.target.value)}>
              {p.assets.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              {kind === 'achat' && <option value="new">+ Nouveau titre…</option>}
            </select>
          </label>
          {isNew && (
            <div className="space-y-3 rounded-xl bg-card2 p-3">
              <input className={cls.input} placeholder="Nom (ex : Amundi MSCI World)" value={newName} onChange={(e) => setNewName(e.target.value)} />
              <SecuritySuggest query={newName} onPick={(s) => { setNewName(s.name); setNewSymbol(s.ticker) }} />
              <input className={cls.input} placeholder="Ticker ou ISIN (optionnel)" value={newSymbol} onChange={(e) => setNewSymbol(e.target.value)} />
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label><span className={cls.label}>Quantité</span>
              <AmountInput value={qty} onChange={(v) => { setQty(v); setError('') }} /></label>
            <label><span className={cls.label}>Cours unitaire (€)</span>
              <AmountInput value={price} onChange={(v) => { setPrice(v); setError('') }} /></label>
            <label><span className={cls.label}>Frais de courtage (€)</span>
              <AmountInput value={feesTouched ? fees : fromCents(autoFees)} currency="EUR"
                onChange={(v) => { setFees(v); setFeesTouched(true) }} /></label>
            <label><span className={cls.label}>Commission (€)</span>
              <AmountInput value={commission} currency="EUR" onChange={setCommission} /></label>
          </div>
          <div className="rounded-xl bg-card2 p-3 text-sm">
            <div className="flex justify-between"><span className="text-muted">Montant brut</span><Money cents={g} /></div>
            <div className="flex justify-between"><span className="text-muted">Courtage + commission</span><Money cents={feesC + commC} /></div>
            <div className="flex justify-between font-medium">
              <span>{kind === 'achat' ? 'Total débité' : 'Net crédité'}</span><Money cents={total} />
            </div>
            <p className="mt-1 text-xs text-muted">Le courtage est calculé d’après ta grille ; remplace-le, ainsi que la commission, par les montants réels de ton relevé si besoin.</p>
          </div>
        </>
      )}

      {error && <p className="text-sm text-neg">{error}</p>}

      <div className="flex gap-2">
        <button className={`${cls.primary} flex-1`} type="submit">Enregistrer</button>
        {initial && !confirmDel && <button type="button" className={cls.danger} onClick={() => setConfirmDel(true)}>Supprimer</button>}
        {initial && confirmDel && (
          <button type="button" className={cls.danger} onClick={async () => { await remove('pea_ops', initial); onClose() }}>Confirmer ?</button>
        )}
      </div>
    </form>
  )
}
