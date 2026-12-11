import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, removeWarranty, save, uid, type Warranty } from '../../data/db'
import { daysUntil, fromCents, toCents, today, type Data } from '../../data/data'
import { Card, cls, Money, Sheet } from '../../components/ui'
import { driveToken, preloadGoogle } from '../../sync/drive'
import { compressPhoto, driveLink, driveTodo, pullWarrantyPhoto, pushWarrantyPhotos } from '../../sync/warrantyPhotos'

const LS_CLIENT = 'gdrive_client_id' // même identifiant que la synchro (onglet Sauvegarde)
const clientId = () => { try { return localStorage.getItem(LS_CLIENT)?.trim() ?? '' } catch { return '' } }
const errText = (e: unknown) => (e instanceof Error ? e.message : 'Une erreur est survenue.')

/* ---------- dates ---------- */

const fmtDate = (s: string) =>
  new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)))

function addYears(date: string, n: number) {
  const d = new Date(+date.slice(0, 4) + n, +date.slice(5, 7) - 1, +date.slice(8, 10))
  const p = (x: number) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Pastille « Expire dans 12 j » / « Encore 8 mois » / « Expirée ». */
export function warrantyBadge(end: string) {
  const n = daysUntil(end)
  if (n < 0) return { label: 'Expirée', cls: 'bg-card2 text-muted' }
  if (n === 0) return { label: 'Expire aujourd’hui', cls: 'bg-interest/20 text-interest' }
  if (n <= 30) return { label: `Expire dans ${n} j`, cls: 'bg-interest/20 text-interest' }
  if (n < 365) return { label: `Encore ${Math.floor(n / 30.44)} mois`, cls: 'bg-pos/15 text-pos' }
  const y = Math.floor(n / 365.25)
  return { label: `Encore ${y} an${y > 1 ? 's' : ''}`, cls: 'bg-pos/15 text-pos' }
}

/* ---------- photos ---------- */

/** URL d'affichage d'une image (libérée automatiquement). */
function useBlobUrl(blob: Blob | null | undefined) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!blob) { setUrl(null); return }
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return url
}

const useLocalPhoto = (id: string) => useLiveQuery(() => db.warranty_photos.get(id).then((p) => p?.blob ?? null), [id])

function Thumb({ w }: { w: Warranty }) {
  const url = useBlobUrl(useLocalPhoto(w.id))
  return (
    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-card2 text-xl">
      {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : <span aria-hidden="true">🧾</span>}
    </div>
  )
}

/* ---------- section « Garanties » (onglet Plus) ---------- */

