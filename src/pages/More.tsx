import { Card } from '../ui'

export default function More({ hidden, setHidden }: { hidden: boolean; setHidden: (v: boolean) => void }) {
  return (
    <div className="space-y-4">
      <Card>
        <button className="flex w-full items-center justify-between text-left" onClick={() => setHidden(!hidden)} role="switch" aria-checked={hidden}>
          <div>
            <div className="font-medium">Mode confidentiel</div>
            <div className="text-sm text-muted">Masque tous les montants</div>
          </div>
          <span className={`flex h-7 w-12 items-center rounded-full p-1 transition-colors ${hidden ? 'bg-accent' : 'bg-card2'}`}>
            <span className={`h-5 w-5 rounded-full bg-white transition-transform ${hidden ? 'translate-x-5' : ''}`} />
          </span>
        </button>
      </Card>
      <Card>
        <p className="mb-2 text-sm text-muted">Bientôt</p>
        <ul className="space-y-1 text-sm">
          <li>Revenus et virements internes</li>
          <li>Budgets mensuels</li>
          <li>Objectifs d’épargne</li>
          <li>Synchronisation Google Drive</li>
        </ul>
      </Card>
      <p className="text-center text-xs text-muted">Mes finances · v0.2 · données stockées sur cet appareil</p>
    </div>
  )
}
