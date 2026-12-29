import React, { lazy, Suspense, useMemo, useState } from 'react'
import { deriveDryRunFillGroups, deriveRegimeFillGroups } from '../utils/regimeFillGroups.mjs'
import { formatTimestamp } from './regime/regimeFormat'
import './investmentGarden.css'

const Scene = lazy(() => import('./AlienGardenScene'))
const EMPTY = []
const PAGE = 12
const beds = ['Planted', 'Growing', 'Harvested']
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
const time = fill => fill?.filledAt || fill?.timestamp
const date = value => value ? formatTimestamp(value) : 'Unavailable'
const paletteFor = key => [...String(key)].reduce((a, c) => (a + c.charCodeAt(0)) % 5, 0)

export function gardenBeds(celestial, currentPrice, harvests) {
  const groups = { Planted: [], Growing: [], Harvested: [] }
  const price = number(currentPrice)
  for (const body of celestial?.bodies || []) {
    const buys = body.buyOrders?.filter(buy => number(buy.assetQty) > 0 && number(buy.price) > 0) || []
    const entries = buys.length ? buys.map((buy, i) => ({
      key: body.id + ':' + (buy.orderId || i), entry: number(buy.price), qty: number(buy.assetQty), when: buy.filledAt,
    })) : number(body.assetQty) > 0 ? [{
      key: body.id, entry: number(body.avgPrice), qty: number(body.assetQty), when: body.createdAt, grouped: true,
    }] : []
    for (const plot of entries) {
      plot.goal = number(body.tpPrice)
      plot.hasTarget = plot.goal > 0
      plot.progress = plot.entry > 0 && plot.goal > plot.entry && price > 0
        ? Math.min(1, Math.max(0, (price - plot.entry) / (plot.goal - plot.entry))) : null
      plot.palette = paletteFor(plot.key)
      plot.size = Math.min(1, Math.log1p(plot.qty * (plot.entry ?? 0)) / 6)
      groups[plot.progress > 0 ? 'Growing' : 'Planted'].push(plot)
    }
  }
  for (const { key, sell, buys } of harvests) {
    const pnl = number(sell.pnl ?? sell.bodyPnl ?? sell.satellitePnl)
    groups.Harvested.push({ key, sell, buys, pnl, harvested: true, palette: paletteFor(key),
      size: pnl == null ? .1 : Math.min(1, Math.log1p(Math.abs(pnl)) / 4) })
  }
  for (const plots of Object.values(groups)) plots.forEach((plot, i) => { plot.index = i })
  return groups
}

function PlotDetails({ plot, currency }) {
  if (!plot) return null
  if (!plot.harvested) return <div className="garden-record">
    <span>{plot.grouped ? 'Average buy' : 'Bought'}: {money(plot.entry, currency)}</span>
    <span>Sell target: {money(plot.hasTarget ? plot.goal : null, currency)}</span>
    <span>{plot.grouped ? 'Position opened' : 'Planted'}: {date(plot.when)}</span>
    <span>{plot.progress === null ? 'Growth unavailable' : Math.round(plot.progress * 100) + '% to target'}</span>
  </div>
  return <dl className="garden-record">
    <div><dt>Purchased</dt><dd>{plot.buys.length ? plot.buys.map(buy => date(time(buy))).join('; ') : 'Unavailable'}</dd></div>
    <div><dt>Sold</dt><dd>{date(time(plot.sell))}</dd></div>
    <div><dt>Realized P/L</dt><dd>{money(plot.pnl, currency, true)}</dd></div>
  </dl>
}

