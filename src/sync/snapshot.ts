import { db, dedupeCategories, DEFAULT_EXPENSE_IDS, type Category, type Row, type TableName } from '../data/db'

/** Toutes les tables synchronisées/sauvegardées (chaque ligne a id, updated_at et deleted_at).
 *  Les photos des garanties (warranty_photos) n'y sont volontairement PAS : elles vivent sur Drive. */
const TABLES: TableName[] = [
  'accounts', 'categories', 'transactions', 'recurrings', 'budgets', 'transfers', 'goals', 'trips', 'warranties',
  'pea_plans', 'pea_assets', 'pea_ops',
]
const SCHEMA = 8 // version de la base (db.ts) au moment de l'écriture de ce fichier

export interface Snapshot {
  app: 'budget-app'
  schema: number
  exported_at: number
  tables: Record<string, Row[]>
}

/* ---------- export / fusion ---------- */

export async function exportSnapshot(): Promise<Snapshot> {
  const tables: Record<string, Row[]> = {}
  for (const t of TABLES) tables[t] = (await db.table(t).toArray()) as Row[]
  return { app: 'budget-app', schema: SCHEMA, exported_at: Date.now(), tables }
}

const valid = (r: unknown): r is Row =>
  !!r && typeof (r as Row).id === 'string' && typeof (r as Row).updated_at === 'number'

/**
 * Retire les catégories par défaut créées à l'installation de cet appareil, jamais modifiées ni utilisées,
 * et absentes du fichier importé (tu les avais renommées ou supprimées, ou le fichier a d'anciens identifiants).
 */
async function dropUnusedDefaults(incoming: Row[]) {
  const cats = incoming as Category[]
  if (!cats.some((c) => !c.deleted_at && (c.kind ?? 'depense') === 'depense' && !c.trip)) return
  const inFile = new Set(cats.map((c) => c.id))
  const used = new Set<string | null>([
    ...(await db.transactions.toArray()).map((t) => t.category_id),
    ...(await db.recurrings.toArray()).map((r) => r.category_id),
    ...(await db.budgets.toArray()).map((b) => b.category_id),
  ])
  const local = await db.categories.bulkGet(DEFAULT_EXPENSE_IDS)
  await db.categories.bulkDelete(
    local.flatMap((c) => (c && c.updated_at === 0 && !inFile.has(c.id) && !used.has(c.id) ? [c.id] : [])),
  )
}

/** Fusionne un fichier dans la base locale. Renvoie le nombre de lignes ajoutées ou mises à jour. */
export async function mergeSnapshot(snap: Snapshot): Promise<number> {
  if (!snap || snap.app !== 'budget-app' || typeof snap.tables !== 'object') throw new Error('Fichier non reconnu.')
  if (snap.schema > SCHEMA) throw new Error('Cette sauvegarde vient d’une version plus récente de l’appli : mets l’appli à jour.')
  let changed = 0
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) {
      const rows = snap.tables[t]
      if (!Array.isArray(rows)) continue
      const table = db.table(t)
      const local = new Map<string, number>(((await table.toArray()) as Row[]).map((r) => [r.id, r.updated_at]))
      const newer = rows.filter(valid).filter((r) => (local.get(r.id) ?? -1) < r.updated_at)
      if (newer.length) {
        await table.bulkPut(newer)
        changed += newer.length
      }
    }
    await dropUnusedDefaults(snap.tables.categories ?? [])
  })
  await dedupeCategories()
  return changed
}

/* ---------- chiffrement (AES-256-GCM, clé dérivée du mot de passe avec PBKDF2) ---------- */

interface Envelope {
  app: 'budget-app'
  enc: 'aes-gcm'
  kdf: 'pbkdf2-sha256'
  iter: number
  salt: string
  iv: string
  data: string
}

const ITER = 310_000
const te = new TextEncoder()
const td = new TextDecoder()

const toB64 = (u: Uint8Array) => {
  let s = ''
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000))
  return btoa(s)
}
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

async function deriveKey(pass: string, salt: Uint8Array, iter: number) {
  const base = await crypto.subtle.importKey('raw', te.encode(pass), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: iter, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  )
}

/** Texte du fichier : chiffré si un mot de passe est fourni, JSON lisible sinon. */
export async function serializeBackup(snap: Snapshot, passphrase: string): Promise<string> {
  const json = JSON.stringify(snap)
  if (!passphrase) return json
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveKey(passphrase, salt, ITER)
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(json)))
  const env: Envelope = { app: 'budget-app', enc: 'aes-gcm', kdf: 'pbkdf2-sha256', iter: ITER, salt: toB64(salt), iv: toB64(iv), data: toB64(cipher) }
  return JSON.stringify(env)
}

export async function parseBackup(text: string, passphrase: string): Promise<Snapshot> {
  let obj: unknown
  try { obj = JSON.parse(text) } catch { throw new Error('Fichier illisible (ce n’est pas du JSON).') }
  const env = obj as Partial<Envelope>
  if (env && env.enc === 'aes-gcm') {
    if (!passphrase) throw new Error('Ce fichier est chiffré : saisis le mot de passe.')
    try {
      const key = await deriveKey(passphrase, fromB64(env.salt!), env.iter!)
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(env.iv!) as BufferSource }, key, fromB64(env.data!) as BufferSource)
      return JSON.parse(td.decode(plain)) as Snapshot
    } catch {
      throw new Error('Mot de passe incorrect ou fichier abîmé.')
    }
  }
  return obj as Snapshot
}

/* ---------- fichier sur l'appareil ---------- */

export async function downloadBackup(passphrase: string) {
  const text = await serializeBackup(await exportSnapshot(), passphrase)
  const day = new Date().toISOString().slice(0, 10)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  a.download = `budget-app-${day}${passphrase ? '-chiffre' : ''}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}

export async function importBackup(file: File, passphrase: string): Promise<number> {
  return mergeSnapshot(await parseBackup(await file.text(), passphrase))
}
