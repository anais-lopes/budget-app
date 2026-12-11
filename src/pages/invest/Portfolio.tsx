import type { PeaPlan } from '../../db'
import { today } from '../../data'
import { exitEstimate, fmtDate, fmtPct, fmtQty, fmtRate, PEA_CAP, TAX_IR_BP, TAX_PS_BP, type Summary } from '../../pea'
import { Card, cls, Money, Row } from '../../ui'

export default function Portfolio({ plan, s, onAddOp }: {
  plan: PeaPlan
  s: Summary
  onAddOp: () => void
}) {
  const exit = exitEstimate(plan, s, today())
  const capPct = Math.min(100, (s.deposits / PEA_CAP) * 100)
  const empty = s.deposits === 0 && s.positions.length === 0 && s.sales.length === 0

  if (empty)
    return (
      <Card className="py-8 text-center">
        <p className="mb-1 font-medium">Ton PEA est vide</p>
        <p className="mb-4 text-sm text-muted">Commence par enregistrer un versement, puis tes achats.</p>
        <button className={cls.primary} onClick={onAddOp}>Ajouter une opération</button>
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
        <button className="mt-3 text-sm text-accent" onClick={onAddOp}>+ Ajouter une opération</button>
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
        <Row label="Frais payés (courtage + commissions)"><Money cents={s.costs} tone="expense" /></Row>
      </Card>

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
    </div>
  )
}
