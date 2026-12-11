import { db } from '../data/db'
import { exportSnapshot, mergeSnapshot, parseBackup, serializeBackup } from './snapshot'

/**
 * Le cœur de l'appli ne connaît QUE cette interface : un endroit où lire et écrire UN fichier texte.
 * Aujourd'hui : Google Drive (drive.ts). Plus tard : ton serveur perso (API + PostgreSQL),
 * il suffira d'écrire une autre classe qui implémente RemoteStore.
 */
export interface RemoteStore {
  read(): Promise<string | null> // null = rien encore enregistré
  write(content: string): Promise<void>
}

/**
 * Synchronise cet appareil avec le stockage distant :
 *  1. lit le fichier distant et le FUSIONNE avec les données locales (la modification la plus récente de chaque ligne gagne ;
 *     une suppression est une ligne marquée `deleted_at`, donc elle se propage aussi) ;
 *  2. réécrit le fichier distant avec l'ensemble fusionné.
 * Rien n'est jamais écrasé sans avoir été fusionné d'abord : aucune perte de données.
 */
export async function syncWith(store: RemoteStore, passphrase: string): Promise<{ merged: number }> {
  const startedAt = Date.now()
  const remote = await store.read()
  const merged = remote ? await mergeSnapshot(await parseBackup(remote, passphrase)) : 0
  await store.write(await serializeBackup(await exportSnapshot(), passphrase))
  // La file d'attente « outbox » ne sert plus : le fichier complet est envoyé à chaque synchro.
  await db.outbox.where('at').belowOrEqual(startedAt).delete()
  return { merged }
}
