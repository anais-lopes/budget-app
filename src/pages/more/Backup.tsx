import { useRef, useState } from 'react'
import { Card, cls } from '../../components/ui'
import { downloadBackup, importBackup } from '../../sync/snapshot'
import { syncWith } from '../../sync/SyncProvider'
import { connectDrive } from '../../sync/drive'

const LS_CLIENT = 'gdrive_client_id'
const LS_LAST = 'gdrive_last_sync'
const read = (k: string) => { try { return localStorage.getItem(k) ?? '' } catch { return '' } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* mode privé */ } }

export default function Backup() {
  const [pass, setPass] = useState('')
  const [clientId, setClientId] = useState(() => read(LS_CLIENT))
  const [last, setLast] = useState(() => read(LS_LAST))
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  async function run(job: () => Promise<string>) {
    setBusy(true); setMsg(null)
    try { setMsg({ ok: true, text: await job() }) }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Une erreur est survenue.' }) }
    finally { setBusy(false) }
  }

  const exportFile = () => run(async () => {
    await downloadBackup(pass)
    return pass ? 'Fichier chiffré téléchargé.' : 'Fichier téléchargé (non chiffré : garde-le en lieu sûr).'
  })

  const importFile = (f: File) => run(async () => {
    const n = await importBackup(f, pass)
    return n > 0 ? `${n} élément(s) restauré(s) ou mis à jour.` : 'Rien de plus récent dans ce fichier : tes données sont déjà à jour.'
  })

  const syncDrive = () => run(async () => {
    if (!clientId.trim()) throw new Error('Colle d’abord ton identifiant client Google.')
    if (pass.length < 8) throw new Error('Choisis un mot de passe de 8 caractères minimum : il chiffre tes données avant l’envoi.')
    write(LS_CLIENT, clientId.trim())
    const { merged } = await syncWith(await connectDrive(clientId), pass)
    const now = new Date().toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
    write(LS_LAST, now); setLast(now)
    return merged > 0 ? `Synchronisé : ${merged} élément(s) récupéré(s) depuis Drive.` : 'Synchronisé : Drive est à jour.'
  })

  return (
    <Card className="space-y-5">
      <div>
        <div className="font-medium">Sauvegarde et synchronisation</div>
        <p className="text-sm text-muted">Tes données restent chiffrées avec ton mot de passe avant de quitter l’appareil.</p>
      </div>

      <label className="block"><span className={cls.label}>Mot de passe de chiffrement</span>
        <input type="password" className={cls.input} value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="off" placeholder="8 caractères minimum" />
        <span className="mt-1 block text-xs text-muted">Il n’est jamais enregistré. Si tu l’oublies, les données chiffrées sont irrécupérables.</span>
      </label>

      <div className="space-y-3">
        <div className="text-sm font-medium">Fichier JSON</div>
        <div className="flex gap-2">
          <button className={`${cls.ghost} flex-1`} disabled={busy} onClick={exportFile}>Exporter</button>
          <button className={`${cls.ghost} flex-1`} disabled={busy} onClick={() => fileRef.current?.click()}>Importer</button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importFile(f) }} />
        </div>
        <p className="text-xs text-muted">Sans mot de passe, le fichier exporté n’est pas chiffré. À l’import, les données sont fusionnées avec celles de l’appareil : la version la plus récente de chaque ligne gagne.</p>
      </div>

      <div className="space-y-3">
        <div className="text-sm font-medium">Google Drive</div>
        <label className="block"><span className={cls.label}>Identifiant client Google (OAuth)</span>
          <input className={cls.input} value={clientId} onChange={(e) => setClientId(e.target.value)} autoComplete="off" placeholder="xxxx.apps.googleusercontent.com" />
        </label>
        <button className={`${cls.primary} w-full`} disabled={busy} onClick={syncDrive}>{busy ? 'Un instant…' : 'Synchroniser avec Drive'}</button>
        <p className="text-xs text-muted">{last ? `Dernière synchronisation : ${last}` : 'Jamais synchronisé.'} Le fichier est stocké dans un dossier caché de ton Drive, réservé à l’appli.</p>
      </div>

      {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-pos' : 'text-neg'}`}>{msg.text}</p>}
    </Card>
  )
}
