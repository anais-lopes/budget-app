import { db, save, type Warranty } from '../data/db'
import { driveApi, DriveError } from './drive'

/* ---------- compression (sur l'appareil, avant tout stockage) ---------- */

const MAX_SIDE = 1600 // px : un ticket reste parfaitement lisible
const QUALITY = 0.72

/** Réduit une photo (≈ 4 Mo → ≈ 300 Ko) en JPEG. L'orientation de l'appareil photo est respectée. */
export async function compressPhoto(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode().catch(() => { throw new Error('Image illisible : essaie une autre photo.') })
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.naturalWidth * scale)
    canvas.height = Math.round(img.naturalHeight * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Compression impossible sur cet appareil.')
    ctx.fillStyle = '#fff' // fond blanc si l'image a de la transparence (PNG, capture d'écran)
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', QUALITY))
    if (!blob) throw new Error('Compression impossible sur cet appareil.')
    // Si l'original était déjà plus léger (petite image), on le garde
    return file.size < blob.size && file.type === 'image/jpeg' ? file : blob
  } finally {
    URL.revokeObjectURL(url)
  }
}

/* ---------- Google Drive : dossier visible « Garanties » ---------- */

const FOLDER = 'Garanties'
const FOLDER_MIME = 'application/vnd.google-apps.folder'
const API = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'

/** Nom du fichier sur Drive : le nom choisi + .jpg (sans caractères gênants). */
export const photoFileName = (w: Pick<Warranty, 'name'>) =>
  `${w.name.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim() || 'Garantie'}.jpg`

const q = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")

/** Trouve le dossier « Garanties » créé par l'appli, ou le crée à la racine de ton Drive. */
async function folderId(token: string): Promise<string> {
  const query = encodeURIComponent(`name='${q(FOLDER)}' and mimeType='${FOLDER_MIME}' and trashed=false`)
  const res = await driveApi(token, `${API}?q=${query}&fields=files(id)&orderBy=createdTime`)
  const { files } = (await res.json()) as { files: { id: string }[] }
  if (files[0]) return files[0].id
  const created = await driveApi(token, `${API}?fields=id`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: FOLDER, mimeType: FOLDER_MIME }),
  })
  return ((await created.json()) as { id: string }).id
}

async function upload(token: string, parent: string, name: string, blob: Blob): Promise<string> {
  const b = `b${crypto.randomUUID()}`
  const meta = JSON.stringify({ name, parents: [parent], mimeType: 'image/jpeg' })
  const body = new Blob([
    `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n`,
    `--${b}\r\nContent-Type: image/jpeg\r\n\r\n`, blob, `\r\n--${b}--`,
  ])
  const res = await driveApi(token, `${UPLOAD}?uploadType=multipart&fields=id`, {
    method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${b}` }, body,
  })
  return ((await res.json()) as { id: string }).id
}

async function rename(token: string, id: string, name: string) {
  await driveApi(token, `${API}/${id}?fields=id`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }),
  })
}

/** Ce qu'il reste à faire sur Drive pour une garantie : envoyer la photo, la renommer, ou rien. */
export function driveTodo(w: Warranty, hasLocal: boolean): 'upload' | 'rename' | null {
  if (!w.has_photo) return null
  if (!w.drive_file_id) return hasLocal ? 'upload' : null
  return w.drive_name !== photoFileName(w) ? 'rename' : null
}

/**
 * Envoie sur Drive les photos pas encore envoyées et renomme celles dont le nom a changé.
 * `only` : limite à certaines garanties. Renvoie le nombre de fichiers traités.
 */
export async function pushWarrantyPhotos(token: string, only?: string[]): Promise<number> {
  const list = (await db.warranties.filter((w) => !w.deleted_at).toArray()).filter((w) => !only || only.includes(w.id))
  let parent: string | null = null
  let done = 0
  for (const w of list) {
    const local = await db.warranty_photos.get(w.id)
    const todo = driveTodo(w, !!local)
    if (!todo) continue
    const name = photoFileName(w)
    if (todo === 'rename') {
      try {
        await rename(token, w.drive_file_id!, name)
        await save('warranties', { ...w, drive_name: name })
        done++
        continue
      } catch (e) {
        // Fichier supprimé du Drive entre-temps : on le renvoie si la photo est encore sur l'appareil
        if (!(e instanceof DriveError && e.status === 404) || !local) throw e
      }
    }
    if (!local) continue
    parent ??= await folderId(token)
    const id = await upload(token, parent, name, local.blob)
    await save('warranties', { ...w, drive_file_id: id, drive_name: name })
    done++
  }
  return done
}

/** Récupère depuis Drive la photo d'une garantie (ex. sur un autre appareil) et la garde sur celui-ci. */
export async function pullWarrantyPhoto(token: string, w: Warranty): Promise<Blob> {
  if (!w.drive_file_id) throw new Error('Cette photo n’a pas encore été envoyée sur Drive.')
  try {
    const blob = await (await driveApi(token, `${API}/${w.drive_file_id}?alt=media`)).blob()
    await db.warranty_photos.put({ id: w.id, blob })
    return blob
  } catch (e) {
    if (e instanceof DriveError && e.status === 404) throw new Error('La photo n’est plus dans ton dossier Garanties sur Drive.')
    throw e
  }
}

/** Lien pour ouvrir la photo dans Google Drive. */
export const driveLink = (id: string) => `https://drive.google.com/file/d/${id}/view`
