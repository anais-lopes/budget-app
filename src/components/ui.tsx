import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { INTEREST_CAT, save, type Status, type Transaction, type Transfer } from '../data/db'
import { fmtDay, fmtFx, type Data } from '../data/data'
import { fmtPrice } from '../core/pea'
import { evalAmount } from '../core/calc'
import SwipeRow from './SwipeRow'

export type Tab = 'accueil' | 'transactions' | 'budgets' | 'investir' | 'plus'

/* ---------- mode confidentiel ---------- */

/**
 * Mode confidentiel :
 *  - 'off'   : tout est visible
 *  - 'total' : seul le total des avoirs (accueil) est flouté
 *  - 'all'   : tous les montants sont floutés
 */
export type HideMode = 'off' | 'total' | 'all'
export const HIDE_MODES: [HideMode, string][] = [['off', 'Tout afficher'], ['total', 'Masquer le total'], ['all', 'Tout masquer']]
export const Hidden = createContext<HideMode>('off')

/** Flou appliqué aux montants masqués (le texte reste en place : la mise en page ne bouge pas). */
const BLUR = 'select-none blur-[0.4em] transition-[filter] duration-200' // en em : plus fort sur les gros montants

/** Faut-il masquer ce montant ? `total` = montant du total des avoirs. */
export function useIsHidden(total = false) {
  const mode = useContext(Hidden)
  return mode === 'all' || (mode === 'total' && total)
}

/** Texte quelconque flouté en mode confidentiel. */
export function Blur({ children, className = '' }: { children: ReactNode; className?: string }) {
  const hidden = useIsHidden()
  return <span className={`${hidden ? BLUR : ''} ${className}`} aria-hidden={hidden || undefined}>{children}</span>
}

/**
 * tone :
 *  - 'expense' : dépense (valeur positive en base) → affichée avec un "−" et en rouge
 *  - 'gain'    : valeur signée → "+" vert / "−" rouge
 *  - 'signed'  : valeur signée → "+" / "−" sans couleur
 */
export function Money({ cents, currency = 'EUR', className = '', tone, total = false }: {
  cents: number
  currency?: string
  className?: string
  tone?: 'expense' | 'gain' | 'signed'
  total?: boolean // montant du total des avoirs (masqué aussi en mode « Masquer le total »)
}) {
  const hidden = useIsHidden(total)
  const value = tone === 'expense' ? 0 - cents : cents
  const color =
    tone === 'expense' ? 'text-neg'
    : tone === 'gain' ? (cents > 0 ? 'text-pos' : cents < 0 ? 'text-neg' : '')
    : ''
  const text = new Intl.NumberFormat('fr-FR', {
    style: 'currency', currency,
    signDisplay: tone === 'gain' || tone === 'signed' ? 'exceptZero' : 'auto',
  }).format(value / 100)
  return hidden
    ? <span className={`${color} ${className} ${BLUR}`} aria-label="Montant masqué" role="img">{text}</span>
    : <span className={`${color} ${className}`}>{text}</span>
}

/** Cours unitaire (4 décimales), masqué en mode confidentiel. */
export function Price({ e4, className = '' }: { e4: number; className?: string }) {
  return <Blur className={className}>{fmtPrice(e4)}</Blur>
}


/* ---------- « Annuler » après une suppression par swipe ---------- */

type Offer = (label: string, undo: () => Promise<void>) => void
const UndoCtx = createContext<Offer>(() => {})
export const useUndo = () => useContext(UndoCtx)

/** À placer une fois dans App : affiche un bandeau « Annuler » pendant 6 secondes. */
export function UndoProvider({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<{ label: string; undo: () => Promise<void> } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const offer: Offer = (label, undo) => {
    setItem({ label, undo })
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setItem(null), 6000)
  }
  return (
    <UndoCtx.Provider value={offer}>
      {children}
      {item && (
        <div className="fixed inset-x-4 bottom-[calc(84px+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-lg items-center justify-between rounded-xl bg-card2 px-4 py-3 shadow-lg">
          <span>{item.label}</span>
          <button className="font-semibold text-accent" onClick={async () => { await item.undo(); setItem(null) }}>Annuler</button>
        </div>
      )}
    </UndoCtx.Provider>
  )
}

