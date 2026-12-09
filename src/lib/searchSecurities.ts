// src/lib/searchSecurities.ts
import type { Security } from '../data/securities';

// minuscules + sans accents : « Hermès » == « hermes »
const norm = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/**
 * Tous les mots tapés doivent apparaître (nom, ticker ou type), dans n'importe quel ordre.
 * Les tickers qui commencent par le premier mot passent en premier.
 */
export function searchSecurities(all: Security[], query: string, limit = 6): Security[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const found = all.filter((s) => {
    const hay = norm(`${s.name} ${s.ticker} ${s.kind}`);
    return words.every((w) => hay.includes(w));
  });

  const rank = (s: Security) => (norm(s.ticker).startsWith(words[0]) ? 0 : 1);
  return found.sort((a, b) => rank(a) - rank(b)).slice(0, limit);
}
