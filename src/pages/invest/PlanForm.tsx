import { useState } from 'react'
import { remove, save, uid, type PeaPlan } from '../../db'
import { today } from '../../data'
import { num } from '../../pea'
import { cls } from '../../ui'

const r = (n: number, d = 4) => Math.round(n * 10 ** d) / 10 ** d

export default function PlanForm({ initial, onClose }: { initial: PeaPlan | null; onClose: () => void }) {
  const [name, setName] = useState(initial?.name ?? 'Mon PEA')
  const [openedOn, setOpenedOn] = useState(initial?.opened_on ?? today())
  const [fixed, setFixed] = useState(initial ? String(initial.fees.fixed / 100) : '0')
  const [pct, setPct] = useState(initial ? String(initial.fees.pct_bp / 100) : '0')
  const [min, setMin] = useState(initial ? String(initial.fees.min / 100) : '0')
  const [max, setMax] = useState(initial ? String(initial.fees.max / 100) : '0')
  const [ttf, setTtf] = useState(initial ? String(initial.ttf_bp / 100) : '0,4')
  const [confirmDel, setConfirmDel] = useState(false)

  const preset = (f: string, p: string, mi = '0', ma = '0') => { setFixed(f); setPct(p); setMin(mi); setMax(ma) }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    await save('pea_plans', {
      id: initial?.id ?? uid(), updated_at: 0, deleted_at: null,
      name: name.trim(), opened_on: openedOn,
      fees: { fixed: Math.round(num(fixed) * 100), pct_bp: r(num(pct) * 100), min: Math.round(num(min) * 100), max: Math.round(num(max) * 100) },
      ttf_bp: r(num(ttf) * 100),
    })
    onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block"><span className={cls.label}>Nom</span>
        <input className={cls.input} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="block"><span className={cls.label}>Date d’ouverture (sert au calcul des 5 ans)</span>
        <input type="date" className={cls.input} value={openedOn} onChange={(e) => setOpenedOn(e.target.value)} /></label>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-sm font-medium">Frais de courtage par ordre</span>
          <div className="flex gap-2">
            <button type="button" className={cls.chip(false)} onClick={() => preset('0', '0')}>Aucun</button>
            <button type="button" className={cls.chip(false)} onClick={() => preset('1', '0')}>1 € fixe</button>
          </div>
        </div>
        <p className="mb-3 text-xs text-muted">
          Reporte la grille de ton courtier : frais = fixe + pourcentage du montant, borné par un minimum et un maximum.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <label><span className={cls.label}>Fixe (€)</span><input className={cls.input} inputMode="decimal" value={fixed} onChange={(e) => setFixed(e.target.value)} /></label>
          <label><span className={cls.label}>Pourcentage (%)</span><input className={cls.input} inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} /></label>
          <label><span className={cls.label}>Minimum (€)</span><input className={cls.input} inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} /></label>
          <label><span className={cls.label}>Maximum (€, 0 = aucun)</span><input className={cls.input} inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} /></label>
        </div>
      </div>

      <label className="block"><span className={cls.label}>Taxe sur les transactions financières (%)</span>
        <input className={cls.input} inputMode="decimal" value={ttf} onChange={(e) => setTtf(e.target.value)} />
        <span className="mt-1 block text-xs text-muted">
          Due à l’achat sur les grandes actions françaises (case à cocher par titre). Taux de 0,4 % à la date de mise en place.
        </span>
      </label>

      <div className="flex gap-2">
        <button className={`${cls.primary} flex-1`} type="submit">Enregistrer</button>
        {initial && !confirmDel && <button type="button" className={cls.danger} onClick={() => setConfirmDel(true)}>Supprimer</button>}
        {initial && confirmDel && (
          <button type="button" className={cls.danger} onClick={async () => { await remove('pea_plans', initial); onClose() }}>Confirmer ?</button>
        )}
      </div>
    </form>
  )
}
