import Dexie, { type Table } from 'dexie'

export type Status = 'normal' | 'a_verifier' | 'a_rembourser' | 'remboursement_attendu'
export type AccountType = 'courant' | 'epargne' | 'pea' | 'especes'
export type InstrumentType = 'action_fr_ttf' | 'action_fr' | 'action_ue' | 'etf'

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
  broker?: string // id du courtier (voir fees.ts), pour les PEA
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

/** Ordre de Bourse (achat / vente) sur un PEA. */
export interface Order extends Base {
  account_id: string
  date: string // 'YYYY-MM-DD'
  side: 'achat' | 'vente'
  instrument: InstrumentType
  label: string // nom ou ticker
  quantity: number
  amount: number // montant BRUT en CENTIMES (quantité × cours)
  fees: number // frais de courtage en CENTIMES (calculés, modifiables)
  tax: number // TTF en CENTIMES (calculée, modifiable)
}

export type Row = Account | Category | Transaction | Order
export type TableName = 'accounts' | 'categories' | 'transactions' | 'orders'

// File d'attente des modifications à envoyer lors de la prochaine synchro
export interface OutboxOp {
  id: string
  table: TableName
  row: Row
  at: number
}

class AppDB extends Dexie {
  accounts!: Table<Account, string>
  categories!: Table<Category, string>
  transactions!: Table<Transaction, string>
  orders!: Table<Order, string>
  outbox!: Table<OutboxOp, string>
  constructor() {
    super('budget-app')
    this.version(1).stores({
      accounts: 'id, updated_at',
      categories: 'id, updated_at',
      transactions: 'id, date, account_id, category_id, status, updated_at',
      outbox: 'id, at',
    })
    // v2 : ajout des ordres de Bourse (les données existantes sont conservées)
    this.version(2).stores({
      orders: 'id, date, account_id, updated_at',
    })
  }
}
export const db = new AppDB()

export const uid = () => crypto.randomUUID()

/** Écrit une ligne ET l'ajoute à la file d'attente, dans la même transaction. */
export async function save<T extends Row>(table: TableName, row: T) {
  const r = { ...row, updated_at: Date.now() }
  const t = db[table] as unknown as Table<T, string>
  await db.transaction('rw', t, db.outbox, async () => {
    await t.put(r)
    await db.outbox.put({ id: uid(), table, row: r, at: r.updated_at })
  })
}

/** Suppression logique : la ligne reste, marquée comme supprimée. */
export async function remove(table: TableName, row: Row) {
  await save(table, { ...row, deleted_at: Date.now() })
}

/** Supprime un compte ET ses dépenses / ordres (suppression logique, synchronisable). */
export async function removeAccount(acc: Account) {
  const txs = await db.transactions.where('account_id').equals(acc.id).filter((t) => !t.deleted_at).toArray()
  const ords = await db.orders.where('account_id').equals(acc.id).filter((o) => !o.deleted_at).toArray()
  await db.transaction('rw', db.accounts, db.transactions, db.orders, db.outbox, async () => {
    for (const t of txs) await remove('transactions', t)
    for (const o of ords) await remove('orders', o)
    await remove('accounts', acc)
  })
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
