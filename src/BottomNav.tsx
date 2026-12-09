import { Icon, type Tab } from './ui'

const TABS: { id: Tab; label: string; icon: Parameters<typeof Icon>[0]['name'] }[] = [
  { id: 'accueil', label: 'Accueil', icon: 'home' },
  { id: 'transactions', label: 'Opérations', icon: 'list' },
  { id: 'budgets', label: 'Budgets', icon: 'pie' },
  { id: 'investir', label: 'Investir', icon: 'trend' },
]

/** 2 onglets | bouton + | 2 onglets : le + est exactement au centre. « Plus » est dans l'en-tête. */
export default function BottomNav({ tab, onTab, onAdd, alertCount }: {
  tab: Tab
  onTab: (t: Tab) => void
  onAdd: () => void
  alertCount: number
}) {
  const item = (t: (typeof TABS)[number]) => (
    <button key={t.id} onClick={() => onTab(t.id)} aria-label={t.label}
      aria-current={tab === t.id ? 'page' : undefined}
      className={`relative flex h-12 w-12 items-center justify-center ${tab === t.id ? 'text-ink' : 'text-muted'}`}>
      <Icon name={t.icon} className="h-[26px] w-[26px]" />
      {t.id === 'budgets' && alertCount > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-neg" />}
    </button>
  )
  return (
    <nav aria-label="Navigation principale"
      className="fixed inset-x-3 bottom-[calc(0.875rem+env(safe-area-inset-bottom))] z-40 mx-auto grid h-[72px] max-w-md grid-cols-5 items-center justify-items-center rounded-full bg-card">
      {item(TABS[0])}
      {item(TABS[1])}
      <button onClick={onAdd} aria-label="Ajouter une opération"
        className="flex h-14 w-14 items-center justify-center rounded-full bg-accent text-bg active:opacity-80">
        <Icon name="plus" className="h-7 w-7" />
      </button>
      {item(TABS[2])}
      {item(TABS[3])}
    </nav>
  )
}
