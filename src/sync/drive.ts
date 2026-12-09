import type { RemoteStore } from './SyncProvider'

// « drive.appdata » : dossier caché réservé à l'appli, invisible dans ton Drive ; l'appli ne voit AUCUN autre fichier.
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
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

/** Ouvre la fenêtre de connexion Google (à appeler depuis un clic) et renvoie un jeton valable ~1 h. */
async function getToken(clientId: string): Promise<string> {
  await loadGoogleScript()
  return new Promise((resolve, reject) => {
    const client = (window as any).google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (r: any) => (r.error ? reject(new Error('Connexion Google refusée.')) : resolve(r.access_token)),
      error_callback: (e: any) => reject(new Error(e?.type === 'popup_closed' ? 'Connexion annulée.' : 'Connexion Google impossible.')),
    })
    client.requestAccessToken({ prompt: '' })
  })
}

class DriveStore implements RemoteStore {
  private token: string
  constructor(token: string) { this.token = token }

  private async api(url: string, init: RequestInit = {}) {
    const res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${this.token}` } })
    if (!res.ok) {
      if (res.status === 401) throw new Error('Session Google expirée : relance la synchronisation.')
      throw new Error(`Google Drive a refusé la requête (${res.status}). Vérifie que l’API Drive est activée pour ton projet.`)
    }
    return res
  }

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
  return new DriveStore(await getToken(clientId.trim()))
}
