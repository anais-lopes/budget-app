import type { Goal } from '../data/db'

/** Nombre de mois entiers entre deux dates 'YYYY-MM-DD' (peut être négatif). */
export function monthsUntil(deadline: string, on: string): number {
  const [y1, m1, d1] = on.split('-').map(Number)
  const [y2, m2, d2] = deadline.split('-').map(Number)
  return (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0)
}

export interface GoalStats {
  remaining: number // CENTIMES restants à épargner
  ratio: number // 0 à 1
  done: boolean
  overdue: boolean // échéance passée et objectif non atteint
  monthsLeft: number | null
  perMonth: number | null // effort d'épargne mensuel nécessaire (CENTIMES)
}

/** Progression d'un objectif et effort mensuel à fournir pour l'atteindre à temps. */
export function goalStats(g: Pick<Goal, 'target' | 'deadline'>, saved: number, on: string): GoalStats {
  const done = saved >= g.target
  const remaining = Math.max(0, g.target - saved)
  const ratio = g.target > 0 ? Math.min(1, Math.max(0, saved / g.target)) : 0
  let monthsLeft: number | null = null
  let perMonth: number | null = null
  let overdue = false
  if (g.deadline && !done) {
    overdue = g.deadline < on
    if (!overdue) {
      monthsLeft = Math.max(1, monthsUntil(g.deadline, on))
      perMonth = Math.ceil(remaining / monthsLeft)
    }
  }
  return { remaining, ratio, done, overdue, monthsLeft, perMonth }
}
