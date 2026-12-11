import { useState } from 'react'
import { removePlan, save, type PeaPlan } from '../../data/db'
import { cls } from '../../components/ui'

/** Renommer ou supprimer un PEA (les frais et la date d'ouverture restent dans « Réglages »). */
export default function PlanManage({ plan, opsCount, onSettings, onClose }: {
  plan: PeaPlan
  opsCount: number
  onSettings: () => void
  onClose: () => void
}) {
  const [name, setName] = useState(plan.name)
  const [confirmDel, setConfirmDel] = useState(false)

  async function rename(e: React.FormEvent) {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    if (n !== plan.name) await save('pea_plans', { ...plan, name: n })
    onClose()
  }

  return (
    <div className="space-y-5">
      <form onSubmit={rename} className="space-y-3">
        <label className="block"><span className={cls.label}>Nom du PEA</span>
          <input className={cls.input} value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
        <button className={`${cls.primary} w-full disabled:opacity-50`} type="submit" disabled={!name.trim()}>Renommer</button>
      </form>

      <button className={`${cls.ghost} w-full`} onClick={onSettings}>Frais et date d’ouverture</button>

      <div className="border-t border-white/5 pt-5">
        {!confirmDel ? (
          <button className={`${cls.danger} w-full`} onClick={() => setConfirmDel(true)}>Supprimer ce PEA</button>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted">
              « {plan.name} » sera supprimé{opsCount > 0 ? ` avec ses ${opsCount} opération(s)` : ''}. Cette action est définitive.
            </p>
            <div className="flex gap-2">
              <button className={`${cls.danger} flex-1`} onClick={async () => { await removePlan(plan); onClose() }}>Supprimer</button>
              <button className={`${cls.ghost} flex-1`} onClick={() => setConfirmDel(false)}>Annuler</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
