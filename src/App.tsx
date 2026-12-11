import { useEffect, useMemo, useState } from 'react'
import type { Recurring, Transaction, Transfer } from './data/db'
import { today, useData } from './data/data'
import { generateDue } from './core/recurring'
import { allAlerts } from './core/budget'
import { usePea } from './data/peaData'
import { Card, Hidden, HIDE_MODES, Icon, Sheet, UndoProvider, cls, type HideMode, type Tab } from './components/ui'
import ExpenseForm from './forms/ExpenseForm'
import Home from './pages/home/Home'
import Transactions from './pages/transactions/Transactions'
import Invest from './pages/invest/Invest'
import Budgets from './pages/budgets/Budgets'
import More from './pages/more/More'
import TransferForm from './forms/TransferForm'
import BottomNav from './components/BottomNav'
import UpdatePrompt from './components/UpdatePrompt'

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
  const [peaAdd, setPeaAdd] = useState(0) // incrémenté par le + quand on est dans l'onglet Investir
  const [hidden, setHidden] = useState<HideMode>(() => {
    try {
      const v = localStorage.getItem('hidden')
      return v === '1' ? 'all' : v === 'total' || v === 'all' ? v : 'off' // '1' = ancien mode « tout masquer »
    } catch { return 'off' }
  })
  const [hideMenu, setHideMenu] = useState(false)

  useEffect(() => { try { localStorage.setItem('hidden', hidden) } catch { /* stockage indisponible */ } }, [hidden])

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
      cats: d.cats,
      txs: d.txs,
      accById: d.accById,
      budgets: d.budgets,
      recurrings: d.recurrings,
      month: today().slice(0, 7),
      on: today(),
    }).length
  }, [d.loaded, d.cats, d.txs, d.accById, d.budgets, d.recurrings])

  const editTx = (t: Transaction) => setForm({ tx: t, rec: null })

  // Bouton + : opération du PEA dans l'onglet Investir, opération bancaire partout ailleurs
  const add = () =>
    tab === 'investir' ? setPeaAdd((n) => n + 1)
    : d.accounts.length === 0 ? setTab('plus')
    : setForm({ tx: null, rec: null })

  return (
    <Hidden.Provider value={hidden}>
      <UndoProvider>
      <div className="mx-auto max-w-2xl px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-[calc(1rem+env(safe-area-inset-top))]">
        <header className="mb-5 flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-wider text-muted">Mes finances</p>
            <h1 className="text-2xl font-semibold">{TABS.find((t) => t.id === tab)!.label}</h1>
          </div>
          <div className="flex items-center gap-2">
            <button className={`rounded-full bg-card p-3 ${hidden === 'off' ? 'text-muted' : 'text-accent'}`} onClick={() => setHideMenu(true)} aria-label="Mode confidentiel">
              <Icon name={hidden === 'off' ? 'eye' : 'eyeoff'} className="h-5 w-5" />
            </button>
            <button className={`rounded-full bg-card p-3 ${tab === 'plus' ? 'text-ink' : 'text-muted'}`} onClick={() => setTab('plus')}
              aria-label="Plus" aria-current={tab === 'plus' ? 'page' : undefined}>
              <Icon name="more" className="h-5 w-5" />
            </button>
          </div>
        </header>

        {!d.loaded ? null : tab === 'accueil' ? (
          <Home d={d} p={p} onEdit={editTx} goTo={setTab} />
        ) : tab === 'transactions' ? (
          d.accounts.length === 0 ? <Card className="text-center text-muted">Crée d’abord un compte dans « Plus ».</Card> : <Transactions d={d} onEdit={editTx} onEditTr={setTrForm} onEditRec={(r) => setForm({ tx: null, rec: r })} onNewRec={() => setForm({ tx: null, rec: null, repeat: true })} />
        ) : tab === 'investir' ? (
          <Invest p={p} addSignal={peaAdd} />
        ) : tab === 'plus' ? (
          <More d={d} p={p} onEdit={editTx} />
        ) : (
          <Budgets d={d} />
        )}
      </div>

      <BottomNav tab={tab} onTab={(t) => { setTab(t); setPeaAdd(0) }} onAdd={add} alertCount={alertCount} />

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
      <UpdatePrompt />
      </UndoProvider>
      {hideMenu && (
        <Sheet title="Mode confidentiel" compact onClose={() => setHideMenu(false)}>
          <div className="space-y-2">
            {HIDE_MODES.map(([m, label]) => (
              <button key={m} className={`${m === hidden ? cls.primary : cls.ghost} w-full text-left`}
                onClick={() => { setHidden(m); setHideMenu(false) }}>
                {label}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </Hidden.Provider>
  )
}
