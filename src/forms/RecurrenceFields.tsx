import type { Frequency } from '../data/db'
import { FREQ } from '../core/recurring'
import { cls } from '../components/ui'

/** Interrupteur « Répéter » (uniquement à la création). */
export function RepeatSwitch({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onToggle}
      className="flex w-full items-center justify-between rounded-xl bg-card2 px-3 py-3 text-left">
      <span>Répéter cette opération</span>
      <span className={`flex h-6 w-11 items-center rounded-full p-0.5 ${on ? 'bg-accent' : 'bg-bg'}`}>
        <span className={`h-5 w-5 rounded-full bg-white transition-transform ${on ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  )
}

/** Fréquence, date de fin et état d'une récurrence. */
export default function RecurrenceFields({ freq, setFreq, endDate, setEndDate, editing, active, setActive }: {
  freq: Frequency
  setFreq: (f: Frequency) => void
  endDate: string
  setEndDate: (v: string) => void
  editing: boolean
  active: boolean
  setActive: (v: boolean) => void
}) {
  return (
    <div className="space-y-3 rounded-xl bg-card2 p-3">
      <div className="flex flex-wrap gap-2">
        {(Object.keys(FREQ) as Frequency[]).map((f) => (
          <button key={f} type="button" className={cls.chip(freq === f)} onClick={() => setFreq(f)}>{FREQ[f]}</button>
        ))}
      </div>
      <label className="block">
        <span className={cls.label}>Jusqu’au (optionnel)</span>
        <input type="date" className={`${cls.input} !bg-card`} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
      </label>
      {editing && (
        <button type="button" role="switch" aria-checked={active} onClick={() => setActive(!active)}
          className="flex w-full items-center justify-between py-1 text-left">
          <span>Active</span>
          <span className={`flex h-6 w-11 items-center rounded-full p-0.5 ${active ? 'bg-accent' : 'bg-bg'}`}>
            <span className={`h-5 w-5 rounded-full bg-white transition-transform ${active ? 'translate-x-5' : ''}`} />
          </span>
        </button>
      )}
      <p className="text-xs text-muted">Les échéances passées sont créées automatiquement, et les suivantes à chaque ouverture de l’appli.</p>
    </div>
  )
}
