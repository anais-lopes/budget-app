import { useMemo } from 'react'
import { searchSecurities, type Security } from '../core/securities'

/** Suggestions affichées sous un champ « Nom » pendant la saisie. */
export default function SecuritySuggest({ query, onPick }: { query: string; onPick: (s: Security) => void }) {
  const results = useMemo(() => searchSecurities(query), [query])
  // déjà choisi : la liste disparaît
  if (results.length === 0 || (results.length === 1 && results[0].name === query.trim())) return null
  return (
    <ul className="space-y-2" aria-label="Suggestions">
      {results.map((s) => (
        <li key={s.ticker}>
          <button type="button" onClick={() => onPick(s)}
            className="flex min-h-[3.25rem] w-full items-center justify-between gap-3 rounded-xl bg-card px-3 py-2 text-left">
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{s.name}</span>
              <span className="block text-xs text-muted">{s.kind}</span>
            </span>
            <span className="shrink-0 rounded-lg bg-accent px-2 py-1 text-xs font-extrabold text-bg">{s.ticker}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
