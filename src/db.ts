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

/* ---------------- PEA ---------------- */

export type PeaOpKind = 'versement' | 'retrait' | 'achat' | 'vente' | 'dividende' | 'frais'

/** Grille de courtage : frais = fixe + pourcentage, borné par un minimum et un maximum. */
export interface FeeGrid {
  fixed: number // CENTIMES
  pct_bp: number // points de base (0,12 % = 12)
  min: number // CENTIMES
  max: number // CENTIMES, 0 = pas de plafond
}

export interface PeaPlan extends Base {
  name: string
  opened_on: string // 'YYYY-MM-DD' (sert au calcul des 5 ans)
  fees: FeeGrid
  ttf_bp: number // taux de la taxe sur les transactions financières, en points de base (0,4 % = 40)
}

export interface PeaAsset extends Base {
  name: string
  symbol: string // ticker ou ISIN
  ttf: boolean // soumis à la TTF (action française > 1 Md€ de capitalisation)
  price_e4: number // dernier cours connu, en 1/10 000 € (4 décimales)
  price_date: string
}

export interface PeaOp extends Base {
  plan_id: string
  date: string
  kind: PeaOpKind
  asset_id: string | null
  qty: number // achat / vente
  price_e4: number // achat / vente : cours unitaire en 1/10 000 €
  amount: number // CENTIMES : brut (achat/vente) ou montant (versement, retrait, dividende, frais)
  fees: number // CENTIMES : courtage
  tax: number // CENTIMES : TTF
  note: string
}

export type Row = Account | Category | Transaction | PeaPlan | PeaAsset | PeaOp
export type TableName = 'accounts' | 'categories' | 'transactions' | 'pea_plans' | 'pea_assets' | 'pea_ops'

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
  pea_plans!: Table<PeaPlan, string>
  pea_assets!: Table<PeaAsset, string>
  pea_ops!: Table<PeaOp, string>
  outbox!: Table<OutboxOp, string>
  constructor() {
    super('budget-app')
    this.version(1).stores({
      accounts: 'id, updated_at',
      categories: 'id, updated_at',
      transactions: 'id, date, account_id, category_id, status, updated_at',
      outbox: 'id, at',
    })
    // Version 2 : ajout du PEA (les tables existantes sont conservées telles quelles)
    this.version(2).stores({
      pea_plans: 'id, updated_at',
      pea_assets: 'id, updated_at',
      pea_ops: 'id, plan_id, asset_id, date, updated_at',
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

const SEED: [string, string][] =[
  ['Courses', '#FF3B30'],       // Rouge
  ['Logement', '#FF8C00'],      // Orange
  ['Transport', '#FFD600'],     // Jaune
  ['Resto', '#A3D900'],         // Vert citron
  ['Santé', '#00C853'],         // Vert
  ['Loisirs', '#00C9A7'],       // Turquoise
  ['Abonnements', '#00B0FF'],   // Bleu ciel
  ['Cadeau', '#4169E1'],        // Bleu
  ['lbc', '#8B5CF6'],           // Violet
  ['Autre', '#E84393'],         // Rose
]

// Anciennes couleurs (thème vert/terre) → palette bleue du Dark Integral
const OLD_TO_NEW: Record<string, string> = {
  '#4d7c5a': '#3985D6', '#7c6a4d': '#6FB1F0', '#4d6a7c': '#2A6CB8', '#a0623c': '#8FC4F5',
  '#9c4d5a': '#4FD1C5', '#6b5a9c': '#7C8CF8', '#5a8f8f': '#1F4F8F', '#8a8a80': '#94A3B8',
}

export async function seedIfEmpty() {
  for (const c of await db.categories.toArray()) {
    const next = OLD_TO_NEW[c.color.toLowerCase()]
    if (next) await save('categories', { ...c, color: next })
  }
  if ((await db.categories.count()) > 0) return
  for (const [name, color] of SEED) {
    await save('categories', { id: uid(), name, color, updated_at: 0, deleted_at: null })
  }
}
