import Dexie, { type Table } from 'dexie'

export type Status = 'normal' | 'a_verifier' | 'a_rembourser' | 'remboursement_attendu'
export type AccountType = 'courant' | 'epargne' | 'pea' | 'especes' | 'titres' | 'assurance_vie' | 'autre'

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
  bank?: string // banque (sert au regroupement dans la liste des comptes)
  color?: string // couleur de la carte du compte, ex : '#6D4AE0'
}
export type TxKind = 'depense' | 'revenu'
export type Frequency = 'hebdo' | 'mensuel' | 'trimestriel' | 'annuel'

// kind : une catégorie sert soit aux dépenses, soit aux revenus
export interface Category extends Base {
  name: string
  color: string
  kind: TxKind
  trip?: boolean // catégorie de voyage (Transport, Hébergement…) : proposée seulement pour une dépense de voyage
}
export interface Transaction extends Base {
  kind: TxKind // 'depense' ou 'revenu'
  amount: number // en CENTIMES, toujours positif ; le sens est donné par `kind`
  date: string // 'YYYY-MM-DD'
  account_id: string
  category_id: string
  note: string
  status: Status
  cash_account_id?: string // si renseigné : retrait d'espèces vers ce compte
  recurring_id?: string | null // renseigné si l'opération vient d'une récurrence
  pointed?: boolean // pointée (vérifiée sur le relevé bancaire) : appui long sur la ligne
  trip_id?: string | null // dépense rattachée à un voyage
  fx_amount?: number | null // montant payé en devise étrangère, en CENTIMES de cette devise (informatif)
  fx_currency?: string | null // devise de fx_amount, ex : 'JPY'
}

/** Modèle d'opération récurrente : génère de vraies transactions à chaque échéance. */
export interface Recurring extends Base {
  kind: TxKind | 'virement' // 'virement' : récurrence d'un virement interne (account_id → to_account_id)
  amount: number // CENTIMES, positif
  account_id: string
  category_id: string
  note: string
  freq: Frequency
  start_date: string // première échéance ; fixe aussi le jour du mois
  end_date: string | null // dernière échéance possible (optionnel)
  active: boolean
  generated_until: string | null // date de la dernière échéance déjà générée
  to_account_id?: string | null // virements : compte destinataire
  to_amount?: number | null // virements : montant reçu (devise du compte destinataire)
}

/**
 * Virement interne entre deux de MES comptes : ni revenu, ni dépense (jamais compté dans les budgets ni les statistiques).
 * `amount` est dans la devise du compte débité, `to_amount` dans celle du compte crédité (égaux si même devise).
 */
export interface Transfer extends Base {
  date: string
  from_id: string
  to_id: string
  amount: number // CENTIMES
  to_amount: number // CENTIMES
  note: string
  recurring_id?: string | null
  pointed?: boolean // pointé (vérifié sur le relevé) : appui long sur la ligne
}

/**
 * Budget mensuel d'une catégorie (category_id = null : budget GLOBAL), dans une devise.
 * Il s'applique à partir de `from_month` et jusqu'à la prochaine ligne plus récente :
 * modifier le budget de décembre ne réécrit donc pas l'historique de novembre.
 * Un montant de 0 signifie « plus de budget à partir de ce mois ».
 */
export interface Budget extends Base {
  category_id: string | null
  currency: string
  amount: number // CENTIMES par mois
  from_month: string // 'YYYY-MM'
}

/* ---------------- PEA ---------------- */

export type PeaOpKind = 'versement' | 'retrait' | 'achat' | 'vente' | 'dividende' | 'frais'

/** Grille de courtage : frais = fixe + pourcentage, borné par un minimum et un maximum. */
export interface FeeGrid {
  fixed: number // CENTIMES
  pct_bp: number // points de base (0,12 % = 12)
  min: number // CENTIMES
  max: number // CENTIMES, 0 = pas de plafond
  tier_up_to?: number // CENTIMES : jusqu'à ce montant brut, forfait `tier_fee` à la place de la formule (ex : 1,99 € jusqu'à 500 €)
  tier_fee?: number // CENTIMES
}

