import { useState } from 'react'
import { remove, save, uid, type Category, type TxKind } from '../../data/db'
import { PALETTE, type Data } from '../../data/data'
import { Card, cls, Sheet } from '../../components/ui'

type Section = TxKind | 'voyage'
type Editing = { cat: Category | null; kind: Section }

const TITLES: Record<Section, string> = {
  depense: 'Catégories de dépenses',
  revenu: 'Catégories de revenus',
  voyage: 'Catégories de voyage',
}

export default function Categories({ d }: { d: Data }) {
  const [editing, setEditing] = useState<Editing | null>(null)
  const count = (id: string) =>
    d.txs.filter((t) => t.category_id === id).length + d.recurrings.filter((r) => r.category_id === id).length

  return (
    <div className="space-y-5">
      {(['depense', 'voyage', 'revenu'] as const).map((kind) => {
        const list = kind === 'voyage'
          ? d.cats.filter((c) => c.trip)
          : d.cats.filter((c) => (c.kind ?? 'depense') === kind && !c.trip)
        return (
          <div key={kind} className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">{TITLES[kind]}</h2>
              <button className="text-sm text-accent" onClick={() => setEditing({ cat: null, kind })}>+ Nouvelle</button>
            </div>
            <Card className="divide-y divide-white/5 !py-1">
              {list.map((c) => (
                <button key={c.id} onClick={() => setEditing({ cat: c, kind })} className="flex w-full items-center gap-3 py-3 text-left">
                  <span className="h-4 w-4 rounded-full" style={{ background: c.color }} />
                  <span className="flex-1">{c.name}</span>
                  <span className="text-xs text-muted">{count(c.id)} opération{count(c.id) > 1 ? 's' : ''}</span>
                </button>
              ))}
            </Card>
          </div>
        )
      })}
      {editing && (
        <Sheet title={editing.cat ? 'Modifier la catégorie' : 'Nouvelle catégorie'} onClose={() => setEditing(null)}>
          <CategoryForm
            initial={editing.cat}
            kind={editing.kind}
            used={editing.cat ? count(editing.cat.id) : 0}
            nextColor={PALETTE[d.cats.length % PALETTE.length]}
            onClose={() => setEditing(null)}
          />
        </Sheet>
      )}
    </div>
  )
}

function CategoryForm({ initial, kind, used, nextColor, onClose }: {
  initial: Category | null; kind: Section; used: number; nextColor: string; onClose: () => void
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [color, setColor] = useState(initial?.color ?? nextColor)
  const [confirmDel, setConfirmDel] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError('Donne un nom à la catégorie.')
    const trip = initial ? !!initial.trip : kind === 'voyage'
    await save('categories', {
      id: initial?.id ?? uid(), updated_at: 0, deleted_at: null, name: name.trim(), color,
      kind: initial?.kind ?? (kind === 'voyage' ? 'depense' : kind),
      ...(trip ? { trip: true } : {}),
    })
    onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block"><span className={cls.label}>Nom</span>
        <input className={cls.input} value={name} autoFocus onChange={(e) => { setName(e.target.value); setError('') }} /></label>

      <div>
        <span className={cls.label}>Couleur</span>
        <div className="flex flex-wrap items-center gap-3">
          {PALETTE.map((c) => (
            <button key={c} type="button" aria-label={c} onClick={() => setColor(c)}
              className={`h-9 w-9 rounded-full ${color === c ? 'ring-2 ring-white ring-offset-2 ring-offset-card' : ''}`} style={{ background: c }} />
          ))}
          <label className="flex items-center gap-2 text-sm text-muted">
            Autre
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-9 w-9 rounded-full border-0 bg-transparent p-0" />
          </label>
        </div>
      </div>

      {error && <p className="text-sm text-neg">{error}</p>}
      {initial && used > 0 && <p className="text-xs text-muted">{used} opération(s) utilisent cette catégorie : elle ne peut pas être supprimée.</p>}

      <div className="flex gap-2">
        <button className={`${cls.primary} flex-1`} type="submit">Enregistrer</button>
        {initial && used === 0 && !confirmDel && <button type="button" className={cls.danger} onClick={() => setConfirmDel(true)}>Supprimer</button>}
        {initial && used === 0 && confirmDel && (
          <button type="button" className={cls.danger} onClick={async () => { await remove('categories', initial); onClose() }}>Confirmer ?</button>
        )}
      </div>
    </form>
  )
}