export default function Warranties({ d }: { d: Data }) {
  const [form, setForm] = useState<{ w: Warranty | null } | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [showExpired, setShowExpired] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const local = useLiveQuery(() => db.warranty_photos.toCollection().primaryKeys(), [])
  const localIds = new Set(local ?? [])
  const open = openId ? d.warranties.find((w) => w.id === openId) ?? null : null

  const now = today()
  const active = d.warranties.filter((w) => w.end >= now)
  const expired = d.warranties.filter((w) => w.end < now).reverse() // la plus récemment expirée en premier
  const pending = d.warranties.filter((w) => driveTodo(w, localIds.has(w.id)))

  useEffect(() => { if (clientId()) preloadGoogle() }, [])

  // Photos orphelines (garantie supprimée depuis un autre appareil) : on libère la place, une fois à l'ouverture
  useEffect(() => {
    void db.transaction('rw', db.warranties, db.warranty_photos, async () => {
      const ids = (await db.warranty_photos.toCollection().primaryKeys()) as string[]
      const rows = await db.warranties.bulkGet(ids)
      const orphans = ids.filter((_, i) => !rows[i] || rows[i]!.deleted_at)
      if (orphans.length) await db.warranty_photos.bulkDelete(orphans)
    })
  }, [])

  /** Envoi vers Drive : le jeton est demandé tout de suite (dans le clic), pour que la fenêtre Google puisse s'ouvrir. */
  async function push(only?: string[], tokenP?: Promise<string>) {
    const id = clientId()
    if (!id) return
    setBusy(true); setMsg(null)
    try {
      const n = await pushWarrantyPhotos(await (tokenP ?? driveToken(id)), only)
      if (n > 0) setMsg({ ok: true, text: n > 1 ? `${n} photos envoyées dans ton dossier Garanties sur Drive.` : 'Photo enregistrée dans ton dossier Garanties sur Drive.' })
    } catch (e) {
      setMsg({ ok: false, text: `Photo gardée sur l’appareil, envoi sur Drive impossible : ${errText(e)}` })
    } finally { setBusy(false) }
  }

  const row = (w: Warranty) => {
    const b = warrantyBadge(w.end)
    return (
      <button key={w.id} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-card2" onClick={() => setOpenId(w.id)}>
        <Thumb w={w} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{w.name}</div>
          <div className="truncate text-xs text-muted">
            {w.store ? `${w.store} · ` : ''}jusqu’au {fmtDate(w.end)}
          </div>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${b.cls}`}>{b.label}</span>
      </button>
    )
  }

  return (
    <div id="garanties" className="scroll-mt-4 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Garanties</h2>
        <button className="text-sm text-accent" onClick={() => setForm({ w: null })}>+ Nouvelle garantie</button>
      </div>

      {d.warranties.length === 0 ? (
        <Card className="text-sm text-muted">
          Prends en photo le ticket d’un achat, donne-lui un nom et la date de fin de garantie.
          La photo est rangée dans un dossier « Garanties » de ton Google Drive, et l’appli te prévient 30 jours avant la fin.
        </Card>
      ) : (
        <>
          {active.length > 0 && (
            <Card className="divide-y divide-white/5 overflow-hidden !p-0">{active.map(row)}</Card>
          )}
          {expired.length > 0 && (
            <div>
              <button className="flex w-full items-center justify-between py-1 text-sm text-muted" aria-expanded={showExpired}
                onClick={() => setShowExpired((v) => !v)}>
                <span>Expirées ({expired.length})</span>
                <span aria-hidden="true">{showExpired ? '▴' : '▾'}</span>
              </button>
              {showExpired && <Card className="mt-2 divide-y divide-white/5 overflow-hidden !p-0 opacity-80">{expired.map(row)}</Card>}
            </div>
          )}
        </>
      )}

      {pending.length > 0 && (
        clientId() ? (
          <button className={`${cls.ghost} w-full text-sm`} disabled={busy} onClick={() => void push()}>
            {busy ? 'Envoi…' : `Envoyer sur Drive (${pending.length})`}
          </button>
        ) : (
          <p className="text-xs text-muted">
            {pending.length} photo(s) seulement sur cet appareil. Renseigne ton identifiant Google dans « Sauvegarde et synchronisation » pour les ranger sur Drive.
          </p>
        )
      )}
      {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-pos' : 'text-neg'}`}>{msg.text}</p>}

      {open && (
        <Sheet title={open.name} onClose={() => setOpenId(null)}>
          <WarrantyDetail w={open} onEdit={() => setForm({ w: open })} />
        </Sheet>
      )}
      {form && (
        <Sheet title={form.w ? 'Modifier la garantie' : 'Nouvelle garantie'} onClose={() => setForm(null)}>
          <WarrantyForm initial={form.w} onClose={() => setForm(null)} onDeleted={() => { setForm(null); setOpenId(null) }}
            onSaved={(id, tokenP) => { if (tokenP) void push([id], tokenP) }} />
        </Sheet>
      )}
    </div>
  )
}

/* ---------- détail ---------- */

