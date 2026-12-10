import { useMemo, useState } from 'react'
import { removePlan, type PeaAsset, type PeaOp, type PeaPlan } from '../db'
import type { PeaData } from '../peaData'
import { summarize } from '../pea'
import { Card, cls, Confirm, Icon, Sheet } from '../ui'
import SwipeRow from '../components/SwipeRow'
import PlanForm from './invest/PlanForm'
import Portfolio from './invest/Portfolio'
import Operations from './invest/Operations'
import Simulator from './invest/Simulator'
import AssetForm from './invest/AssetForm'
import OpForm from './invest/OpForm'
import PlanManage from './invest/PlanManage'

type Sub = 'portefeuille' | 'operations' | 'simulateur'
const SUBS: [Sub, string][] = [['portefeuille', 'Portefeuille'], ['operations', 'Opérations'], ['simulateur', 'Simulateur']]

export default function Invest({ p }: { p: PeaData }) {
  const [planId, setPlanId] = useState<string | null>(null)
  const [sub, setSub] = useState<Sub>('portefeuille')
  const [planForm, setPlanForm] = useState<PeaPlan | 'new' | null>(null)
  const [opForm, setOpForm] = useState<PeaOp | 'new' | null>(null)
  const [assetForm, setAssetForm] = useState<PeaAsset | null>(null)
  const [toDelete, setToDelete] = useState<PeaPlan | null>(null)
  const [manage, setManage] = useState<PeaPlan | null>(null)

  const plan = p.plans.find((x) => x.id === planId) ?? p.plans[0]
  const s = useMemo(() => (plan ? summarize(plan, p.ops, p.assets) : null), [plan, p.ops, p.assets])

  if (!p.loaded) return null

  if (!plan || !s)
    return (
      <>
        <Card className="py-10 text-center">
          <p className="mb-1 text-lg font-medium">Mon PEA</p>
          <p className="mb-4 text-muted">
            Suis tes versements, tes achats et tes ventes, avec les frais de courtage et la TTF, et connais ta plus-value exacte.
          </p>
          <button className={cls.primary} onClick={() => setPlanForm('new')}>Créer mon PEA</button>
        </Card>
        {planForm && <Sheet title="Nouveau PEA" onClose={() => setPlanForm(null)}><PlanForm initial={null} onClose={() => setPlanForm(null)} /></Sheet>}
      </>
    )

  return (
    <div className="space-y-4">
      {/* En-tête du plan : glisser vers la droite pour supprimer le PEA */}
      <SwipeRow bg="bg-bg" label="Supprimer le PEA" onSwipe={() => setToDelete(plan)}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap gap-2">
          {p.plans.length > 1
            ? p.plans.map((x) => (
                <button key={x.id} className={cls.chip(x.id === plan.id)} onClick={() => setPlanId(x.id)}>{x.name}</button>
              ))
            : <span className="truncate font-medium">{plan.name}</span>}
        </div>
        <div className="flex shrink-0 gap-1">
          <button className="rounded-full bg-card p-2.5 text-muted" onClick={() => setPlanForm('new')} aria-label="Ajouter un PEA">
            <Icon name="plus" className="h-5 w-5" />
          </button>
          <button className="rounded-full bg-card p-2.5 text-muted" onClick={() => setManage(plan)} aria-label="Renommer ou supprimer le PEA">
            <Icon name="pencil" className="h-5 w-5" />
          </button>
        </div>
      </div>
      </SwipeRow>

      {/* Sous-navigation */}
      <div className="flex rounded-xl bg-card p-1">
        {SUBS.map(([id, label]) => (
          <button key={id} onClick={() => setSub(id)}
            className={`flex-1 rounded-lg py-2 text-sm ${sub === id ? 'bg-card2 text-ink' : 'text-muted'}`}>
            {label}
          </button>
        ))}
      </div>

      {sub === 'portefeuille' && <Portfolio plan={plan} s={s} onAsset={setAssetForm} onAddOp={() => setOpForm('new')} />}
      {sub === 'operations' && <Operations p={p} plan={plan} onEdit={setOpForm} />}
      {sub === 'simulateur' && <Simulator p={p} plan={plan} s={s} />}

      {toDelete && (
        <Confirm
          title="Supprimer le PEA ?"
          message={`« ${toDelete.name} » sera supprimé avec ses ${p.ops.filter((o) => o.plan_id === toDelete.id).length} opération(s).`}
          onYes={async () => { await removePlan(toDelete); setToDelete(null) }}
          onNo={() => setToDelete(null)}
        />
      )}
      {manage && (
        <Sheet title="Gérer le PEA" onClose={() => setManage(null)}>
          <PlanManage
            plan={manage}
            opsCount={p.ops.filter((o) => o.plan_id === manage.id).length}
            onSettings={() => { setPlanForm(manage); setManage(null) }}
            onClose={() => setManage(null)}
          />
        </Sheet>
      )}
      {planForm && (
        <Sheet title={planForm === 'new' ? 'Nouveau PEA' : 'Réglages du PEA'} onClose={() => setPlanForm(null)}>
          <PlanForm initial={planForm === 'new' ? null : planForm} onClose={() => setPlanForm(null)} />
        </Sheet>
      )}
      {opForm && (
        <Sheet title={opForm === 'new' ? 'Nouvelle opération' : 'Modifier l’opération'} onClose={() => setOpForm(null)}>
          <OpForm plan={plan} p={p} initial={opForm === 'new' ? null : opForm} onClose={() => setOpForm(null)} />
        </Sheet>
      )}
      {assetForm && (
        <Sheet title={assetForm.name} onClose={() => setAssetForm(null)}>
          <AssetForm asset={assetForm} onClose={() => setAssetForm(null)} />
        </Sheet>
      )}
    </div>
  )
}
