// src/components/BottomNav.tsx
import type { ReactNode } from 'react';

export type Tab = 'home' | 'transactions' | 'budgets' | 'wealth';

const Icon = ({ children }: { children: ReactNode }) => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor"
       strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
  { id: 'home', label: 'Accueil', icon: <path d="M3 11l9-8 9 8M5 10v10h14V10" /> },
  { id: 'transactions', label: 'Transactions', icon: <path d="M7 4v16M7 4L3 8M7 4l4 4M17 20V4M17 20l-4-4M17 20l4-4" /> },
  { id: 'budgets', label: 'Budgets', icon: <><path d="M12 3v9h9" /><path d="M20.5 15A9 9 0 1 1 9 3.5" /></> },
  { id: 'wealth', label: 'Patrimoine', icon: <path d="M3 17l6-6 4 4 8-8M15 7h6v6" /> },
];

type Props = {
  active: Tab;
  onChange: (tab: Tab) => void;
  onAdd: () => void;
};

export function BottomNav({ active, onChange, onAdd }: Props) {
  const btn = (t: (typeof TABS)[number]) => (
    <button
      key={t.id}
      className="nav-btn"
      aria-label={t.label}
      aria-current={active === t.id ? 'page' : undefined}
      onClick={() => onChange(t.id)}
    >
      <Icon>{t.icon}</Icon>
    </button>
  );

  // 2 onglets | bouton + | 2 onglets : le + est exactement au centre
  return (
    <nav className="bottom-nav" aria-label="Navigation principale">
      {TABS.slice(0, 2).map(btn)}
      <button className="nav-add" aria-label="Ajouter une opération" onClick={onAdd}>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor"
             strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
      {TABS.slice(2).map(btn)}
    </nav>
  );
}

/* Bouton « Plus » (objectifs, simulateurs, paramètres) : à placer dans l'en-tête de l'écran d'accueil.
<button className="nav-btn" aria-label="Plus" onClick={openMore}>
  <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
    <circle cx="4" cy="10" r="1.7" /><circle cx="10" cy="10" r="1.7" /><circle cx="16" cy="10" r="1.7" />
  </svg>
</button>
*/