/* ---------- styles partagés ---------- */

export const cls = {
  input:
    'w-full rounded-xl bg-card2 px-3 py-3 text-ink placeholder:text-muted/60 outline-none focus:ring-2 focus:ring-accent',
  primary: 'rounded-xl bg-accent px-4 py-3 font-medium text-bg active:opacity-80',
  ghost: 'rounded-xl bg-card2 px-4 py-3 font-medium text-ink active:opacity-80',
  danger: 'rounded-xl bg-neg/15 px-4 py-3 font-medium text-neg active:opacity-80',
  label: 'mb-1 block text-sm text-muted',
  chip: (on: boolean) =>
    `rounded-full px-3 py-2 text-sm ${on ? 'bg-accent text-bg' : 'bg-card2 text-muted'}`,
}

/** Niveau d'un budget : ok (bleu), warn (limite proche), over (dépassé). */
export const LEVEL: Record<'ok' | 'warn' | 'over', { bar: string; text: string }> = {
  ok: { bar: 'bg-accent', text: '' },
  warn: { bar: 'bg-amber-400', text: 'text-amber-300' },
  over: { bar: 'bg-neg', text: 'text-neg' },
}

export const STATUS: Record<Status, string> = {
  normal: 'Normal',
  a_verifier: 'À vérifier',
  a_rembourser: 'À rembourser',
  remboursement_attendu: 'Remboursement attendu',
}
export const BADGE: Record<Status, string> = {
  normal: '',
  a_verifier: 'bg-amber-400/15 text-amber-300',
  a_rembourser: 'bg-neg/15 text-neg',
  remboursement_attendu: 'bg-accent/15 text-accent',
}

/* ---------- composants ---------- */

