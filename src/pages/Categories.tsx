import { useState } from 'react'
import { remove, save, uid, type Category } from '../db'
import { PALETTE, type Data } from '../data'
import { Card, cls, Sheet } from '../ui'

export default function Categories({ d }: { d: Data }) {
  const [editing, setEditing] = useState<Category | 'new' | null>(null)
  const count = (id: string) => d.txs.filter((t) => t.category_id === id).length

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Catégories de dépenses</h2>
        <button className="text-sm text-accent" onClick={() => setEditing('new')}>+ Nouvelle</button>
      </div>
      <Card className="divide-y divide-white/5 !py-1">
        {d.cats.map((c) => (
          <button key={c.id} onClick={() => setEditing(c)} className="flex w-full items-center gap-3 py-3 text-left">
            <span className="h-4 w-4 rounded-full" style={{ background: c.color }} />
            <span className="flex-1">{c.name}</span>
            <span className="text-xs text-muted">{count(c.id)} dépense{count(c.id) > 1 ? 's' : ''}</span>
          </button>
        ))}
      </Card>
      {editing && (
        <Sheet title={editing === 'new' ? 'Nouvelle catégorie' : 'Modifier la catégorie'} onClose={() => setEditing(null)}>
          <CategoryForm initial={editing === 'new' ? null : editing} used={editing === 'new' ? 0 : count(editing.id)} nextColor={PALETTE[d.cats.length % PALETTE.length]} onClose={() => setEditing(null)} />
        </Sheet>
      )}
    </div>
  )
}

function CategoryForm({ initial, used, nextColor, onClose }: { initial: Category | null; used: number; nextColor: string; onClose: () => void }) {
  const [name, setName] = useState(initial?.name ?? '')
  const [color, setColor] = useState(initial?.color ?? nextColor)
  const [confirmDel, setConfirmDel] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError('Donne un nom à la catégorie.')
    await save('categories', { id: initial?.id ?? uid(), updated_at: 0, deleted_at: null, name: name.trim(), color })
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
      {initial && used > 0 && <p className="text-xs text-muted">{used} dépense(s) utilisent cette catégorie : elle ne peut pas être supprimée.</p>}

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