function WarrantyDetail({ w, onEdit }: { w: Warranty; onEdit: () => void }) {
  const blob = useLocalPhoto(w.id)
  const url = useBlobUrl(blob)
  const [zoom, setZoom] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const b = warrantyBadge(w.end)

  async function pull() {
    const id = clientId()
    if (!id) return setErr('Renseigne d’abord ton identifiant Google dans « Sauvegarde et synchronisation ».')
    setBusy(true); setErr('')
    try { await pullWarrantyPhoto(await driveToken(id), w) } catch (e) { setErr(errText(e)) } finally { setBusy(false) }
  }

  return (
    <div className="space-y-4">
      {url ? (
        <button className="block w-full overflow-hidden rounded-xl bg-card2" onClick={() => setZoom(true)} aria-label="Agrandir la photo">
          <img src={url} alt={`Ticket : ${w.name}`} className="max-h-[50vh] w-full object-contain" />
        </button>
      ) : w.has_photo ? (
        <Card className="space-y-3 bg-card2 text-sm text-muted">
          {w.drive_file_id ? (
            <>
              <p>La photo est sur ton Drive mais pas sur cet appareil.</p>
              <button className={`${cls.ghost} w-full bg-card`} disabled={busy} onClick={pull}>{busy ? 'Un instant…' : 'Récupérer la photo'}</button>
            </>
          ) : <p>La photo est sur un autre appareil et n’a pas encore été envoyée sur Drive.</p>}
          {err && <p className="text-neg">{err}</p>}
        </Card>
      ) : (
        <Card className="bg-card2 text-sm text-muted">Pas de photo pour cette garantie.</Card>
      )}

      <Card className="space-y-2 bg-card2 text-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted">Fin de garantie</span>
          <span className="flex items-center gap-2">{fmtDate(w.end)} <span className={`rounded-full px-2 py-0.5 text-xs ${b.cls}`}>{b.label}</span></span>
        </div>
        {w.purchase_date && <div className="flex justify-between gap-2"><span className="text-muted">Achat</span><span>{fmtDate(w.purchase_date)}</span></div>}
        {w.store && <div className="flex justify-between gap-2"><span className="text-muted">Magasin</span><span className="truncate">{w.store}</span></div>}
        {w.price != null && <div className="flex justify-between gap-2"><span className="text-muted">Prix</span><Money cents={w.price} currency="EUR" /></div>}
        <div className="flex justify-between gap-2">
          <span className="text-muted">Google Drive</span>
          {w.drive_file_id
            ? <a className="text-accent" href={driveLink(w.drive_file_id)} target="_blank" rel="noreferrer">Ouvrir dans Drive</a>
            : <span className="text-muted">{w.has_photo ? 'Pas encore envoyée' : '—'}</span>}
        </div>
      </Card>

      <button className={`${cls.ghost} w-full`} onClick={onEdit}>Modifier</button>

      {zoom && url && (
        <div className="fixed inset-0 z-[60] overflow-auto bg-black" onClick={() => setZoom(false)} role="dialog" aria-label="Photo du ticket">
          <img src={url} alt={`Ticket : ${w.name}`} className="w-[200%] max-w-none" />
          <button className="fixed right-4 top-[calc(1rem+env(safe-area-inset-top))] rounded-full bg-black/70 px-3 py-1.5 text-sm text-white">Fermer</button>
        </div>
      )}
    </div>
  )
}

/* ---------- formulaire ---------- */

const DURATIONS: [number, string][] = [[1, '1 an'], [2, '2 ans'], [3, '3 ans'], [5, '5 ans']]