export function Card({ children, className = '', style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return <section className={`rounded-2xl bg-card p-4 ${className}`} style={style}>{children}</section>
}

/** Ligne "libellé ........ valeur". */
export function Row({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 py-1.5 ${className}`}>
      <span className="text-sm text-muted">{label}</span>
      <span className="text-right">{children}</span>
    </div>
  )
}

/** Zone réellement visible (tient compte du clavier de l'iPhone) : la fenêtre s'y cale et ne « saute » plus. */
function useVisibleViewport() {
  const read = () => ({ top: window.visualViewport?.offsetTop ?? 0, height: window.visualViewport?.height ?? window.innerHeight })
  const [vp, setVp] = useState(read)
  useEffect(() => {
    const v = window.visualViewport
    if (!v) return
    const f = () => setVp(read())
    v.addEventListener('resize', f)
    v.addEventListener('scroll', f)
    return () => { v.removeEventListener('resize', f); v.removeEventListener('scroll', f) }
  }, [])
  return vp
}

/**
 * Fenêtre plein écran (compact : petite boîte en bas, pour les confirmations).
 * Plein écran : taille de la zone visible, page de derrière verrouillée, contenu qui ne défile que verticalement.
 */
export function Sheet({ title, onClose, children, compact }: { title: string; onClose: () => void; children: ReactNode; compact?: boolean }) {
  const vp = useVisibleViewport()
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  // Verrouille la page derrière la fenêtre
  useEffect(() => {
    const html = document.documentElement
    const prev = [html.style.overflow, html.style.overscrollBehavior, document.body.style.overflow]
    html.style.overflow = 'hidden'
    html.style.overscrollBehavior = 'none'
    document.body.style.overflow = 'hidden'
    return () => { [html.style.overflow, html.style.overscrollBehavior, document.body.style.overflow] = prev }
  }, [])

  if (compact)
    return (
      <div
        className="fixed inset-x-0 z-50 flex items-end justify-center overflow-hidden bg-black/60 sm:items-center"
        style={{ top: vp.top, height: vp.height }}
        onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      >
        <div role="dialog" aria-modal="true"
          className="max-h-full w-full max-w-lg overflow-y-auto overflow-x-hidden rounded-t-3xl bg-card p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-3xl">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold">{title}</h2>
            <button className="p-2 text-muted" onClick={onClose} aria-label="Fermer">✕</button>
          </div>
          {children}
        </div>
      </div>
    )

  return (
    <div
      className="fixed inset-x-0 z-50 overflow-hidden bg-black/60 [touch-action:pan-y]"
      style={{ top: vp.top, height: vp.height }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div role="dialog" aria-modal="true" className="mx-auto flex h-full w-full max-w-lg flex-col overflow-hidden bg-card">
        <div className="flex shrink-0 items-center justify-between px-5 pb-2 pt-[calc(0.75rem+env(safe-area-inset-top))]">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button className="p-2 text-muted" onClick={onClose} aria-label="Fermer">✕</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-2">
          {children}
        </div>
      </div>
    </div>
  )
}

export function Confirm({ title, message, onYes, onNo }: { title: string; message: string; onYes: () => void; onNo: () => void }) {
  return (
    <Sheet title={title} onClose={onNo} compact>
      <p className="mb-4 text-muted">{message}</p>
      <div className="flex gap-2">
        <button className={`${cls.danger} flex-1`} onClick={onYes}>Supprimer</button>
        <button className={`${cls.ghost} flex-1`} onClick={onNo}>Annuler</button>
      </div>
    </Sheet>
  )
}

const PATHS = {
  home: 'M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  pie: 'M12 3v9h9a9 9 0 1 1-9-9z',
  trend: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  plus: 'M12 5v14M5 12h14',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeoff: 'M3 3l18 18M10.6 6.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7c1.7 0 3.2-.4 4.5-1M9.9 9.9a3 3 0 0 0 4.2 4.2',
  left: 'M15 18l-6-6 6-6',
  right: 'M9 6l6 6-6 6',
  search: 'M21 21l-4.3-4.3M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14z',
  pencil: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  sliders: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
}
export function Icon({ name, className = 'h-6 w-6' }: { name: keyof typeof PATHS; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={name === 'more' ? 3 : 1.8}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}


/* ---------- appui long : pointage d'une opération ---------- */

/** Petite vibration. Android : API Vibration. iPhone (iOS 18+) : retour haptique via un interrupteur natif ; sinon, rien. */
export function haptic() {
  try {
    if ('vibrate' in navigator) { navigator.vibrate(30); return }
    const label = document.createElement('label')
    label.setAttribute('aria-hidden', 'true')
    label.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none'
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.setAttribute('switch', '')
    label.appendChild(box)
    document.body.appendChild(label)
    label.click()
    setTimeout(() => label.remove(), 100)
  } catch { /* pas de vibration disponible : tant pis */ }
}

const LONG_PRESS_MS = 500

/** Appui long (500 ms) sans bouger : appelle onLong. Le clic qui suit est annulé. */
function useLongPress(onLong: () => void) {
  const timer = useRef<number | undefined>(undefined)
  const origin = useRef<{ x: number; y: number } | null>(null)
  const fired = useRef(false)
  const clear = () => { window.clearTimeout(timer.current); origin.current = null }
  return {
    onPointerDown: (e: React.PointerEvent) => {
      fired.current = false
      origin.current = { x: e.clientX, y: e.clientY }
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => { fired.current = true; origin.current = null; onLong() }, LONG_PRESS_MS)
    },
    onPointerMove: (e: React.PointerEvent) => {
      const o = origin.current
      if (o && Math.hypot(e.clientX - o.x, e.clientY - o.y) > 10) clear() // défilement ou swipe : ce n'est pas un appui long
    },
    onPointerUp: clear,
    onPointerCancel: clear,
    onPointerLeave: clear,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(), // pas de menu du navigateur
    /** À appeler au début du onClick : true = le clic vient d'un appui long, on l'ignore. */
    consumeClick: () => { const f = fired.current; fired.current = false; return f },
  }
}

/**
 * Pointage (appui long) : toute la ligne change de fond.
 * Non pointée = plus claire (elle attire l'œil : reste à vérifier) ; pointée = fond normal de la carte.
 * Pour l'effet inverse, il suffit d'échanger les deux valeurs.
 */
const ROW_BG = { pending: 'bg-card2', pointed: 'bg-card' }

/** Enveloppe commune d'une ligne d'opération : fond selon le pointage, pleine largeur de la carte, swipe optionnel. */
function RowShell({ pointed, onSwipe, children }: { pointed: boolean; onSwipe?: () => void; children: ReactNode }) {
  const bg = `${pointed ? ROW_BG.pointed : ROW_BG.pending} transition-colors duration-300`
  return onSwipe
    ? <SwipeRow bg={bg} className="-mx-4" onSwipe={onSwipe}>{children}</SwipeRow>
    : <div className={`-mx-4 ${bg}`}>{children}</div>
}

/** Appui long : inverse le pointage avec une petite vibration. */
function usePointing(table: 'transactions' | 'transfers', row: Transaction | Transfer) {
  return useLongPress(() => {
    haptic()
    void save(table, { ...row, pointed: !row.pointed })
  })
}

const ROW_BTN = 'flex w-full select-none items-center gap-3 px-4 py-3 text-left [-webkit-touch-callout:none]'

export function TxRow({ t, d, showDate, hideTrip, onClick, onSwipe }: { t: Transaction; d: Data; showDate?: boolean; hideTrip?: boolean; onClick: () => void; onSwipe?: () => void }) {
  const a = d.accById.get(t.account_id)
  const catName = d.catById.get(t.category_id)?.name ?? '?'
  const interest = t.category_id === INTEREST_CAT
  const trip = t.trip_id && !hideTrip ? d.tripById.get(t.trip_id) : undefined
  const { consumeClick, ...lpProps } = usePointing('transactions', t)
  return (
    <RowShell pointed={!!t.pointed} onSwipe={onSwipe}>
      <button {...lpProps} onClick={() => { if (!consumeClick()) onClick() }} className={ROW_BTN} aria-pressed={!!t.pointed}>
        <span className="h-9 w-1 shrink-0 rounded-full" style={{ background: interest ? 'var(--color-interest)' : d.colorOf(t.category_id) }} />
        <div className="min-w-0 flex-1">
          <div className="truncate">{t.note || catName}{t.pointed && <span className="sr-only"> (pointée)</span>}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
            <span>
              {a?.color && <span className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle" style={{ background: a.color }} />}
              {showDate ? `${fmtDay(t.date)} · ` : ''}{a?.name}{t.recurring_id ? ' · ↻' : ''}
              {trip && <> · ✈ {trip.name}</>}
            </span>
            {t.status !== 'normal' && <span className={`rounded px-1.5 py-0.5 ${BADGE[t.status]}`}>{STATUS[t.status]}</span>}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <Money cents={t.amount} currency={a?.currency ?? 'EUR'} tone={interest ? 'signed' : t.kind === 'revenu' ? 'gain' : 'expense'} className={`font-medium ${interest ? 'text-interest' : ''}`} />
          {!!t.fx_amount && t.fx_currency && <div className="text-xs text-muted"><Blur>{fmtFx(t.fx_amount, t.fx_currency)}</Blur></div>}
        </div>
      </button>
    </RowShell>
  )
}

/** Sélecteur Dépense / Revenu (/ Virement quand on crée une nouvelle opération). */
export function KindToggle({ value, onChange, transfer }: {
  value: 'depense' | 'revenu' | 'virement'
  onChange: (k: 'depense' | 'revenu' | 'virement') => void
  transfer: boolean
}) {
  const items: ['depense' | 'revenu' | 'virement', string][] = [['depense', 'Dépense'], ['revenu', 'Revenu'], ...(transfer ? [['virement', 'Virement'] as ['virement', string]] : [])]
  return (
    <div className="flex rounded-xl bg-card2 p-1">
      {items.map(([k, label]) => (
        <button key={k} type="button" onClick={() => onChange(k)}
          className={`flex-1 rounded-lg py-2 text-sm font-medium ${value === k ? (k === 'virement' ? 'bg-transfer text-bg' : 'bg-accent text-bg') : 'text-muted'}`}>{label}</button>
      ))}
    </div>
  )
}

export function TransferRow({ t, d, onClick, onSwipe }: { t: Transfer; d: Data; onClick: () => void; onSwipe?: () => void }) {
  const from = d.accById.get(t.from_id)
  const to = d.accById.get(t.to_id)
  const cross = !!from && !!to && from.currency !== to.currency
  const { consumeClick, ...lpProps } = usePointing('transfers', t)
  return (
    <RowShell pointed={!!t.pointed} onSwipe={onSwipe}>
      <button {...lpProps} onClick={() => { if (!consumeClick()) onClick() }} className={ROW_BTN} aria-pressed={!!t.pointed}>
        <span className="h-9 w-1 shrink-0 rounded-full bg-transfer" />
        <div className="min-w-0 flex-1">
          <div className="truncate">⇄ {from?.name ?? '?'} → {to?.name ?? '?'}{t.pointed && <span className="sr-only"> (pointé)</span>}</div>
          <div className="mt-0.5 text-xs text-muted">Virement{t.note ? ` · ${t.note}` : ''}{t.recurring_id ? ' · ↻' : ''}</div>
        </div>
        <div className="text-right">
          <Money cents={t.amount} currency={from?.currency ?? 'EUR'} className="font-medium text-transfer" />
          {cross && <div className="text-xs text-transfer/80">→ <Money cents={t.to_amount} currency={to!.currency} /></div>}
        </div>
      </button>
    </RowShell>
  )
}

/* ---------- champ montant avec calcul (9+15) ---------- */

const OPS: [string, string][] = [['+', '+'], ['-', '−'], ['*', '×'], ['/', '÷']]

/**
 * Champ numérique qui accepte des calculs (« 9+15 », « 12,5*2 ») et affiche le résultat en direct.
 * Le clavier numérique de l'iPhone n'a pas de touche « + » : des boutons + − × ÷ apparaissent pendant la saisie.
 */
export function AmountInput({ value, onChange, currency, className = cls.input, placeholder, autoFocus, center, reserve }: {
  value: string
  onChange: (v: string) => void
  currency?: string
  className?: string
  placeholder?: string
  autoFocus?: boolean
  center?: boolean
  reserve?: boolean // garde la place des boutons et du résultat : rien ne bouge quand ils apparaissent
}) {
  const [focus, setFocus] = useState(false)
  const ref = useRef<HTMLInputElement>(null)
  const v = evalAmount(value)
  const isCalc = /[+\-*/x×÷()]/i.test(value.trim().replace(/^-/, ''))
  const shown = v === null ? '' : currency
    ? new Intl.NumberFormat('fr-FR', { style: 'currency', currency }).format(Math.round(v * 100) / 100)
    : new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 4 }).format(v)
  return (
    <>
      <input ref={ref} className={className} inputMode="decimal" placeholder={placeholder} value={value} autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setFocus(true)}
        onBlur={() => window.setTimeout(() => setFocus(false), 250)} />
      {(focus || reserve) && (
        <div className={`mt-2 flex gap-2 ${center ? 'justify-center' : ''} ${reserve ? 'h-9' : ''} ${focus ? '' : 'invisible'}`}>
          {OPS.map(([op, label]) => (
            <button key={op} type="button" tabIndex={-1} aria-label={`Opérateur ${label}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { onChange(value + op); ref.current?.focus() }}
              className="h-9 w-11 rounded-lg bg-card2 text-lg text-muted active:opacity-80">{label}</button>
          ))}
        </div>
      )}
      {reserve
        ? <div className="mt-1 h-5 text-sm font-medium text-accent">{isCalc && shown ? `= ${shown}` : ''}</div>
        : isCalc && shown && <div className="mt-1 text-sm font-medium text-accent">= {shown}</div>}
    </>
  )
}
