import type { Transaction } from '../../data/db'
import type { Data } from '../../data/data'
import type { PeaData } from '../../data/peaData'
import Accounts from './Accounts'
import Interests from './Interests'
import Categories from './Categories'
import Backup from './Backup'
import Export from './Export'
import Trips from './Trips'
import Warranties from './Warranties'

export default function More({ d, p, onEdit }: { d: Data; p: PeaData; onEdit: (t: Transaction) => void }) {
  return (
    <div className="space-y-6">
      <Trips d={d} onEdit={onEdit} />

      <Warranties d={d} />

      <Accounts d={d} />

      <Interests d={d} />

      <Categories d={d} />

      <Export d={d} p={p} />

      <Backup />

      <p className="text-center text-xs text-muted">Mes finances · v0.3 · données stockées sur cet appareil</p>
    </div>
  )
}
