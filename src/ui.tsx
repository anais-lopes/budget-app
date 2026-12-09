import { createContext, useContext, useRef, useState } from 'react'

export const Hidden = createContext(false)

export function Money({ cents, currency }: { cents: number; currency: string }) {
  const hidden = useContext(Hidden)
  if (hidden) return <span>••••</span>
  return <span>{new Intl.NumberFormat('fr-FR', { style: 'currency', currency }).format(cents / 100)}</span>
}

export const input = 'w-full rounded-md border border-stone-300 bg-white px-3 py-2 dark:border-stone-600 dark:bg-[#1c2d26]'
export const btn = 'rounded-md px-3 py-2 font-medium'
export const primary = `${btn} bg-emerald-700 text-white hover:bg-emerald-800`
export const ghost = `${btn} border border-stone-300 dark:border-stone-600`

export const today = () => new Date().toISOString().slice(0, 10)
export const num = (s: string) => parseFloat(s.replace(',', '.'))
export const toCents = (s: string) => Math.round(num(s) * 100)
export const fromCents = (c: number) => (c / 100).toString()

/** Bandeau « Annuler » affiché quelques secondes après une suppression. */
export function useUndo() {
  const [item, setItem] = useState<{ label: string; undo: () => Promise<void> } | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const offer = (label: string, undo: () => Promise<void>) => {
    setItem({ label, undo })
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setItem(null), 6000)
  }

  const bar = item && (
    <div className="fixed inset-x-4 bottom-4 z-10 mx-auto flex max-w-2xl items-center justify-between rounded-md bg-stone-900 px-4 py-3 text-white shadow-lg dark:bg-stone-100 dark:text-stone-900">
      <span>{item.label}</span>
      <button
        className="font-semibold underline"
        onClick={async () => {
          await item.undo()
          setItem(null)
        }}
      >
        Annuler
      </button>
    </div>
  )

  return { offer, bar }
}
