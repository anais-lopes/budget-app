/** Dépenses (barres) comparées au budget global (trait) sur les derniers mois. Sans axe chiffré : lisible aussi en mode confidentiel. */
export default function HistoryChart({ data }: { data: { month: string; spent: number; budget: number | null }[] }) {
  const W = 300, H = 130, base = H - 20, top = 8
  const max = Math.max(1, ...data.map((d) => Math.max(d.spent, d.budget ?? 0)))
  const slot = W / data.length
  const bw = slot * 0.5
  const y = (v: number) => base - (v / max) * (base - top)
  const label = (m: string) => new Intl.DateTimeFormat('fr-FR', { month: 'short' }).format(new Date(+m.slice(0, 4), +m.slice(5, 7) - 1, 1)).replace('.', '')

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Dépenses mensuelles comparées au budget">
      <line x1="0" x2={W} y1={base} y2={base} stroke="#202C3D" />
      {data.map((d, i) => {
        const x = i * slot + (slot - bw) / 2
        const over = d.budget !== null && d.spent > d.budget
        const last = i === data.length - 1
        return (
          <g key={d.month}>
            <rect x={x} y={y(d.spent)} width={bw} height={Math.max(1, base - y(d.spent))} rx="3"
              fill={over ? '#E16D75' : '#A78BFA'} opacity={last ? 1 : 0.65} />
            {d.budget !== null && <line x1={x - 5} x2={x + bw + 5} y1={y(d.budget)} y2={y(d.budget)} stroke="#F5F7FA" strokeWidth="2" strokeLinecap="round" />}
            <text x={x + bw / 2} y={H - 5} textAnchor="middle" fontSize="10" fill={last ? '#F5F7FA' : '#9BA9BB'}>{label(d.month)}</text>
          </g>
        )
      })}
    </svg>
  )
}
