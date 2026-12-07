import type { OutboxOp } from '../db'

/**
 * Le cœur de l'appli ne connaît QUE cette interface.
 * Étape 3 : GoogleDriveProvider. Plus tard : SelfHostedProvider (ton serveur).
 */
export interface SyncProvider {
  isConnected(): Promise<boolean>
  connect(): Promise<void>
  push(deviceId: string, ops: OutboxOp[]): Promise<void>
  pull(cursor: string | null): Promise<{ ops: OutboxOp[]; cursor: string }>
}

/** Version vide pour l'étape 1 : ne fait rien. */
export const NullProvider: SyncProvider = {
  isConnected: async () => false,
  connect: async () => {},
  push: async () => {},
  pull: async () => ({ ops: [], cursor: '' }),
}
