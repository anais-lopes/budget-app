import { useMemo, useState } from 'react'
import type { PeaPlan } from '../../db'
import type { PeaData } from '../../peaData'
import { today, toCents } from '../../data'
import { fmtPct, fmtQty, fromE4, maxQty, num, simulate, toE4, taxRateBp, fmtRate } from '../../pea'
import type { Summary } from '../../pea'
import { Card, cls, Money, Price, Row } from '../../ui'

export default function Simulator({ p, plan, s }: { p: PeaData; plan: PeaPlan; s: Summary }) {
  const [side, setSide] = useState<'achat' | 'vente'>('achat')
  const [assetId, setAssetId] = useState(p.assets[0]?.id ?? 'free')
  const [freeTtf, setFreeTtf] = useState(false)
  const [mode, setMode] = useState<'qty' | 'budget'>('qty')
  const [qty, setQty] = useState('')
  const [budget, setBudget] = useState('')
  const [price, setPrice] = useState(p.assets[0]?.price_e4 ? fromE4(p.assets[0].price_e4) : '')
  const [target, setTarget] = useState('')

  const asset = p.assets.find((a) => a.id === assetId) ?? null
  const held = s.positions.find((x) => x.asset.id === assetId) ?? null
  const ttfAsset = { ttf: asset ? asset.ttf : freeTtf }
  const priceE4 = toE4(price)

  const q = mode === 'budget' && side === 'achat' ? maxQty(plan, ttfAsset, priceE4, toCents(budget || '0') || 0) : num(qty)

  const sim = useMemo(
    () => (q > 0 && priceE4 > 0
      ? simulate({ plan, asset: ttfAsset, side, qty: q, priceE4, targetE4: toE4(target) || undefined, held, cash: s.cash, on: today() })
      : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plan, side, q, priceE4, target, held, s.cash, ttfAsset.ttf],
  )

  const pickAsset = (id: string) => {
    setAssetId(id)
    const a = p.assets.find((x) => x.id === id)
    if (a?.price_e4) setPrice(fromE4(a.price_e4))
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-4">
        <div className="flex gap-2">
          <button className={cls.chip(side === 'achat')} onClick={() => setSide('achat')}>Acheter</button>
          <button className={cls.chip(side === 'vente')} onClick={() => setSide('vente')}>Vendre</button>
        </div>

        <label className="block"><span className={cls.label}>Titre</span>
          <select className={cls.input} value={assetId} onChange={(e) => pickAsset(e.target.value)}>
            {p.assets.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            <option value="free">Autre titre (hors portefeuille)</option>
          </select>
        </label>
        {assetId === 'free' && (
          <label className="flex items-center gap-3">
            <input type="checkbox" className="h-5 w-5 accent-[#3985D6]" checked={freeTtf} onChange={(e) => setFreeTtf(e.target.checked)} />
            <span className="text-sm">Soumis à la TTF (action française &gt; 1 Md€)</span>
          </label>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label><span className={cls.label}>Cours (€)</span>
            <input className={cls.input} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
          {mode === 'qty' || side === 'vente' ? (
            <label><span className={cls.label}>Quantité</span>
              <input className={cls.input} inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} /></label>
          ) : (
            <label><span className={cls.label}>Budget (€)</span>
              <input className={cls.input} inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} /></label>
          )}
        </div>

        {side === 'achat' && (
          <div className="flex gap-2">
            <button className={cls.chip(mode === 'qty')} onClick={() => setMode('qty')}>Je choisis la quantité</button>
            <button className={cls.chip(mode === 'budget')} onClick={() => setMode('budget')}>Je choisis un budget</button>
          </div>
        )}

        {side === 'achat' && (
          <label className="block"><span className={cls.label}>Cours de revente visé (€, optionnel)</span>
            <input className={cls.input} inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} /></label>
        )}
      </Card>

      {!sim && <Card className="text-center text-sm text-muted">Renseigne un cours et une quantité pour lancer la simulation.</Card>}

      {sim && (
        <Card>
          <p className="mb-1 text-sm text-muted">
            {side === 'achat' ? 'Achat' : 'Vente'} de {fmtQty(q)} titre{q > 1 ? 's' : ''} à <Price e4={priceE4} />
          </p>
          <Row label="Montant brut"><Money cents={sim.gross} /></Row>
          <Row label="Frais de courtage"><Money cents={sim.fees} tone="expense" /></Row>
          {sim.tax > 0 && <Row label="TTF"><Money cents={sim.tax} tone="expense" /></Row>}
          <Row label={side === 'achat' ? 'Total débité' : 'Net crédité'} className="border-t border-white/5">
            <Money cents={sim.total} className="font-semibold" />
          </Row>
          <Row label="Frais + taxes / montant"><span className="text-sm">{fmtPct(sim.costPct).replace('+', '')}</span></Row>

          {side === 'achat' && (
            <>
              <div className="my-2 border-t border-white/5" />
              <Row label="Liquidités après achat">
                <Money cents={sim.cashAfter ?? 0} className={sim.enough ? '' : 'text-neg'} />
              </Row>
              {!sim.enough && <p className="text-xs text-neg">Liquidités insuffisantes : il manquerait <Money cents={-(sim.cashAfter ?? 0)} />.</p>}
              <Row label="Nouvelle position"><span>{fmtQty(sim.newQty ?? 0)} titres</span></Row>
              <Row label="Nouveau PRU"><Price e4={(sim.newPru ?? 0) * 100} /></Row>
              <Row label="Cours de revente pour être à l’équilibre"><Price e4={sim.breakEvenE4 ?? 0} /></Row>
              {sim.target && (
                <>
                  <div className="my-2 border-t border-white/5" />
                  <p className="text-sm text-muted">Si je revends toute la ligne à <Price e4={toE4(target)} /></p>
                  <Row label="Net perçu"><Money cents={sim.target.net} /></Row>
                  <Row label="Plus-value (frais de vente déduits)">
                    <Money cents={sim.target.gain} tone="gain" className="font-semibold" />
                    <span className="ml-1 text-sm text-muted">({fmtPct(sim.target.pct)})</span>
                  </Row>
                  {sim.target.gain > 0 && (
                    <Row label={`Après impôt estimé (${fmtRate(taxRateBp(plan, today()))})`}><Money cents={sim.target.gainAfterTax} tone="gain" /></Row>
                  )}
                </>
              )}
            </>
          )}

          {side === 'vente' && (
            <>
              <div className="my-2 border-t border-white/5" />
              {sim.tooMany && <p className="text-xs text-neg">Tu ne détiens que {fmtQty(held?.qty ?? 0)} titre(s) : calcul indicatif.</p>}
              <Row label="Prix de revient de ces titres"><Money cents={sim.costBasis ?? 0} /></Row>
              <Row label="Plus-value réalisée">
                <Money cents={sim.gain ?? 0} tone="gain" className="font-semibold" />
                <span className="ml-1 text-sm text-muted">({fmtPct(sim.gainPct ?? 0)})</span>
              </Row>
              <Row label="Titres restants"><span>{fmtQty(sim.remainingQty ?? 0)}</span></Row>
              {(sim.taxEst ?? 0) > 0 && (
                <p className="mt-2 text-xs text-muted">
                  Dans un PEA, cette vente n’est pas taxée. Si ce gain était retiré aujourd’hui, l’impôt estimé serait de <Money cents={sim.taxEst ?? 0} />.
                </p>
              )}
            </>
          )}
        </Card>
      )}
      <p className="px-1 text-xs text-muted">Frais calculés avec la grille de « {plan.name} » (réglages ⚙). Les résultats sont des estimations.</p>
    </div>
  )
}
