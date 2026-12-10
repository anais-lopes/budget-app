/** Évalue "9+15", "12,5*2", "(10+5)/3"… Renvoie null si l'expression est invalide. Pas d'eval. */
export function evalAmount(input: string): number | null {
  const s = input
    .replace(/\s/g, '')
    .replace(/,/g, '.')
    .replace(/[x×]/gi, '*')
    .replace(/÷/g, '/')
  if (!s) return null
  let i = 0

  const expr = (): number => {
    let v = term()
    while (s[i] === '+' || s[i] === '-') {
      const op = s[i++]
      const r = term()
      v = op === '+' ? v + r : v - r
    }
    return v
  }
  const term = (): number => {
    let v = factor()
    while (s[i] === '*' || s[i] === '/') {
      const op = s[i++]
      const r = factor()
      v = op === '*' ? v * r : v / r
    }
    return v
  }
  const factor = (): number => {
    if (s[i] === '-') { i++; return -factor() }
    if (s[i] === '+') { i++; return factor() }
    if (s[i] === '(') {
      i++
      const v = expr()
      if (s[i] !== ')') throw new Error('parenthèse')
      i++
      return v
    }
    const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i))
    if (!m) throw new Error('nombre attendu')
    i += m[0].length
    return parseFloat(m[0])
  }

  try {
    const v = expr()
    return i === s.length && Number.isFinite(v) ? v : null
  } catch {
    return null
  }
}

/** Texte saisi (calcul possible) → centimes entiers. NaN si invalide. */
export function toCents(input: string): number {
  const v = evalAmount(input)
  return v === null ? NaN : Math.round(v * 100)
}
