import { useEffect, useState } from 'react'
import type { Recurring, Transaction } from './db'
import { today, useData } from './data'
import { generateDue } from './recurring'
import { usePea } from './peaData'
import { Card, Hidden, Icon, Sheet, type Tab } from './ui'
import ExpenseForm from './ExpenseForm'
import Home from './pages/Home'
import Transactions from './pages/Transactions'
import Invest from './pages/Invest'
import More from './pages/More'

type FormState = { tx: Transaction | null; rec: Recurring | null; repeat?: boolean }

const TABS: { id: Tab; label: string; icon: Parameters<typeof Icon>[0]['name'] }[] = [
  { id: 'accueil', label: 'Accueil', icon: 'home' },
  { id: 'transactions', label: 'Opérations', icon: 'list' },
  { id: 'budgets', label: 'Budgets', icon: 'pie' },
  { id: 'investir', label: 'Investir', icon: 'trend' },
  { id: 'plus', label: 'Plus', icon: 'more' },
]

export default function App() {
  const d = useData()
  const p = usePea()
  const [tab, setTab] = useState<Tab>('accueil')
  const [form, setForm] = useState<FormState | null>(null)
  const [hidden, setHidden] = useState(() => localStorage.getItem('hidden') === '1')

  useEffect(() => localStorage.setItem('hidden', hidden ? '1' : '0'), [hidden])

  // Génère les échéances récurrentes arrivées à terme : au démarrage, puis à chaque retour dans l'appli
  useEffect(() => {
    if (!d.loaded) return
    const run = () => void generateDue(today())
    run()
    const onVisible = () => document.visibilityState === 'visible' && run()
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [d.loaded])

  const editTx = (t: Transaction) => setForm({ tx: t, rec: null })

  const add = () => (d.accounts.length === 0 ? setTab('plus') : setForm({ tx: null, rec: null }))

  const NavItem = ({ t }: { t: (typeof TABS)[number] }) => (
    <button
      onClick={() => setTab(t.id)}
      aria-current={tab === t.id ? 'page' : undefined}
      className={`flex flex-col items-center gap-0.5 py-1 text-[11px] ${tab === t.id ? 'text-accent' : 'text-muted'}`}
    >
      <Icon name={t.icon} />
      {t.label}
    </button>
  )

  return (
    <Hidden.Provider value={hidden}>
      <div className="mx-auto max-w-2xl px-4 pb-32 pt-[calc(1rem+env(safe-area-inset-top))]">
        <header className="mb-5 flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-wider text-muted">Mes finances</p>
            <h1 className="text-2xl font-semibold">{TABS.find((t) => t.id === tab)!.label}</h1>
          </div>
          <button className="rounded-full bg-card p-3 text-muted" onClick={() => setHidden(!hidden)} aria-label="Mode confidentiel">
            <Icon name={hidden ? 'eyeoff' : 'eye'} className="h-5 w-5" />
          </button>
        </header>

        {!d.loaded ? null : tab === 'accueil' ? (
          <Home d={d} p={p} onEdit={editTx} goTo={setTab} />
        ) : tab === 'transactions' ? (
          d.accounts.length === 0 ? <Card className="text-center text-muted">Crée d’abord un compte dans « Plus ».</Card> : <Transactions d={d} onEdit={editTx} onEditRec={(r) => setForm({ tx: null, rec: r })} onNewRec={() => setForm({ tx: null, rec: null, repeat: true })} />
        ) : tab === 'investir' ? (
          <Invest p={p} />
        ) : tab === 'plus' ? (
          <More d={d} hidden={hidden} setHidden={setHidden} />
        ) : (
          <Card className="py-10 text-center">
            <p className="mb-1 text-lg font-medium">Budgets</p>
            <p className="text-muted">Cette rubrique arrive bientôt.</p>
          </Card>
        )}
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-white/5 bg-bg/95 pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto grid max-w-2xl grid-cols-6 items-center px-2 py-2">
          <NavItem t={TABS[0]} />
          <NavItem t={TABS[1]} />
          <div className="flex justify-center">
            <button onClick={add} aria-label="Ajouter une opération"
              className="flex h-12 w-12 items-center justify-center rounded-full bg-accent text-white active:opacity-80">
              <Icon name="plus" className="h-6 w-6" />
            </button>
          </div>
          <NavItem t={TABS[2]} />
          <NavItem t={TABS[3]} />
          <NavItem t={TABS[4]} />
        </div>
      </nav>

      {form && (
        <Sheet
          title={form.rec ? 'Opération récurrente' : form.tx ? 'Modifier l’opération' : form.repeat ? 'Nouvelle récurrence' : 'Nouvelle opération'}
          onClose={() => setForm(null)}
        >
          <ExpenseForm initial={form.tx} rec={form.rec} repeatDefault={form.repeat} d={d} onClose={() => setForm(null)} />
        </Sheet>
      )}
    </Hidden.Provider>
  )
}
