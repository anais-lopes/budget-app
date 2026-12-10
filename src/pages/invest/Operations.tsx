import { useMemo } from 'react'
import { remove, save, type PeaOp, type PeaOpKind, type PeaPlan } from '../../db'
import type { PeaData } from '../../peaData'
import { cashEffect, fmtDate, fmtQty, KINDS } from '../../pea'
import { Card, Money, Price, useUndo } from '../../ui'
import SwipeRow from '../../components/SwipeRow'

/** Une couleur par type d'opération (barre, étiquette et montant). */
export const KIND_COLOR: Record<PeaOpKind, string> = {
  versement: '#A78BFA', // violet : l'argent entre dans le PEA
  achat: '#3985D6', // bleu
  vente: '#F59E0B', // orange
  dividende: '#35B58A', // vert : gain
  frais: '#E16D75', // rouge : coût
  retrait: '#F472B6', // rose : l'argent sort du PEA
}
const ORDER: PeaOpKind[] = ['versement', 'achat', 'vente', 'dividende', 'frais', 'retrait']

export default function Operations({ p, plan, onEdit }: { p: PeaData; plan: PeaPlan; onEdit: (o: PeaOp | 'new') => void }) {
  const list = useMemo(
    () => p.ops.filter((o) => o.plan_id === plan.id).sort((a, b) => b.date.localeCompare(a.date) || b.updated_at - a.updated_at),
    [p.ops, plan.id],
  )
  const undo = useUndo()
  async function del(o: PeaOp) {
    await remove('pea_ops', o)
    undo('Opération supprimée', () => save('pea_ops', { ...o, deleted_at: null }))
  }
  const assetName = (id: string | null) => p.assets.find((a) => a.id === id)?.name ?? '?'

  return (
    <div className="space-y-3">
      <button className="w-full rounded-xl bg-accent px-4 py-3 font-medium text-bg active:opacity-80" onClick={() => onEdit('new')}>
        Nouvelle opération
      </button>

      {list.length === 0 && <Card className="text-center text-muted">Aucune opération.</Card>}
      {list.length > 0 && (
        <div className="flex flex-wrap gap-x-3 gap-y-1 px-1 text-xs text-muted">
          {ORDER.filter((k) => list.some((o) => o.kind === k)).map((k) => (
            <span key={k} className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: KIND_COLOR[k] }} />{KINDS[k]}
            </span>
          ))}
        </div>
      )}
      {list.length > 0 && (
        <Card className="divide-y divide-white/5 !py-1">
          {list.map((o) => {
            const trade = o.kind === 'achat' || o.kind === 'vente'
            const c = KIND_COLOR[o.kind]
            return (
              <SwipeRow key={o.id} onSwipe={() => del(o)}>
              <button onClick={() => onEdit(o)} className="flex w-full items-center gap-3 py-3 text-left">
                <span className="h-9 w-1 shrink-0 rounded-full" style={{ background: c }} />
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 rounded px-1.5 py-0.5 text-xs font-medium" style={{ color: c, background: `${c}26` }}>{KINDS[o.kind]}</span>
                    <span className="truncate">{trade ? assetName(o.asset_id) : o.note}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    {fmtDate(o.date)}
                    {trade && <> · {fmtQty(o.qty)} × <Price e4={o.price_e4} /> · frais <Money cents={o.fees + o.tax} /></>}
                  </div>
                </div>
                <span className="shrink-0 font-medium" style={{ color: c }}><Money cents={cashEffect(o)} tone="signed" /></span>
              </button>
              </SwipeRow>
            )
          })}
        </Card>
      )}
    </div>
  )
}
