import React, { useMemo, useState } from 'react'
import { deriveDryRunFillGroups, deriveRegimeFillGroups } from '../utils/regimeFillGroups.mjs'
import { formatTimestamp } from './regime/regimeFormat'

const EMPTY = []
function number(value) {
  if (value == null || (typeof value !== 'number' && typeof value !== 'string') || String(value).trim() === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}
function money(value, currency, signed = false) {
  const n = number(value)
  if (n === null) return 'Unavailable'
  const amount = new Intl.NumberFormat(undefined, { maximumFractionDigits: 8 }).format(n)
  return (signed && n > 0 ? '+' : '') + amount + (currency ? ' ' + currency : '')
}
const time = (fill) => fill?.filledAt || fill?.timestamp
const date = (value) => value ? formatTimestamp(value) : 'Unavailable'
function Plant({ height, tone, goal, bloom }) {
  return (
    <div aria-hidden="true" className="relative flex h-20 items-end justify-center">
      {goal && <div className="absolute inset-x-1 top-2 border-t border-dashed border-amber-300/70" />}
      <svg viewBox="0 0 48 76" style={{ height }} className={'w-12 ' + tone} fill="currentColor">
        <path d="M23 72V24h3v48zM24 54C12 55 6 48 5 37c12 0 18 6 19 17Zm1-10c0-12 6-19 18-20-1 11-7 18-18 20Z" />
        {bloom === 'gain' ? (
          <path d="M24 30c-4-7-20-4-19-14 0-5 7-6 12-2-3-6 0-13 5-13 6 0 8 6 5 12 5-5 13-6 16-1 3 7-8 13-19 18Z" />
        ) : bloom === 'loss' ? (
          <path d="M24 30c0-12 7-21 15-20 6 1 8 7 5 13-5-1-8-4-9-8-4 4-7 9-9 15Z" />
        ) : <path d="M24 28C15 21 13 12 19 7c3 1 5 4 6 6 3-5 6-7 9-7 3 9-1 18-10 22Z" />}
        <path d="M8 68h32v5H8z" opacity=".4" />
      </svg>
    </div>
  )
}

export default function InvestmentGarden({
  celestial, currentPrice, quoteCurrency, isDryRun, liveFills = EMPTY, dryRunFilled = EMPTY,
  fillsUnavailable = false, compact = false,
}) {
  const plants = (celestial?.bodies || []).flatMap((body) => {
    const buys = body.buyOrders?.filter((buy) => number(buy.assetQty) > 0 && number(buy.price) > 0) || []
    return buys.length ? buys.map((buy, i) => ({
      id: body.id + ':' + (buy.orderId || i), entry: number(buy.price), goal: number(body.tpPrice), when: buy.filledAt,
    })) : number(body.assetQty) > 0 ? [{
      id: body.id, entry: number(body.avgPrice), goal: number(body.tpPrice), when: body.createdAt, grouped: true,
    }] : []
  })
  const [harvestPage, setHarvestPage] = useState(0)
  const harvests = useMemo(() => compact ? EMPTY :
    (isDryRun === true ? deriveDryRunFillGroups(dryRunFilled) :
      isDryRun === false ? deriveRegimeFillGroups(liveFills) : { sellGroups: EMPTY }).sellGroups,
  [compact, isDryRun, liveFills, dryRunFilled])
  const pages = Math.max(1, Math.ceil(harvests.length / 12))
  const page = Math.min(harvestPage, pages - 1)
  const shownHarvests = harvests.slice(page * 12, (page + 1) * 12)
  const visible = compact ? plants.slice(0, 4) : plants.slice(0, 12)
  return (
    <section aria-label="Investment garden" className="rounded-lg border border-emerald-800/70 bg-gray-800 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-emerald-200">Investment Garden</h3>
        <span className="text-xs text-gray-300">{isDryRun === true ? 'Paper trading' : isDryRun === false ? 'Live trading' : 'Mode unavailable'}</span>
      </div>
      <p className="mt-1 text-xs text-gray-300">{plants.length} open {plants.length === 1 ? 'plant' : 'plants'}. Amber line: recorded sell target.</p>
      {plants.length === 0 ? <p className="mt-3 text-sm text-gray-400">{celestial ? 'No open positions available for planting.' : 'Open-position details unavailable.'}</p> :
        <ul className="mt-2 grid grid-cols-2 gap-2">
          {visible.map((plant) => {
            const price = number(currentPrice)
            const progress = plant.entry > 0 && plant.goal > plant.entry && price > 0 ?
              Math.max(0, Math.min(1, (price - plant.entry) / (plant.goal - plant.entry))) : null
            return <li key={plant.id} className="min-w-0 rounded bg-gray-900/70 p-2 text-xs text-gray-200">
              <Plant height={progress === null ? 30 : 22 + 49 * progress} tone="text-emerald-400" goal={plant.goal > 0} />
              <p>{plant.grouped ? 'Average buy' : 'Bought'}: {money(plant.entry, quoteCurrency)}</p>
              <p>Sell target: {money(plant.goal > 0 ? plant.goal : null, quoteCurrency)}</p>
              {!compact && <p>{plant.grouped ? 'Position opened' : 'Planted'}: {date(plant.when)}</p>}
              {progress !== null && <p>{Math.round(progress * 100)}% to target</p>}
            </li>
          })}
        </ul>}
      {plants.length > visible.length && <p className="mt-1 text-xs text-gray-300">Showing {visible.length} of {plants.length} open plants.</p>}
      {!compact && <div className="mt-4 border-t border-gray-700 pt-3">
        <h4 className="text-sm font-medium text-emerald-100">Harvest history</h4>
        {fillsUnavailable && <p className="text-xs text-amber-300">Unable to refresh live fills. Previously loaded records may be stale.</p>}
        {harvests.length === 0 ? <p className="mt-1 text-xs text-gray-400">{isDryRun == null || fillsUnavailable ? 'Harvest details unavailable.' : 'No completed sales in the available history.'}</p> :
          <ul className="mt-2 space-y-2">
            {shownHarvests.map(({ key, sell, buys }) => {
              const pnl = number(sell.pnl ?? sell.bodyPnl ?? sell.satellitePnl)
              const tone = pnl === null || pnl === 0 ? 'text-slate-400' : pnl > 0 ? 'text-lime-400' : 'text-orange-400'
              const label = pnl === null ? 'P/L unavailable' : pnl > 0 ? 'Gain' : pnl < 0 ? 'Loss' : 'Breakeven'
              return <li key={key} className="rounded bg-gray-900/70 px-2 text-sm">
                <details>
                  <summary className="min-h-11 cursor-pointer py-3">{label}{pnl !== null && ': ' + money(pnl, quoteCurrency, true)} · {date(time(sell))}</summary>
                  <Plant height={pnl === null ? 28 : 28 + Math.min(43, Math.log1p(Math.abs(pnl)) * 12)} tone={tone} bloom={pnl > 0 ? 'gain' : pnl < 0 ? 'loss' : undefined} />
                  <dl className="space-y-1 pb-3 text-xs">
                    <div><dt className="inline text-gray-400">Purchased: </dt><dd className="inline">{buys.length ? buys.map(buy => date(time(buy))).join('; ') : 'Unavailable'}</dd></div>
                    <div><dt className="inline text-gray-400">Sold: </dt><dd className="inline">{date(time(sell))}</dd></div>
                    <div><dt className="inline text-gray-400">Realized P/L: </dt><dd className="inline">{money(pnl, quoteCurrency, true)}</dd></div>
                  </dl>
                </details>
              </li>
            })}
          </ul>}
        {pages > 1 && <nav aria-label="Harvest history pages" className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <button type="button" className="min-h-11 rounded bg-gray-900 px-3 disabled:opacity-50" disabled={page === 0} onClick={() => setHarvestPage(page - 1)}>Newer</button>
          <span>{page + 1} of {pages}</span>
          <button type="button" className="min-h-11 rounded bg-gray-900 px-3 disabled:opacity-50" disabled={page + 1 === pages} onClick={() => setHarvestPage(page + 1)}>Older</button>
        </nav>}
      </div>}
    </section>
  )
}
