import { useEffect, useMemo, useState } from 'react'
import type { Recurring, Transaction, Transfer } from './db'
import { today, useData } from './data'
import { generateDue } from './recurring'
import { allAlerts } from './budget'
import { usePea } from './peaData'
import { Card, Hidden, Icon, Sheet, type Tab } from './ui'
import ExpenseForm from './ExpenseForm'
import Home from './pages/Home'
import Transactions from './pages/Transactions'
import Invest from './pages/Invest'
import Budgets from './pages/Budgets'
import More from './pages/More'
import TransferForm from './TransferForm'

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
  const [trForm, setTrForm] = useState<Transfer | null>(null)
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

  // Nombre d'alertes budget du mois en cours (point rouge sur l'onglet Budgets)
    const alertCount = useMemo(() => {
      if (!d.loaded) return 0
    
      return allAlerts({
        cats: d.cats ?? [],
        txs: d.txs ?? [],
        accById: d.accById ?? {},
        budgets: d.budgets ?? [],
        recurrings: d.recurrings ?? [],
        month: today().slice(0, 7),
        on: today(),
      }).length
    }, [d.loaded, d.cats, d.txs, d.accById, d.budgets, d.recurrings])

  const editTx = (t: Transaction) => setForm({ tx: t, rec: null })

  const add = () => (d.accounts.length === 0 ? setTab('plus') : setForm({ tx: null, rec: null }))

  const NavItem = ({ t }: { t: (typeof TABS)[number] }) => (
    <button
      onClick={() => setTab(t.id)}
      aria-current={tab === t.id ? 'page' : undefined}
      className={`relative flex flex-col items-center gap-0.5 py-1 text-[11px] ${tab === t.id ? 'text-accent' : 'text-muted'}`}
    >
      <Icon name={t.icon} />
      {t.id === 'budgets' && alertCount > 0 && <span className="absolute right-3 top-0.5 h-2 w-2 rounded-full bg-neg" />}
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
          d.accounts.length === 0 ? <Card className="text-center text-muted">Crée d’abord un compte dans « Plus ».</Card> : <Transactions d={d} onEdit={editTx} onEditTr={setTrForm} onEditRec={(r) => setForm({ tx: null, rec: r })} onNewRec={() => setForm({ tx: null, rec: null, repeat: true })} />
        ) : tab === 'investir' ? (
          <Invest p={p} />
        ) : tab === 'plus' ? (
          <More d={d} hidden={hidden} setHidden={setHidden} />
        ) : (
          <Budgets d={d} />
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
      {trForm && (
        <Sheet title="Modifier le virement" onClose={() => setTrForm(null)}>
          <TransferForm initial={trForm} rec={null} d={d} onClose={() => setTrForm(null)} />
        </Sheet>
      )}
    </Hidden.Provider>
  )
}
