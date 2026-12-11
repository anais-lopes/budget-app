import { useMemo, useState } from 'react'
import { monthLabel, today, type Data } from '../../data/data'
import type { PeaData } from '../../data/peaData'
import { accountsTable, download, peaTable, toCsv, toXlsx, transferTable, txTable, XLSX_TYPE, type Table } from '../../core/export'
import { Card, cls } from '../../components/ui'

/** Export des données en tableur : Excel (tous les tableaux, un onglet chacun) ou CSV (un tableau). */
export default function Export({ d, p }: { d: Data; p: PeaData }) {
  const [period, setPeriod] = useState('all')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  // Années présentes dans les données, la plus récente en premier
  const years = useMemo(() => {
    const s = new Set<string>()
    for (const x of [...d.txs, ...d.transfers, ...p.ops]) s.add(x.date.slice(0, 4))
    return [...s].sort().reverse()
  }, [d.txs, d.transfers, p.ops])
  const month = today().slice(0, 7)

  const suffix = period === 'all' ? today() : period
  const tables = (): Table[] => [txTable(d, period), transferTable(d, period), peaTable(p, period), accountsTable(d, period)]

  async function excel() {
    setBusy(true); setMsg('')
    try {
      download((await toXlsx(tables())) as Uint8Array<ArrayBuffer>, `mes-finances-${suffix}.xlsx`, XLSX_TYPE)
    } catch {
      setMsg('L’export a échoué. Réessaie.')
    } finally { setBusy(false) }
  }

  function csv(t: Table) {
    if (t.rows.length === 0) return setMsg(`Aucune ligne dans « ${t.name} » sur cette période.`)
    setMsg('')
    download(toCsv(t), `${t.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')}-${suffix}.csv`, 'text/csv;charset=utf-8')
  }

  return (
    <Card className="space-y-4">
      <div>
        <div className="font-medium">Exporter vers Excel</div>
        <p className="text-sm text-muted">Tes opérations, virements, opérations PEA et comptes, à ouvrir dans Excel, Numbers ou Google Sheets.</p>
      </div>

      <label className="block"><span className={cls.label}>Période</span>
        <select className={cls.input} value={period} onChange={(e) => setPeriod(e.target.value)}>
          <option value="all">Tout</option>
          <option value={month}>{monthLabel(month).replace(/^./, (c) => c.toUpperCase())}</option>
          {years.map((y) => <option key={y} value={y}>Année {y}</option>)}
        </select>
      </label>

      <button className={`${cls.primary} w-full`} disabled={busy} onClick={excel}>
        {busy ? 'Un instant…' : 'Télécharger le fichier Excel'}
      </button>

      <div>
        <span className={cls.label}>Ou un seul tableau en CSV</span>
        <div className="grid grid-cols-3 gap-2">
          <button className={cls.ghost} onClick={() => csv(txTable(d, period))}>Opérations</button>
          <button className={cls.ghost} onClick={() => csv(transferTable(d, period))}>Virements</button>
          <button className={cls.ghost} onClick={() => csv(peaTable(p, period))}>PEA</button>
        </div>
      </div>

      {msg && <p role="status" className="text-sm text-neg">{msg}</p>}
      <p className="text-xs text-muted">Le fichier n’est pas chiffré : range-le en lieu sûr. Les soldes des comptes sont ceux de la fin de la période.</p>
    </Card>
  )
}