function WarrantyForm({ initial, onClose, onDeleted, onSaved }: {
  initial: Warranty | null
  onClose: () => void
  onDeleted: () => void
  onSaved: (id: string, tokenP: Promise<string> | null) => void
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [purchase, setPurchase] = useState(initial ? initial.purchase_date ?? '' : today())
  const [end, setEnd] = useState(initial?.end ?? addYears(today(), 2)) // garantie légale en France : 2 ans
  const [store, setStore] = useState(initial?.store ?? '')
  const [price, setPrice] = useState(initial?.price != null ? fromCents(initial.price) : '')
  // undefined = photo inchangée ; null = photo retirée ; Blob = nouvelle photo
  const [photo, setPhoto] = useState<Blob | null | undefined>(undefined)
  const existing = useLocalPhoto(initial?.id ?? '')
  const shown = photo === undefined ? existing : photo
  const url = useBlobUrl(shown)
  const hadPhoto = !!initial?.has_photo && photo === undefined
  const [compressing, setCompressing] = useState(false)
  const [error, setError] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)
  const camRef = useRef<HTMLInputElement>(null)
  const galRef = useRef<HTMLInputElement>(null)

  async function pick(f: File | undefined) {
    if (!f) return
    setCompressing(true); setError('')
    try { setPhoto(await compressPhoto(f)) } catch (e) { setError(errText(e)) } finally { setCompressing(false) }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError('Donne un nom à cette garantie (ex : Lave-linge Bosch).')
    if (!end) return setError('Indique la date de fin de garantie.')
    if (purchase && end < purchase) return setError('La fin de garantie doit être après la date d’achat.')
    const p = price.trim() ? toCents(price) : null
    if (price.trim() && (!p || p <= 0)) return setError('Prix invalide.')

    const id = initial?.id ?? uid()
    const hasPhoto = photo instanceof Blob || (photo === undefined && !!initial?.has_photo)
    const next: Warranty = {
      id, updated_at: 0, deleted_at: null,
      name: name.trim(), end, purchase_date: purchase || null, store: store.trim() || null, price: p,
      has_photo: hasPhoto,
      // Nouvelle photo ou photo retirée : l'ancien fichier Drive n'est plus lié (il reste dans ton dossier)
      drive_file_id: photo === undefined ? initial?.drive_file_id ?? null : null,
      drive_name: photo === undefined ? initial?.drive_name ?? null : null,
    }
    // Demande le jeton Google TOUT DE SUITE (dans le clic) si quelque chose doit partir sur Drive
    const cid = clientId()
    const tokenP = cid && driveTodo(next, photo instanceof Blob || !!existing) ? driveToken(cid) : null
    tokenP?.catch(() => { /* l'erreur est affichée par la section */ })

    if (photo instanceof Blob) await db.warranty_photos.put({ id, blob: photo })
    else if (photo === null) await db.warranty_photos.delete(id)
    await save('warranties', next)
    onClose()
    onSaved(id, tokenP)
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <span className={cls.label}>Photo du ticket</span>
        {url ? (
          <div className="space-y-2">
            <img src={url} alt="Aperçu du ticket" className="max-h-56 w-full rounded-xl bg-card2 object-contain" />
            <div className="flex gap-2">
              <button type="button" className={`${cls.ghost} flex-1 text-sm`} onClick={() => camRef.current?.click()}>Reprendre</button>
              <button type="button" className={`${cls.ghost} flex-1 text-sm`} onClick={() => galRef.current?.click()}>Galerie</button>
              <button type="button" className={`${cls.danger} text-sm`} onClick={() => setPhoto(null)}>Retirer</button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {hadPhoto && <p className="text-xs text-muted">La photo actuelle n’est pas sur cet appareil : en choisir une nouvelle la remplace.</p>}
            <div className="flex gap-2">
              <button type="button" className={`${cls.ghost} flex-1`} disabled={compressing} onClick={() => camRef.current?.click()}>
                {compressing ? 'Compression…' : '📷 Prendre une photo'}
              </button>
              <button type="button" className={`${cls.ghost} flex-1`} disabled={compressing} onClick={() => galRef.current?.click()}>Galerie</button>
            </div>
          </div>
        )}
        <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void pick(f) }} />
        <input ref={galRef} type="file" accept="image/*" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void pick(f) }} />
      </div>

      <label className="block"><span className={cls.label}>Nom (aussi le nom du fichier sur Drive)</span>
        <input className={cls.input} value={name} autoFocus={!initial} placeholder="ex : Lave-linge Bosch"
          onChange={(e) => { setName(e.target.value); setError('') }} /></label>

      <div className="grid grid-cols-2 gap-3">
        <label><span className={cls.label}>Achat</span>
          <input type="date" className={cls.input} value={purchase} onChange={(e) => setPurchase(e.target.value)} /></label>
        <label><span className={cls.label}>Fin de garantie</span>
          <input type="date" className={cls.input} value={end} min={purchase || undefined} onChange={(e) => { setEnd(e.target.value); setError('') }} /></label>
      </div>
      <div className="flex flex-wrap gap-2" aria-label="Durée de garantie">
        {DURATIONS.map(([n, label]) => {
          const v = addYears(purchase || today(), n)
          return <button key={n} type="button" className={cls.chip(end === v)} onClick={() => setEnd(v)}>{label}</button>
        })}
      </div>

      <div className="grid grid-cols-[1fr_8rem] gap-2">
        <label><span className={cls.label}>Magasin (facultatif)</span>
          <input className={cls.input} value={store} placeholder="ex : Darty" onChange={(e) => setStore(e.target.value)} /></label>
        <label><span className={cls.label}>Prix (facultatif)</span>
          <input className={cls.input} inputMode="decimal" placeholder="€" value={price} onChange={(e) => { setPrice(e.target.value); setError('') }} /></label>
      </div>

      {error && <p className="text-sm text-neg">{error}</p>}

      <div className="flex gap-2">
        <button className={`${cls.primary} flex-1`} type="submit" disabled={compressing}>Enregistrer</button>
        {initial && !confirmDel && <button type="button" className={cls.danger} onClick={() => setConfirmDel(true)}>Supprimer</button>}
      </div>
      {initial && confirmDel && (
        <div className="space-y-3 rounded-xl bg-neg/10 p-3">
          <p className="text-sm">
            Supprimer « {initial.name} » de l’appli ?{initial.drive_file_id ? ' La photo reste dans ton dossier Garanties sur Drive.' : ''}
          </p>
          <div className="flex gap-2">
            <button type="button" className={`${cls.danger} flex-1`} onClick={async () => { await removeWarranty(initial); onDeleted() }}>Supprimer</button>
            <button type="button" className={`${cls.ghost} flex-1`} onClick={() => setConfirmDel(false)}>Annuler</button>
          </div>
        </div>
      )}
    </form>
  )
}