export default function InvestmentGarden({
  celestial, currentPrice, quoteCurrency, isDryRun, liveFills = EMPTY, dryRunFilled = EMPTY, fillsUnavailable = false,
}) {
  const [bed, setBed] = useState(null)
  const [index, setIndex] = useState(0)
  const [key, setKey] = useState(null)
  const [view, setView] = useState('3d')
  const harvests = useMemo(() => (isDryRun === true ? deriveDryRunFillGroups(dryRunFilled) :
    isDryRun === false ? deriveRegimeFillGroups(liveFills) : { sellGroups: EMPTY }).sellGroups,
  [isDryRun, liveFills, dryRunFilled])
  const groups = useMemo(() => gardenBeds(celestial, currentPrice, harvests), [celestial, currentPrice, harvests])
  const active = bed ?? (groups.Growing.length ? 'Growing' : groups.Planted.length ? 'Planted' : groups.Harvested.length ? 'Harvested' : 'Planted')
  const pages = Math.max(1, Math.ceil(groups[active].length / PAGE))
  const page = Math.min(index, pages - 1)
  const plots = useMemo(() => groups[active].slice(page * PAGE, (page + 1) * PAGE), [groups, active, page])
  const picked = plots.find(plot => plot.key === key) ?? plots[0]
  const chooseBed = name => { setBed(name); setIndex(0); setKey(null) }
  const pickPlot = value => { setBed(active); setKey(value) }

  return <section aria-label="Investment garden" className="alien-garden">
    <header className="garden-heading">
      <div><p className="garden-kicker">THE CONSERVATORY</p><h3>Investment Garden</h3></div>
      <div className="garden-mode">{isDryRun === true ? 'Paper trading' : isDryRun === false ? 'Live trading' : 'Mode unavailable'}</div>
    </header>
    <div className="garden-controls">
      <div role="group" aria-label="Garden beds">{beds.map(name =>
        <button type="button" key={name} aria-pressed={active === name} onClick={() => chooseBed(name)}>{name} <span>{groups[name].length}</span></button>
      )}</div>
      <button type="button" className="garden-view" onClick={() => setView(view === '3d' ? 'list' : '3d')}>{view === '3d' ? 'List view' : '3D view'}</button>
    </div>
    {active === 'Harvested' && fillsUnavailable && <p role="status" className="garden-note">Unable to refresh live fills. Previously loaded records may be stale.</p>}
    {view === '3d' && <Suspense fallback={<div className="garden-viewport" aria-hidden="true" />}>
      <Scene plots={plots} picked={picked?.key} onPick={pickPlot} />
    </Suspense>}
    {!picked && <p className="garden-note">{active === 'Harvested'
      ? isDryRun == null || fillsUnavailable ? 'Harvest details unavailable.' : 'No completed sales in the available history.'
      : !celestial ? 'Open-position details unavailable.' : active === 'Planted' ? 'No positions in the planted bed.' : 'No positions above their entry and moving toward a recorded target.'}</p>}
    {picked && <div className="garden-inspect">
      <label>Inspect plot
        <select value={picked.key} onChange={e => pickPlot(e.target.value)}>
          {plots.map(plot => <option key={plot.key} value={plot.key}>Plot {plot.index + 1}{plot.harvested
            ? ' · ' + (plot.pnl == null ? 'P/L unavailable' : money(plot.pnl, quoteCurrency, true))
            : ' · ' + money(plot.entry, quoteCurrency)}</option>)}
        </select>
      </label>
      <PlotDetails plot={picked} currency={quoteCurrency} />
      <p className="garden-note">{active === 'Harvested'
        ? 'Flower size shows the magnitude of recorded P/L; warm, drooping blooms indicate losses.'
        : 'Height shows progress to the amber sell marker. Width reflects the recorded entry value.'}</p>
    </div>}
    {pages > 1 && <nav className="garden-pages" aria-label="Garden pages">
      <button type="button" disabled={page === 0} onClick={() => { setBed(active); setIndex(page - 1) }}>Previous plots</button>
      <span>{page + 1} of {pages}</span>
      <button type="button" disabled={page + 1 === pages} onClick={() => { setBed(active); setIndex(page + 1) }}>Next plots</button>
    </nav>}
  </section>
}
