import React from 'react'
import { formatPrice } from './charts/chartUtils'

export default function FundPricePair({ asset, price, average, quote }) {
  const display = value => {
    const n = Number(value)
    if (!Number.isFinite(n) || n <= 0) return 'Unavailable'
    const formatted = formatPrice(n)
    return quote && !['USD', 'USDC', 'USDT'].includes(quote) ? formatted.slice(1) : formatted
  }
  return <div className="rounded-lg border border-gray-700 bg-gray-900/70 p-2.5 mb-2">
    <dl aria-label={asset ? asset + ' prices' : 'Fund prices'} className="grid grid-cols-2 gap-x-3">
      <div><dt className="text-xs text-gray-300">Current price</dt><dd className="break-words text-base font-semibold tabular-nums text-white">{display(price)}</dd></div>
      <div><dt className="text-xs text-gray-300">Average cost</dt><dd className="break-words text-base font-semibold tabular-nums text-emerald-100">{display(average)}</dd></div>
    </dl>
    {quote && <p className="text-xs text-gray-400">{quote}{asset ? ' per ' + asset : ' per coin'}</p>}
  </div>
}
