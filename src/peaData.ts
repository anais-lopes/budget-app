import { useLiveQuery } from 'dexie-react-hooks'
import { db, type PeaAsset, type PeaOp, type PeaPlan } from './db'

const EMPTY: never[] = []

export function usePea() {
  const pl = useLiveQuery<PeaPlan[]>(() => db.pea_plans.filter((x) => !x.deleted_at).toArray(), [])
  const as = useLiveQuery<PeaAsset[]>(() => db.pea_assets.filter((x) => !x.deleted_at).toArray(), [])
  const op = useLiveQuery<PeaOp[]>(() => db.pea_ops.filter((x) => !x.deleted_at).toArray(), [])
  return {
    loaded: pl !== undefined && as !== undefined && op !== undefined,
    plans: pl ?? EMPTY,
    assets: as ?? EMPTY,
    ops: op ?? EMPTY,
  }
}
export type PeaData = ReturnType<typeof usePea>
