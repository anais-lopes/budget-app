import { useMemo } from 'react'
import { remove, save, type PeaOp, type PeaPlan } from '../../db'
import type { PeaData } from '../../peaData'
import { cashEffect, fmtDate, fmtQty, KINDS } from '../../pea'
import { Card, Money, Price, useUndo } from '../../ui'
import SwipeRow from '../../components/SwipeRow'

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
        <Card className="divide-y divide-white/5 !py-1">
          {list.map((o) => {
            const trade = o.kind === 'achat' || o.kind === 'vente'
            return (
              <SwipeRow key={o.id} onSwipe={() => del(o)}>
              <button onClick={() => onEdit(o)} className="flex w-full items-center justify-between gap-3 py-3 text-left">
                <div className="min-w-0">
                  <div className="truncate">{KINDS[o.kind]}{trade ? ` · ${assetName(o.asset_id)}` : o.note ? ` · ${o.note}` : ''}</div>
                  <div className="text-xs text-muted">
                    {fmtDate(o.date)}
                    {trade && <> · {fmtQty(o.qty)} × <Price e4={o.price_e4} /> · frais <Money cents={o.fees + o.tax} /></>}
                  </div>
                </div>
                <Money cents={cashEffect(o)} tone="signed" className="shrink-0 font-medium" />
              </button>
              </SwipeRow>
            )
          })}
        </Card>
      )}
    </div>
  )
}
