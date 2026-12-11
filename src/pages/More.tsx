import type { Transaction } from '../db'
import type { Data } from '../data'
import { Card, cls, HIDE_MODES, type HideMode } from '../ui'
import Accounts from './Accounts'
import Cash from './Cash'
import Interests from './Interests'
import Categories from './Categories'
import Backup from './Backup'
import Trips from './Trips'
import Warranties from './Warranties'

export default function More({ d, hidden, setHidden, onEdit }: { d: Data; hidden: HideMode; setHidden: (v: HideMode) => void; onEdit: (t: Transaction) => void }) {
  return (
    <div className="space-y-6">
      <Cash d={d} />

      <Trips d={d} onEdit={onEdit} />

      <Warranties d={d} />

      <Accounts d={d} />

      <Interests d={d} />

      <Categories d={d} />

      <Card className="space-y-3">
        <div>
          <div className="font-medium">Mode confidentiel</div>
          <div className="text-sm text-muted">Floute le total des avoirs, ou tous les montants</div>
        </div>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Mode confidentiel">
          {HIDE_MODES.map(([m, label]) => (
            <button key={m} role="radio" aria-checked={hidden === m} className={cls.chip(hidden === m)} onClick={() => setHidden(m)}>{label}</button>
          ))}
        </div>
      </Card>

      <Backup />

      <p className="text-center text-xs text-muted">Mes finances · v0.3 · données stockées sur cet appareil</p>
    </div>
  )
}