export interface PeaPlan extends Base {
  name: string
  opened_on: string // 'YYYY-MM-DD' (sert au calcul des 5 ans)
  fees: FeeGrid
  ttf_bp: number // taux de la taxe sur les transactions financières, en points de base (0,4 % = 40)
  broker?: string // id du courtier (voir brokers.ts) : sert à pré-remplir la grille de frais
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

/**
 * Objectif d'épargne. Progression : solde du compte lié si `account_id` est renseigné,
 * sinon le montant `saved` (mis à jour à la main avec « + Versement »).
 */
export interface Goal extends Base {
  name: string
  target: number // CENTIMES
  currency: string
  deadline: string | null // 'YYYY-MM-DD' (optionnel)
  account_id: string | null // compte d'épargne lié (la devise du compte s'applique)
  saved: number // CENTIMES déjà épargnés (suivi manuel)
}

/**
 * Voyage : regroupe des dépenses (Transaction.trip_id) pour en suivre le total et la répartition par catégorie.
 * Ces dépenses restent de vraies dépenses de leur compte, mais ne comptent pas dans les budgets mensuels.
 */
export interface Trip extends Base {
  name: string
  start: string // 'YYYY-MM-DD'
  end: string // 'YYYY-MM-DD' (inclus)
  budget: number | null // CENTIMES (optionnel), dans la devise `currency`
  currency: string // devise du budget (en pratique celle de ta carte : EUR)
  local_currency: string | null // devise du pays, proposée pour « montant en devise » (ex : 'JPY')
}

/**
 * Garantie d'un achat : la photo du ticket est gardée sur l'appareil (table `warranty_photos`, jamais exportée)
 * et envoyée dans le dossier visible « Garanties » de ton Google Drive. Seules ces infos-ci sont synchronisées.
 */
export interface Warranty extends Base {
  name: string // nom libre, aussi utilisé comme nom du fichier sur Drive
  end: string // fin de garantie 'YYYY-MM-DD' (incluse)
  purchase_date: string | null
  store: string | null
  price: number | null // CENTIMES (EUR)
  has_photo: boolean // une photo a été prise (sur cet appareil ou un autre)
  drive_file_id: string | null // null = photo pas encore envoyée sur Drive
  drive_name: string | null // nom du fichier actuellement sur Drive (pour le renommer si le nom change)
}

/** Photo compressée d'une garantie : reste sur l'appareil, hors synchro et hors sauvegarde JSON. */
export interface WarrantyPhoto {
  id: string // = id de la garantie
  blob: Blob
}

/** Catégorie de revenu des intérêts (identifiant fixe : fusionne entre appareils). */
export const INTEREST_CAT = 'cat-revenu-interets'

export type Row = Account | Category | Transaction | Recurring | Budget | Transfer | PeaPlan | PeaAsset | PeaOp | Goal | Trip | Warranty
export type TableName = 'accounts' | 'categories' | 'transactions' | 'recurrings' | 'budgets' | 'transfers' | 'goals' | 'trips' | 'warranties' | 'pea_plans' | 'pea_assets' | 'pea_ops'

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
  recurrings!: Table<Recurring, string>
  budgets!: Table<Budget, string>
  transfers!: Table<Transfer, string>
  goals!: Table<Goal, string>
  trips!: Table<Trip, string>
  warranties!: Table<Warranty, string>
  warranty_photos!: Table<WarrantyPhoto, string>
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
    // Version 3 : revenus + opérations récurrentes. Les anciennes lignes sont des dépenses.
    this.version(3)
      .stores({ recurrings: 'id, updated_at' })
      .upgrade(async (tx) => {
        await tx.table('transactions').toCollection().modify((t) => { if (!t.kind) t.kind = 'depense' })
        await tx.table('categories').toCollection().modify((c) => { if (!c.kind) c.kind = 'depense' })
      })
    // Version 4 : budgets mensuels
    this.version(4).stores({ budgets: 'id, from_month, updated_at' })
    // Version 5 : virements internes
    this.version(5).stores({ transfers: 'id, date, from_id, to_id, updated_at' })
    // Version 6 : objectifs d'épargne
    this.version(6).stores({ goals: 'id, updated_at' })
    // Version 7 : voyages (les opérations existantes ne changent pas : trip_id est simplement absent)
    this.version(7).stores({ trips: 'id, start, updated_at' })
    // Version 8 : garanties (+ photos des tickets, stockées seulement sur l'appareil)
    this.version(8).stores({ warranties: 'id, end, updated_at', warranty_photos: 'id' })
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

/** Supprime un compte ET tout ce qui s'y rattache (opérations, virements, récurrences) : plus rien d'orphelin. */
export async function removeAccount(acc: Account) {
  const txs = await db.transactions.where('account_id').equals(acc.id).filter((t) => !t.deleted_at).toArray()
  const trs = await db.transfers.filter((t) => !t.deleted_at && (t.from_id === acc.id || t.to_id === acc.id)).toArray()
  const recs = await db.recurrings.filter((r) => !r.deleted_at && (r.account_id === acc.id || r.to_account_id === acc.id)).toArray()
  for (const t of txs) await remove('transactions', t)
  for (const t of trs) await remove('transfers', t)
  for (const r of recs) await remove('recurrings', r)
  // Un objectif lié à ce compte repasse en suivi manuel
  const goals = await db.goals.filter((g) => !g.deleted_at && g.account_id === acc.id).toArray()
  for (const g of goals) await save('goals', { ...g, account_id: null })
  await remove('accounts', acc)
}

/**
 * Supprime un voyage. Ses dépenses sont CONSERVÉES (l'argent a bien été dépensé) :
 * elles restent dans leurs comptes, simplement détachées du voyage.
 */
export async function removeTrip(trip: Trip) {
  const txs = await db.transactions.filter((t) => !t.deleted_at && t.trip_id === trip.id).toArray()
  for (const t of txs) await save('transactions', { ...t, trip_id: null })
  await remove('trips', trip)
}

/** Supprime une garantie et sa photo locale. La copie sur Google Drive, elle, est conservée. */
export async function removeWarranty(w: Warranty) {
  await remove('warranties', w)
  await db.warranty_photos.delete(w.id)
}

/** Supprime un PEA et ses opérations. */
export async function removePlan(plan: PeaPlan) {
  const ops = await db.pea_ops.where('plan_id').equals(plan.id).filter((o) => !o.deleted_at).toArray()
  for (const o of ops) await remove('pea_ops', o)
  await remove('pea_plans', plan)
}

// Catégories de voyage, identifiants FIXES (fusion entre appareils). Couleurs vives pour bien les distinguer.
const TRIP_SEED: [string, string, string][] = [
  ['cat-voyage-transport', 'Transport', '#3985D6'],
  ['cat-voyage-hebergement', 'Hébergement', '#9F7AEA'],
  ['cat-voyage-nourriture', 'Nourriture', '#F59E0B'],
  ['cat-voyage-activites', 'Activités', '#35B58A'],
  ['cat-voyage-shopping', 'Shopping', '#F472B6'],
  ['cat-voyage-divers', 'Divers', '#94A3B8'],
]

// Identifiants FIXES ici aussi : sinon chaque nouvel appareil crée ses propres « Courses », « Logement »… en double.
const SEED: [string, string, string][] = [
  ['cat-depense-courses', 'Courses', '#3985D6'], ['cat-depense-logement', 'Logement', '#6FB1F0'],
  ['cat-depense-transport', 'Transport', '#2A6CB8'], ['cat-depense-restaurants', 'Restaurants', '#8FC4F5'],
  ['cat-depense-sante', 'Santé', '#4FD1C5'], ['cat-depense-loisirs', 'Loisirs', '#7C8CF8'],
  ['cat-depense-abonnements', 'Abonnements', '#1F4F8F'], ['cat-depense-autre', 'Autre', '#94A3B8'],
]
export const DEFAULT_EXPENSE_IDS = SEED.map(([id]) => id)

// Identifiants FIXES : si plusieurs appareils créent ces catégories, elles fusionnent au lieu de se dupliquer.
const INCOME_SEED: [string, string, string][] = [
  ['cat-revenu-salaire', 'Salaire', '#35B58A'],
  ['cat-revenu-complementaire', 'Revenus complémentaires', '#4FD1C5'],
  ['cat-revenu-remboursement', 'Remboursements', '#6FB1F0'],
  ['cat-revenu-aides', 'Aides et allocations', '#8FC4F5'],
  [INTEREST_CAT, 'Intérêts', '#F59E0B'],
  ['cat-revenu-autre', 'Autre revenu', '#94A3B8'],
]

// Anciennes couleurs (thème vert/terre) → palette bleue du Dark Integral
const OLD_TO_NEW: Record<string, string> = {
  '#4d7c5a': '#3985D6', '#7c6a4d': '#6FB1F0', '#4d6a7c': '#2A6CB8', '#a0623c': '#8FC4F5',
  '#9c4d5a': '#4FD1C5', '#6b5a9c': '#7C8CF8', '#5a8f8f': '#1F4F8F', '#8a8a80': '#94A3B8',
}

export async function seedIfEmpty() {
  const firstRun = (await db.categories.count()) === 0
  for (const c of await db.categories.toArray()) {
    const next = OLD_TO_NEW[c.color.toLowerCase()]
    if (next) await save('categories', { ...c, color: next })
  }
  // Les catégories par défaut sont écrites avec updated_at = 0 (et non via save(), qui met l'heure actuelle) :
  // à la synchro, la version que tu as modifiée ou supprimée sur un autre appareil gagne toujours.
  const addDefault = async (id: string, name: string, color: string, kind: TxKind, trip?: boolean) => {
    // Une catégorie supprimée n'est pas recréée (get() voit aussi les lignes supprimées)
    if (await db.categories.get(id)) return
    await db.categories.put({ id, name, color, kind, ...(trip ? { trip } : {}), updated_at: 0, deleted_at: null })
  }
  if (firstRun) for (const [id, name, color] of SEED) await addDefault(id, name, color, 'depense')
  for (const [id, name, color] of INCOME_SEED) await addDefault(id, name, color, 'revenu')
  for (const [id, name, color] of TRIP_SEED) await addDefault(id, name, color, 'depense', true)
  await dedupeCategories()
}

/**
 * Fusionne les catégories en double (même nom et même type) : les opérations, récurrences et budgets
 * sont rattachés à la catégorie conservée, puis les doublons sont supprimés.
 * La catégorie conservée est celle au plus petit identifiant : tous les appareils font donc le même choix.
 */
export async function dedupeCategories() {
  await db.transaction('rw', [db.categories, db.transactions, db.recurrings, db.budgets, db.outbox], async () => {
    const all = await db.categories.toArray()
    const key = (c: Category) =>
      `${c.kind ?? 'depense'}|${c.trip ? 'voyage' : ''}|${c.name.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase()}`
    const kept = new Map<string, string>()
    for (const c of all.filter((x) => !x.deleted_at).sort((a, b) => (a.id < b.id ? -1 : 1))) {
      if (!kept.has(key(c))) kept.set(key(c), c.id)
    }
    // ancien identifiant -> identifiant conservé. Les doublons déjà supprimés comptent aussi :
    // une opération saisie hors ligne sur un autre appareil peut encore les utiliser.
    const moved = new Map<string, string>()
    for (const c of all) {
      const target = kept.get(key(c))
      if (target && target !== c.id) moved.set(c.id, target)
    }
    if (!moved.size) return

    for (const t of await db.transactions.toArray()) {
      const to = moved.get(t.category_id)
      if (to && !t.deleted_at) await save('transactions', { ...t, category_id: to })
    }
    for (const r of await db.recurrings.toArray()) {
      const to = moved.get(r.category_id)
      if (to && !r.deleted_at) await save('recurrings', { ...r, category_id: to })
    }
    // Budgets : si les deux doublons en avaient un pour le même mois, le plus récent est conservé
    const budgets = (await db.budgets.toArray()).filter((b) => !b.deleted_at).sort((a, b) => b.updated_at - a.updated_at)
    const seen = new Set<string>()
    for (const b of budgets) {
      const cat = b.category_id && (moved.get(b.category_id) ?? b.category_id)
      const k = `${cat}|${b.currency}|${b.from_month}`
      if (seen.has(k)) await remove('budgets', b)
      else if (cat !== b.category_id) await save('budgets', { ...b, category_id: cat })
      seen.add(k)
    }
    for (const c of all) if (moved.has(c.id) && !c.deleted_at) await remove('categories', c)
  })
}
