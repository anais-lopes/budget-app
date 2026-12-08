import { useState } from 'react'
import { save, type PeaAsset } from '../../db'
import { today } from '../../data'
import { fromE4, toE4 } from '../../pea'
import { cls } from '../../ui'

export default function AssetForm({ asset, onClose }: { asset: PeaAsset; onClose: () => void }) {
  const [name, setName] = useState(asset.name)
  const [symbol, setSymbol] = useState(asset.symbol)
  const [ttf, setTtf] = useState(asset.ttf)
  const [price, setPrice] = useState(asset.price_e4 > 0 ? fromE4(asset.price_e4) : '')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const e4 = toE4(price)
    const changed = e4 > 0 && e4 !== asset.price_e4
    await save('pea_assets', {
      ...asset, name: name.trim() || asset.name, symbol: symbol.trim(), ttf,
      price_e4: e4 > 0 ? e4 : asset.price_e4, price_date: changed ? today() : asset.price_date,
    })
    onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block"><span className={cls.label}>Cours actuel (€)</span>
        <input className={cls.input} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} autoFocus placeholder="Ex : 52,34" />
        {asset.price_e4 > 0 && <span className="mt-1 block text-xs text-muted">Dernière mise à jour : {asset.price_date}</span>}
      </label>
      <label className="block"><span className={cls.label}>Nom</span>
        <input className={cls.input} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="block"><span className={cls.label}>Ticker ou ISIN</span>
        <input className={cls.input} value={symbol} onChange={(e) => setSymbol(e.target.value)} /></label>
      <label className="flex items-center gap-3">
        <input type="checkbox" className="h-5 w-5 accent-[#3985D6]" checked={ttf} onChange={(e) => setTtf(e.target.checked)} />
        <span className="text-sm">Soumis à la TTF (action française &gt; 1 Md€)</span>
      </label>
      <button className={`${cls.primary} w-full`} type="submit">Enregistrer</button>
    </form>
  )
}
