// Récupère les cours (Yahoo Finance, différés ~15 min) des tickers listés dans tickers.txt
// et écrit quotes.json. Lancé par .github/workflows/quotes.yml — pas besoin de clé d'API.
import { readFileSync, writeFileSync } from 'node:fs'

const [, , tickersFile = 'tickers.txt', out = 'quotes.json'] = process.argv

const keys = [...new Set(
  readFileSync(tickersFile, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.replace(/#.*/, '').trim().toUpperCase().replace(/\.PA$/, ''))
    .filter(Boolean),
)]

const quotes = {}
for (const key of keys) {
  const symbol = key.includes('.') ? key : `${key}.PA` // sans suffixe = Euronext Paris
  try {
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1d`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
    })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const m = (await r.json()).chart?.result?.[0]?.meta
    if (!m?.regularMarketPrice) throw new Error('pas de cours')
    if (m.currency && m.currency !== 'EUR') throw new Error(`devise ${m.currency} ignorée`)
    quotes[key] = {
      price: m.regularMarketPrice,
      prev: m.chartPreviousClose ?? m.previousClose ?? null,
      time: (m.regularMarketTime ?? Date.now() / 1000) * 1000,
    }
    console.log(`${key}: ${m.regularMarketPrice} €`)
  } catch (e) {
    console.log(`${key} (${symbol}) : ${e.message}`)
  }
}

writeFileSync(out, JSON.stringify({ generatedAt: Date.now(), quotes }, null, 1))
