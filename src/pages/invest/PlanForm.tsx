import { useState } from 'react'
import { removePlan, save, uid, type FeeGrid, type PeaPlan } from '../../db'
import { today } from '../../data'
import { num } from '../../pea'
import { BROKERS, TTF_BP, getBroker, guessBroker } from '../../brokers'
import { cls } from '../../ui'

const r = (n: number, d = 4) => Math.round(n * 10 ** d) / 10 ** d
const eur = (cents: number) => String(cents / 100)
const isZero = (f: FeeGrid) => f.fixed === 0 && f.pct_bp === 0 && f.min === 0 && f.max === 0
const ZERO: FeeGrid = { fixed: 0, pct_bp: 0, min: 0, max: 0 }

export default function PlanForm({ initial, onClose }: { initial: PeaPlan | null; onClose: () => void }) {
  // Un PEA déjà créé sans grille, dont le nom contient le courtier (ex : « Boursorama »), est reconnu automatiquement.
  const guess = initial && !initial.broker && isZero(initial.fees) ? guessBroker(initial.name) : undefined
  const grid0: FeeGrid = guess ? guess.grid : initial ? initial.fees : ZERO

  const [name, setName] = useState(initial?.name ?? 'Mon PEA')
  const [openedOn, setOpenedOn] = useState(initial?.opened_on ?? today())
  const [broker, setBroker] = useState(initial?.broker ?? guess?.id ?? '')
  const [fixed, setFixed] = useState(eur(grid0.fixed))
  const [pct, setPct] = useState(String(grid0.pct_bp / 100))
  const [min, setMin] = useState(eur(grid0.min))
  const [max, setMax] = useState(eur(grid0.max))
  const [tier, setTier] = useState<{ upTo: number; fee: number } | null>(
    grid0.tier_up_to && grid0.tier_fee !== undefined ? { upTo: grid0.tier_up_to, fee: grid0.tier_fee } : null,
  )
  const [ttf, setTtf] = useState(initial ? String(initial.ttf_bp / 100) : '0,4')
  const [confirmDel, setConfirmDel] = useState(false)

  function applyGrid(g: FeeGrid) {
    setFixed(eur(g.fixed)); setPct(String(g.pct_bp / 100)); setMin(eur(g.min)); setMax(eur(g.max))
    setTier(g.tier_up_to && g.tier_fee !== undefined ? { upTo: g.tier_up_to, fee: g.tier_fee } : null)
  }

  function pickBroker(id: string) {
    setBroker(id)
    const b = getBroker(id)
    if (!b) return
    applyGrid(b.grid)
    setTtf(String(TTF_BP / 100))
    if (name.trim() === '' || name === 'Mon PEA') setName(`PEA ${b.name.split(' ')[0]}`)
  }

  // Modifier la grille à la main : le palier forfaitaire du courtier ne s'applique plus.
  const edit = (set: (v: string) => void) => (v: string) => { set(v); setTier(null) }
  const preset = (f: string, p: string) => { setBroker(''); setFixed(f); setPct(p); setMin('0'); setMax('0'); setTier(null) }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    const fees: FeeGrid = {
      fixed: Math.round(num(fixed) * 100), pct_bp: r(num(pct) * 100),
      min: Math.round(num(min) * 100), max: Math.round(num(max) * 100),
      ...(tier ? { tier_up_to: tier.upTo, tier_fee: tier.fee } : {}),
    }
    await save('pea_plans', {
      id: initial?.id ?? uid(), updated_at: 0, deleted_at: null,
      name: name.trim(), opened_on: openedOn, fees, ttf_bp: r(num(ttf) * 100),
      broker: broker || undefined,
    })
    onClose()
  }

  const b = getBroker(broker)

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block"><span className={cls.label}>Nom</span>
        <input className={cls.input} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="block"><span className={cls.label}>Date d’ouverture (sert au calcul des 5 ans)</span>
        <input type="date" className={cls.input} value={openedOn} onChange={(e) => setOpenedOn(e.target.value)} /></label>

      <label className="block"><span className={cls.label}>Courtier</span>
        <select className={cls.input} value={broker} onChange={(e) => pickBroker(e.target.value)}>
          <option value="">Autre / personnalisé</option>
          {BROKERS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        {b && <span className="mt-1 block text-xs text-muted">Frais pré-remplis à chaque ordre : {b.plan}. Modifiables dans chaque ordre.</span>}
      </label>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-sm font-medium">Frais de courtage par ordre</span>
          <div className="flex gap-2">
            <button type="button" className={cls.chip(false)} onClick={() => preset('0', '0')}>Aucun</button>
            <button type="button" className={cls.chip(false)} onClick={() => preset('1', '0')}>1 € fixe</button>
          </div>
        </div>
        <p className="mb-3 text-xs text-muted">
          {b ? 'Grille du courtier choisi. ' : 'Reporte la grille de ton courtier : '}frais = fixe + pourcentage du montant, borné par un minimum et un maximum.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <label><span className={cls.label}>Fixe (€)</span><input className={cls.input} inputMode="decimal" value={fixed} onChange={(e) => edit(setFixed)(e.target.value)} /></label>
          <label><span className={cls.label}>Pourcentage (%)</span><input className={cls.input} inputMode="decimal" value={pct} onChange={(e) => edit(setPct)(e.target.value)} /></label>
          <label><span className={cls.label}>Minimum (€)</span><input className={cls.input} inputMode="decimal" value={min} onChange={(e) => edit(setMin)(e.target.value)} /></label>
          <label><span className={cls.label}>Maximum (€, 0 = aucun)</span><input className={cls.input} inputMode="decimal" value={max} onChange={(e) => edit(setMax)(e.target.value)} /></label>
        </div>
        {tier && (
          <p className="mt-2 text-xs text-muted">
            Forfait de {eur(tier.fee).replace('.', ',')} € jusqu’à {eur(tier.upTo).replace('.', ',')} € par ordre (inclus dans la grille).
          </p>
        )}
      </div>

      <label className="block"><span className={cls.label}>Taxe sur les transactions financières (%)</span>
        <input className={cls.input} inputMode="decimal" value={ttf} onChange={(e) => setTtf(e.target.value)} />
        <span className="mt-1 block text-xs text-muted">
          Due à l’achat sur les grandes actions françaises (détecté automatiquement quand tu choisis le titre dans la liste). Taux de 0,4 % en 2026.
        </span>
      </label>

      <div className="flex gap-2">
        <button className={`${cls.primary} flex-1`} type="submit">Enregistrer</button>
        {initial && !confirmDel && <button type="button" className={cls.danger} onClick={() => setConfirmDel(true)}>Supprimer</button>}
        {initial && confirmDel && (
          <button type="button" className={cls.danger} onClick={async () => { await removePlan(initial); onClose() }}>Confirmer ?</button>
        )}
      </div>
    </form>
  )
}
