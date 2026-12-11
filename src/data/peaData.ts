import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type PeaAsset, type PeaOp, type PeaPlan } from './db'
import { quoteKey, useQuotes } from './quotes'

const EMPTY: never[] = []

export function usePea() {
  const pl = useLiveQuery<PeaPlan[]>(() => db.pea_plans.filter((x) => !x.deleted_at).toArray(), [])
  const as = useLiveQuery<PeaAsset[]>(() => db.pea_assets.filter((x) => !x.deleted_at).toArray(), [])
  const op = useLiveQuery<PeaOp[]>(() => db.pea_ops.filter((x) => !x.deleted_at).toArray(), [])
  const quotes = useQuotes()

  // Cours en direct : remplace le dernier cours connu de chaque titre qui a un ticker
  // (à l'affichage seulement, rien n'est écrit dans la base).
  const assets = useMemo(() => (as ?? EMPTY).map((a) => {
    const q = a.symbol ? quotes.quotes[quoteKey(a.symbol)] : undefined
    return q ? { ...a, price_e4: Math.round(q.price * 10000), price_date: new Date(q.time).toISOString().slice(0, 10) } : a
  }), [as, quotes.quotes])

  return {
    loaded: pl !== undefined && as !== undefined && op !== undefined,
    plans: pl ?? EMPTY,
    assets,
    assetsSaved: as ?? EMPTY, // tels qu'enregistrés (sans les cours en direct) : à utiliser pour modifier un titre
    ops: op ?? EMPTY,
    quotes,
  }
}
export type PeaData = ReturnType<typeof usePea>
