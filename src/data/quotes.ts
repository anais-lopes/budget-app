/**
 * Cours de bourse « en direct » (différés d'environ 15 min, source Yahoo Finance).
 *
 * Le navigateur ne peut pas interroger Yahoo directement (blocage CORS) : c'est l'action GitHub
 * `.github/workflows/quotes.yml` qui récupère les cours toutes les 15 min pendant la séance
 * et les publie dans le fichier `quotes.json` de la branche `quotes` du dépôt.
 * L'appli lit simplement ce fichier.
 *
 * Les cours ne sont PAS enregistrés dans la base : ils remplacent le dernier cours connu à l'affichage.
 */
import { useCallback, useEffect, useState } from 'react'

// IMPORTANT : mêmes propriétaire et nom de dépôt que sur GitHub.
export const QUOTES_URL = 'https://raw.githubusercontent.com/anais-lopes/budget-app/quotes/quotes.json'
const REFRESH_MS = 5 * 60 * 1000 // relecture toutes les 5 min quand l'appli est ouverte
const CACHE_KEY = 'quotes-cache'

export interface Quote {
  price: number // en euros
  prev: number | null // clôture de la veille
  time: number // horodatage du cours (ms)
}
export interface QuotesState {
  quotes: Record<string, Quote>
  fetchedAt: number | null // dernière lecture réussie
  generatedAt: number | null // dernière mise à jour du fichier par l'action GitHub
  loading: boolean
  error: boolean
  refresh: () => void
}

/** Clé d'un titre : ticker en majuscules, sans le suffixe de place (« cw8.pa » → « CW8 »). */
export const quoteKey = (symbol: string) => symbol.trim().toUpperCase().replace(/\.PA$/, '')

function readCache(): Pick<QuotesState, 'quotes' | 'fetchedAt' | 'generatedAt'> {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null')
    if (c && typeof c.quotes === 'object') return c
  } catch { /* cache illisible ou stockage indisponible */ }
  return { quotes: {}, fetchedAt: null, generatedAt: null }
}

export function useQuotes(): QuotesState {
  const [s, setS] = useState(() => ({ ...readCache(), loading: false, error: false }))

  const refresh = useCallback(async () => {
    setS((x) => ({ ...x, loading: true }))
    try {
      // paramètre anti-cache : sinon le téléphone peut resservir une ancienne version
      const r = await fetch(`${QUOTES_URL}?t=${Date.now()}`, { cache: 'no-store' })
      if (!r.ok) throw new Error(String(r.status))
      const j = await r.json()
      const quotes: Record<string, Quote> = {}
      for (const [k, v] of Object.entries(j.quotes ?? {}) as [string, Quote][]) {
        if (v && v.price > 0) quotes[quoteKey(k)] = v
      }
      const next = { quotes, fetchedAt: Date.now(), generatedAt: j.generatedAt ?? null }
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(next)) } catch { /* stockage indisponible */ }
      setS({ ...next, loading: false, error: false })
    } catch {
      setS((x) => ({ ...x, loading: false, error: true })) // hors ligne : on garde les derniers cours connus
    }
  }, [])

  useEffect(() => {
    void refresh()
    const id = setInterval(() => document.visibilityState === 'visible' && void refresh(), REFRESH_MS)
    const onVisible = () => document.visibilityState === 'visible' && void refresh()
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVisible) }
  }, [refresh])

  return { ...s, refresh: () => void refresh() }
}

export const fmtTime = (ms: number) => {
  const d = new Date(ms)
  const sameDay = d.toDateString() === new Date().toDateString()
  return sameDay
    ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
}
