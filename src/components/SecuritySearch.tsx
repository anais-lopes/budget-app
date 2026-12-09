// src/components/SecuritySearch.tsx
import { useMemo, useState } from 'react';
import { SECURITIES, type Security } from '../data/securities';
import { searchSecurities } from '../lib/searchSecurities';

type Props = {
  /** Appelé quand l'utilisatrice touche une ligne de la liste. */
  onSelect: (security: Security) => void;
  /** Valeur déjà choisie (affichée à la place de la liste). */
  selected?: Security | null;
  onClear?: () => void;
};

export function SecuritySearch({ onSelect, selected, onClear }: Props) {
  const [query, setQuery] = useState('');
  const results = useMemo(() => searchSecurities(SECURITIES, query), [query]);
  const hasQuery = query.trim().length > 0;

  if (selected) {
    return (
      <div className="sec-search">
        <div className="sec-picked">
          <div className="sec-item-kind" style={{ color: 'inherit' }}>
            {selected.kind} · {selected.ticker}
          </div>
          <div style={{ fontSize: 18, fontWeight: 800 }}>{selected.name}</div>
        </div>
        {onClear && (
          <button className="nav-btn" style={{ width: 'auto' }} onClick={onClear}>
            Changer de valeur
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="sec-search">
      <div>
        <label className="sec-label" htmlFor="sec-q">Nom, ticker ou type (ETF, action)</label>
        <div className="sec-field" style={{ marginTop: 8 }}>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="#a78bfa"
               strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="9" cy="9" r="6" /><path d="M14 14l4 4" />
          </svg>
          <input
            id="sec-q"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ex. world, nasdaq, total…"
            autoComplete="off"
            autoCapitalize="off"
          />
        </div>
      </div>

      {results.length > 0 && (
        <div className="sec-list">
          <div className="sec-count" aria-live="polite">
            {results.length} {results.length > 1 ? 'correspondances' : 'correspondance'}
          </div>
          {results.map((s) => (
            <button key={s.ticker} className="sec-item" onClick={() => onSelect(s)}>
              <span>
                <span className="sec-item-name" style={{ display: 'block' }}>{s.name}</span>
                <span className="sec-item-kind">{s.kind}</span>
              </span>
              <span className="sec-ticker">{s.ticker}</span>
            </button>
          ))}
        </div>
      )}

      {hasQuery && results.length === 0 && (
        <div className="sec-empty">
          Aucun résultat. Essaie un autre mot, ou ajoute cette valeur à la main.
        </div>
      )}
    </div>
  );
}

/* Exemple d'utilisation dans l'écran « Ajouter au PEA » :

const [picked, setPicked] = useState<Security | null>(null);
<SecuritySearch selected={picked} onSelect={setPicked} onClear={() => setPicked(null)} />
{picked && <>…champs Quantité et Prix d'achat…</>}
*/
