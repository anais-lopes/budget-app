import { useState } from 'react'
import { save, type PeaAsset, type PeaPlan } from '../../data/db'
import { today } from '../../data/data'
import type { PeaData } from '../../data/peaData'
import { exitEstimate, fmtDate, fmtPct, fmtQty, fmtRate, PEA_CAP, TAX_IR_BP, TAX_PS_BP, type Summary } from '../../core/pea'
import { fmtTime, quoteKey } from '../../data/quotes'
import { Card, cls, Money, Price, Row, Sheet } from '../../components/ui'

export default function Portfolio({ plan, s, p }: {
  plan: PeaPlan
  s: Summary
  p: PeaData
}) {
  const [editAsset, setEditAsset] = useState<PeaAsset | null>(null)
  const q = p.quotes
  const live = (a: PeaAsset) => (a.symbol ? q.quotes[quoteKey(a.symbol)] : undefined)
  const noQuote = s.positions.filter((x) => !live(x.asset))
  const exit = exitEstimate(plan, s, today())
  const capPct = Math.min(100, (s.deposits / PEA_CAP) * 100)
  const empty = s.deposits === 0 && s.positions.length === 0 && s.sales.length === 0

  if (empty)
    return (
      <Card className="py-8 text-center">
        <p className="mb-1 font-medium">Ton PEA est vide</p>
        <p className="text-sm text-muted">Appuie sur + pour enregistrer un versement, puis tes achats.</p>
      </Card>
    )

  return (
    <div className="space-y-4">
      {/* Synthèse */}
      <Card className="bg-gradient-to-br from-brand to-card">
        <p className="text-sm text-muted">Valeur du PEA</p>
        <Money cents={s.totalValue} className="text-4xl font-semibold" />
        <p className="mt-2 text-sm">
          <span className="text-muted">Plus-value globale </span>
          <Money cents={s.globalGain} tone="gain" className="font-semibold" />
          {s.netContributed > 0 && <span className="ml-1 text-muted">({fmtPct(s.globalGain / s.netContributed)})</span>}
        </p>
      </Card>

      {s.cash < 0 && (
        <Card className="text-sm text-neg">
          Liquidités négatives : il manque probablement un versement ou un dividende dans tes opérations.
        </Card>
      )}

      {/* Détail */}
      <Card>
        <Row label="Liquidités"><Money cents={s.cash} /></Row>
        <Row label="Titres"><Money cents={s.securitiesValue} /></Row>
        <Row label="Versé (net des retraits)"><Money cents={s.netContributed} /></Row>
        <div className="my-2 border-t border-white/5" />
        <Row label="Plus-value latente"><Money cents={s.unrealized} tone="gain" /></Row>
        <Row label="Plus-value réalisée (ventes)"><Money cents={s.realized} tone="gain" /></Row>
        <Row label="Dividendes reçus"><Money cents={s.dividends} tone="gain" /></Row>
        <Row label="Frais payés (tout compris)"><Money cents={s.costs} tone="expense" /></Row>
      </Card>

      {/* Titres détenus, au cours en direct */}
      {s.positions.length > 0 && (
        <Card>
          <div className="mb-1 flex items-center justify-between">
            <p className="text-sm text-muted">Mes titres</p>
            <button className="text-xs text-accent disabled:opacity-50" disabled={q.loading} onClick={q.refresh}>
              {q.loading ? 'Actualisation…' : q.generatedAt ? `Cours de ${fmtTime(q.generatedAt)} ↻` : 'Actualiser ↻'}
            </button>
          </div>
          <div className="divide-y divide-white/5">
            {s.positions.map((x) => {
              const lq = live(x.asset)
              const day = lq?.prev ? lq.price / lq.prev - 1 : null
              return (
                <button key={x.asset.id} onClick={() => setEditAsset(p.assetsSaved.find((a) => a.id === x.asset.id) ?? x.asset)}
                  className="flex w-full items-center justify-between gap-3 py-3 text-left">
                  <div className="min-w-0">
                    <div className="truncate">{x.asset.name}</div>
                    <div className="text-xs text-muted">
                      {fmtQty(x.qty)} × <Price e4={x.asset.price_e4} />
                      {lq
                        ? day !== null && <span className={day >= 0 ? 'text-pos' : 'text-neg'}> · {fmtPct(day)} auj.</span>
                        : <span> · {x.priced ? `cours du ${fmtDate(x.asset.price_date)}` : 'pas de cours'}</span>}
                    </div>
                    <div className="text-xs text-muted">PRU <Price e4={Math.round(x.pru * 100)} /></div>
                  </div>
                  <div className="shrink-0 text-right">
                    <Money cents={x.value} className="font-medium" />
                    <div className="text-xs">
                      <Money cents={x.unrealized} tone="gain" />
                      {x.cost > 0 && <span className="text-muted"> ({fmtPct(x.unrealized / x.cost)})</span>}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
          {noQuote.length > 0 && (
            <p className="mt-2 text-xs text-muted">
              Sans cours en direct : {noQuote.map((x) => x.asset.name).join(', ')}. Touche un titre pour renseigner son ticker,
              et ajoute ce ticker au fichier <span className="font-mono">tickers.txt</span> du dépôt GitHub.
            </p>
          )}
          {q.error && <p className="mt-2 text-xs text-muted">Cours en direct indisponibles (hors ligne ?) : derniers cours connus affichés.</p>}
        </Card>
      )}

      {/* Plafond */}
      <Card>
        <div className="mb-2 flex justify-between text-sm">
          <span className="text-muted">Plafond de versements</span>
          <span><Money cents={s.deposits} /> / <Money cents={PEA_CAP} /></span>
        </div>
        <div className="h-1.5 rounded-full bg-card2"><div className="h-1.5 rounded-full bg-accent" style={{ width: `${capPct}%` }} /></div>
      </Card>

      {/* Sortie */}
      <Card>
        <p className="mb-1 text-sm text-muted">Si je sors tout aujourd’hui (estimation)</p>
        <Row label="Impôt et prélèvements"><Money cents={exit.tax} tone="expense" /></Row>
        <Row label="Net perçu"><Money cents={exit.net} className="font-semibold" /></Row>
        <p className="mt-2 text-xs text-muted">
          {exit.after5
            ? `PEA de plus de 5 ans : prélèvements sociaux de ${fmtRate(TAX_PS_BP)} sur la plus-value globale, pas d’impôt sur le revenu.`
            : `PEA de moins de 5 ans (échéance le ${fmtDate(exit.fiveYearsOn)}) : tout retrait clôture le plan, avec ${fmtRate(TAX_IR_BP)} d’impôt + ${fmtRate(TAX_PS_BP)} de prélèvements sociaux sur la plus-value.`}
        </p>
      </Card>

      {/* Ventes */}
      {s.sales.length > 0 && (
        <Card>
          <p className="mb-1 text-sm text-muted">Ventes réalisées</p>
          <div className="divide-y divide-white/5">
            {s.sales.map((x) => (
              <div key={x.op.id} className="flex items-center justify-between py-3">
                <div>
                  <div>{x.asset?.name ?? '?'}</div>
                  <div className="text-xs text-muted">{fmtDate(x.op.date)} · {fmtQty(x.op.qty)} titres</div>
                </div>
                <div className="text-right">
                  <Money cents={x.gain} tone="gain" className="font-medium" />
                  {x.costBasis > 0 && <div className="text-xs text-muted">{fmtPct(x.gain / x.costBasis)}</div>}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">Gain net de frais par rapport au PRU. Dans un PEA, l’impôt n’est dû qu’au retrait.</p>
        </Card>
      )}

      {editAsset && (
        <Sheet title="Titre" compact onClose={() => setEditAsset(null)}>
          <AssetTicker asset={editAsset} onClose={() => setEditAsset(null)} />
        </Sheet>
      )}
    </div>
  )
}

/** Nom et ticker d'un titre (le ticker sert à retrouver son cours en direct). */
function AssetTicker({ asset, onClose }: { asset: PeaAsset; onClose: () => void }) {
  const [name, setName] = useState(asset.name)
  const [symbol, setSymbol] = useState(asset.symbol)
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault()
      if (!name.trim()) return
      await save('pea_assets', { ...asset, name: name.trim(), symbol: symbol.trim().toUpperCase() })
      onClose()
    }}>
      <label className="block"><span className={cls.label}>Nom</span>
        <input className={cls.input} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="block"><span className={cls.label}>Ticker (ex : CW8, PSP5, AI)</span>
        <input className={cls.input} value={symbol} autoCapitalize="characters" onChange={(e) => setSymbol(e.target.value)} /></label>
      <p className="text-xs text-muted">Ticker Euronext Paris, sans « .PA ». Pour une autre place, mets le suffixe Yahoo (ex : SAP.DE).</p>
      <button className={`${cls.primary} w-full`} type="submit">Enregistrer</button>
    </form>
  )
}
