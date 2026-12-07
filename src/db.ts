import Dexie, { type Table } from 'dexie'

export type Status = 'normal' | 'a_verifier' | 'a_rembourser' | 'remboursement_attendu'
export type AccountType = 'courant' | 'epargne' | 'pea' | 'especes'

// Champs communs : indispensables pour la synchro (Drive aujourd'hui, serveur perso demain)
interface Base {
  id: string // UUID généré sur l'appareil
  updated_at: number // timestamp ms, règle "dernière modification gagne"
  deleted_at: number | null // suppression logique
}

export interface Account extends Base {
  name: string
  type: AccountType
  currency: string // 'EUR', 'USD'...
  opening_balance: number // en CENTIMES
  opening_date: string // 'YYYY-MM-DD'
}
export interface Category extends Base { name: string; color: string }
export interface Transaction extends Base {
  amount: number // en CENTIMES, toujours positif (c'est une dépense)
  date: string // 'YYYY-MM-DD'
  account_id: string
  category_id: string
  note: string
  status: Status
}

export type TableName = 'accounts' | 'categories' | 'transactions'

// File d'attente des modifications à envoyer lors de la prochaine synchro
export interface OutboxOp {
  id: string
  table: TableName
  row: Account | Category | Transaction
  at: number
}

class AppDB extends Dexie {
  accounts!: Table<Account, string>
  categories!: Table<Category, string>
  transactions!: Table<Transaction, string>
  outbox!: Table<OutboxOp, string>
  constructor() {
    super('budget-app')
    this.version(1).stores({
      accounts: 'id, updated_at',
      categories: 'id, updated_at',
      transactions: 'id, date, account_id, category_id, status, updated_at',
      outbox: 'id, at',
    })
  }
}
export const db = new AppDB()

export const uid = () => crypto.randomUUID()

/** Écrit une ligne ET l'ajoute à la file d'attente, dans la même transaction. */
export async function save<T extends Account | Category | Transaction>(table: TableName, row: T) {
  const r = { ...row, updated_at: Date.now() }
  const t = db[table] as unknown as Table<T, string>
  await db.transaction('rw', t, db.outbox, async () => {
    await t.put(r)
    await db.outbox.put({ id: uid(), table, row: r, at: r.updated_at })
  })
}

/** Suppression logique : la ligne reste, marquée comme supprimée. */
export async function remove(table: TableName, row: Account | Category | Transaction) {
  await save(table, { ...row, deleted_at: Date.now() })
}

export async function seedIfEmpty() {
  if ((await db.categories.count()) > 0) return
  const cats: [string, string][] = [
    ['Courses', '#4d7c5a'], ['Logement', '#7c6a4d'], ['Transport', '#4d6a7c'],
    ['Restaurants', '#a0623c'], ['Santé', '#9c4d5a'], ['Loisirs', '#6b5a9c'],
    ['Abonnements', '#5a8f8f'], ['Autre', '#8a8a80'],
  ]
  for (const [name, color] of cats) {
    await save('categories', { id: uid(), name, color, updated_at: 0, deleted_at: null })
  }
}
