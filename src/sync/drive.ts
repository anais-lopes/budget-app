import type { RemoteStore } from './SyncProvider'

// « drive.appdata » : dossier caché réservé à l'appli (fichier de synchro chiffré).
// « drive.file » : uniquement les fichiers CRÉÉS par l'appli (dossier visible « Garanties ») ; le reste de ton Drive reste invisible pour elle.
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/drive.file'
const FILE_NAME = 'budget-app-data.json'

/* eslint-disable @typescript-eslint/no-explicit-any */
let gis: Promise<void> | null = null
function loadGoogleScript(): Promise<void> {
  if (!gis) {
    gis = new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = 'https://accounts.google.com/gsi/client'
      s.onload = () => resolve()
      s.onerror = () => { gis = null; reject(new Error('Impossible de joindre Google : vérifie ta connexion.')) }
      document.head.appendChild(s)
    })
  }
  return gis
}

/** Charge le script Google à l'avance : la fenêtre de connexion s'ouvre alors tout de suite au clic. */
export const preloadGoogle = () => { loadGoogleScript().catch(() => { /* hors ligne : on réessaiera au clic */ }) }

// Jeton gardé en mémoire (jamais enregistré) : évite de rouvrir la fenêtre Google à chaque envoi pendant ~1 h.
let cached: { clientId: string; token: string; exp: number } | null = null

/** Ouvre la fenêtre de connexion Google (à appeler depuis un clic) et renvoie un jeton valable ~1 h. */
export async function driveToken(clientId: string): Promise<string> {
  clientId = clientId.trim()
  if (cached && cached.clientId === clientId && cached.exp > Date.now()) return cached.token
  await loadGoogleScript()
  return new Promise((resolve, reject) => {
    const client = (window as any).google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (r: any) => {
        if (r.error) return reject(new Error('Connexion Google refusée.'))
        const g = (window as any).google.accounts.oauth2
        if (g.hasGrantedAllScopes && !g.hasGrantedAllScopes(r, ...SCOPE.split(' '))) {
          return reject(new Error('Autorise l’accès à Google Drive (les deux cases) pour continuer.'))
        }
        cached = { clientId, token: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000 - 60_000 }
        resolve(r.access_token)
      },
      error_callback: (e: any) => reject(new Error(e?.type === 'popup_closed' ? 'Connexion annulée.' : 'Connexion Google impossible.')),
    })
    client.requestAccessToken({ prompt: '' })
  })
}

/** Erreur Drive avec son code HTTP (ex. 404 = fichier supprimé du Drive). */
export class DriveError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

/** Appel authentifié à l'API Drive. */
export async function driveApi(token: string, url: string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } })
  if (!res.ok) {
    if (res.status === 401) { cached = null; throw new DriveError(401, 'Session Google expirée : réessaie.') }
    if (res.status === 404) throw new DriveError(404, 'Fichier introuvable sur Google Drive.')
    throw new DriveError(res.status, `Google Drive a refusé la requête (${res.status}). Vérifie que l’API Drive est activée pour ton projet.`)
  }
  return res
}

class DriveStore implements RemoteStore {
  private token: string
  constructor(token: string) { this.token = token }

  private api(url: string, init: RequestInit = {}) { return driveApi(this.token, url, init) }

  private async findId(): Promise<string | null> {
    const q = encodeURIComponent(`name='${FILE_NAME}' and trashed=false`)
    const res = await this.api(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id)`)
    const { files } = (await res.json()) as { files: { id: string }[] }
    return files[0]?.id ?? null
  }

  async read() {
    const id = await this.findId()
    if (!id) return null
    return (await this.api(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`)).text()
  }

  async write(content: string) {
    const id = await this.findId()
    if (id) {
      await this.api(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: content,
      })
      return
    }
    const b = `b${crypto.randomUUID()}`
    const body =
      `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: FILE_NAME, parents: ['appDataFolder'] })}\r\n` +
      `--${b}\r\nContent-Type: application/json\r\n\r\n${content}\r\n--${b}--`
    await this.api('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
      method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${b}` }, body,
    })
  }
}

export async function connectDrive(clientId: string): Promise<RemoteStore> {
  return new DriveStore(await driveToken(clientId))
}
