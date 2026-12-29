import React, { lazy, Suspense, useMemo, useState } from 'react'
import { deriveDryRunFillGroups, deriveRegimeFillGroups } from '../utils/regimeFillGroups.mjs'
import { formatTimestamp } from './regime/regimeFormat'
import { TIERS } from '../../../shared/celestial-tiers.mjs'
import { gardenTheme } from './gardenArt.mjs'
import './investmentGarden.css'

const Scene = lazy(() => import('./AlienGardenScene'))
const EMPTY = []
const PAGE = 12
const beds = ['Positions', 'Planted', 'Growing', 'Harvested']
const harvestOptions = [['recorded', 'Recorded order'], ['harvest-date', 'Sold · newest first'], ['planted', 'Sold · oldest first'], ['harvest-pnl', 'Realized P/L · highest first']]
const sortOptions = [['recorded', 'Recorded order'], ['planted', 'Planted · oldest first'], ['growth', 'Grown · highest first'], ['size', 'Size · largest first'], ['health', 'Health · highest first']]
const tierNumber = tier => { const idx = TIERS.findIndex(t => t.name === tier); return idx < 0 ? null : idx + 1 }
const timestamp = value => { if (value == null) return null; const n = typeof value === 'number' ? value : Date.parse(value); return Number.isFinite(n) ? n : null }
const compare = (a, b, direction = 1) => a == null ? (b == null ? 0 : 1) : b == null ? -1 : direction * (a - b)
export function sortGardenPlots(plots, sort) {
  const fields = { planted: ['when', 1], growth: ['progress', -1], size: ['capital', -1], health: ['health', -1], 'harvest-date': ['when', -1], 'harvest-pnl': ['pnl', -1] }
  const rule = fields[sort]
  if (!rule) return plots
  const [field, direction] = rule
  return [...plots].sort((a, b) => compare(field === 'when' ? timestamp(a.when) : a[field], field === 'when' ? timestamp(b.when) : b[field], direction) || a.index - b.index)
}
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
  const groups = { Positions: [], Planted: [], Growing: [], Harvested: [] }
  const price = number(currentPrice)
  for (const [bodyIndex, body] of (celestial?.bodies || []).entries()) {
    const buys = body.buyOrders?.filter(buy => number(buy.assetQty) > 0 && number(buy.price) > 0) || []
    const currentCapital = number(body.costBasis)
    const bodyQty = number(body.assetQty)
    const average = number(body.avgPrice)
    const parent = { bodyId: body.id, tier: tierNumber(body.tier), parentPalette: paletteFor(body.id), purchaseCount: buys.length, positionNumber: bodyIndex + 1, coveringOrder: Boolean(body.tpOrderId), bodyQty, currentCapital, average }
    if (bodyQty > 0) {
      const goal = number(body.tpPrice)
      groups.Positions.push({ ...parent, key: body.id, entry: average, qty: bodyQty, capital: currentCapital, goal, hasTarget: goal > 0,
        when: body.createdAt, grouped: true, position: true, purchases: buys, palette: parent.parentPalette,
        health: average > 0 && price > 0 ? price / average - 1 : null,
        progress: average > 0 && goal > average && price > 0 ? Math.min(1, Math.max(0, (price - average) / (goal - average))) : null,
        size: currentCapital != null && currentCapital >= 0 ? Math.min(1, Math.log1p(currentCapital) / 6) : null })
    }
    const entries = buys.length ? buys.map((buy, i) => ({
      key: body.id + ':' + (buy.orderId || i), entry: number(buy.price), qty: number(buy.assetQty), when: buy.filledAt, capital: number(buy.sizeUsdc),
    })) : number(body.assetQty) > 0 ? [{
      key: body.id, entry: number(body.avgPrice), qty: number(body.assetQty), when: body.createdAt, grouped: true, capital: currentCapital,
    }] : []
    for (const plot of entries) {
      Object.assign(plot, parent)
      plot.goal = number(body.tpPrice)
      plot.hasTarget = plot.goal > 0
      plot.progress = plot.entry > 0 && plot.goal > plot.entry && price > 0
        ? Math.min(1, Math.max(0, (price - plot.entry) / (plot.goal - plot.entry))) : null
      plot.palette = parent.parentPalette
      plot.health = plot.entry > 0 && price > 0 ? price / plot.entry - 1 : null
      plot.size = plot.capital != null && plot.capital >= 0 ? Math.min(1, Math.log1p(plot.capital) / 6) : null
      groups[plot.progress > 0 ? 'Growing' : 'Planted'].push(plot)
    }
  }
  for (const { key, sell, buys } of harvests) {
    const pnl = number(sell.pnl ?? sell.bodyPnl ?? sell.satellitePnl)
    groups.Harvested.push({ key, sell, buys, pnl, when: time(sell), harvested: true, palette: paletteFor(key),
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
    <span>{plot.position || plot.grouped ? 'Open cost basis' : 'Original purchase cost'}: {money(plot.capital, currency)}</span>
    <span>Price vs. cost: {plot.health == null ? 'Unavailable' : (plot.health * 100).toFixed(2) + '%'}</span>
    <span>Position {plot.positionNumber} · tier: {plot.tier ?? 'Unavailable'}{plot.tier != null ? '/9' : ''}</span>
    {plot.position && <span>Quantity held: {money(plot.qty, '')}</span>}
    <span>{plot.purchaseCount} recorded purchases · {plot.coveringOrder ? 'one recorded covering sell order' : 'no covering sell order recorded'}</span>
    {!plot.position && !plot.grouped && <span>Purchase record, not an independent open position or sell order. Shared position target.</span>}
    {plot.position && plot.purchases.length > 0 && <details className="garden-purchases"><summary>Inspect original purchases ({plot.purchases.length})</summary>
      <ul>{plot.purchases.map((buy, i) => <li key={buy.orderId || i}>{date(buy.filledAt)} · {money(buy.price, currency)} entry · {money(buy.sizeUsdc, currency)} original cost</li>)}</ul>
    </details>}
  </div>
  return <dl className="garden-record">
    <div><dt>Purchased</dt><dd>{plot.buys.length ? plot.buys.map(buy => date(time(buy))).join('; ') : 'Unavailable'}</dd></div>
    <div><dt>Sold</dt><dd>{date(time(plot.sell))}</dd></div>
    <div><dt>Realized P/L</dt><dd>{money(plot.pnl, currency, true)}</dd></div>
  </dl>
}

export default function InvestmentGarden({
  celestial, currentPrice, quoteCurrency, asset, isDryRun, liveFills = EMPTY, dryRunFilled = EMPTY, fillsUnavailable = false,
}) {
  const [bed, setBed] = useState(null)
  const [index, setIndex] = useState(0)
  const [key, setKey] = useState(null)
  const [view, setView] = useState('3d')
  const [sort, setSort] = useState('recorded')
  const [harvestSort, setHarvestSort] = useState('recorded')
  const theme = gardenTheme(asset)
  const harvests = useMemo(() => (isDryRun === true ? deriveDryRunFillGroups(dryRunFilled) :
    isDryRun === false ? deriveRegimeFillGroups(liveFills) : { sellGroups: EMPTY }).sellGroups,
  [isDryRun, liveFills, dryRunFilled])
  const groups = useMemo(() => gardenBeds(celestial, currentPrice, harvests), [celestial, currentPrice, harvests])
  const active = bed ?? (groups.Positions.length ? 'Positions' : groups.Growing.length ? 'Growing' : groups.Planted.length ? 'Planted' : groups.Harvested.length ? 'Harvested' : 'Planted')
  const pages = Math.max(1, Math.ceil(groups[active].length / PAGE))
  const page = Math.min(index, pages - 1)
  const plots = useMemo(() => sortGardenPlots(groups[active], active === 'Harvested' ? harvestSort : sort).slice(page * PAGE, (page + 1) * PAGE), [groups, active, page, sort, harvestSort])
  const picked = plots.find(plot => plot.key === key) ?? plots[0]
  const chooseBed = name => { setBed(name); setIndex(0); setKey(null) }
  const pickPlot = value => { setBed(active); setKey(value) }

  return <section aria-label="Investment garden" className="alien-garden" style={{ '--garden-accent': '#' + theme.accent.toString(16).padStart(6, '0'), '--garden-ground': '#' + theme.floor.toString(16).padStart(6, '0') }}>
    <header className="garden-heading">
      <div><p className="garden-kicker">{theme.name}{asset ? ' · ' + asset : ''}</p><h3>Investment Garden</h3></div>
      <div className="garden-mode">{isDryRun === true ? 'Paper trading' : isDryRun === false ? 'Live trading' : 'Mode unavailable'}</div>
    </header>
    <div className="garden-controls">
      <div role="group" aria-label="Garden beds">{beds.map(name =>
        <button type="button" key={name} aria-pressed={active === name} onClick={() => chooseBed(name)}>{name} <span>{groups[name].length}</span></button>
      )}</div>
      <label className="garden-sort">Arrange <select aria-label="Arrange plots" value={active === 'Harvested' ? harvestSort : sort} onChange={e => { (active === 'Harvested' ? setHarvestSort : setSort)(e.target.value); setIndex(0); setKey(null) }}>{(active === 'Harvested' ? harvestOptions : sortOptions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <button type="button" className="garden-view" onClick={() => setView(view === '3d' ? 'list' : '3d')}>{view === '3d' ? 'List view' : '3D view'}</button>
    </div>
    {active === 'Harvested' && fillsUnavailable && <p role="status" className="garden-note">Unable to refresh live fills. Previously loaded records may be stale.</p>}
    {view === '3d' && <Suspense fallback={<div className="garden-viewport" aria-hidden="true" />}>
      <Scene asset={asset} plots={plots} picked={picked?.key} onPick={pickPlot} />
    </Suspense>}
    {!picked && <p className="garden-note">{active === 'Harvested'
      ? isDryRun == null || fillsUnavailable ? 'Harvest details unavailable.' : 'No completed sales in the available history.'
      : !celestial ? 'Open-position details unavailable.' : active === 'Positions' ? 'No open positions in the available snapshot.' : active === 'Planted' ? 'No purchases in the planted bed.' : 'No positions above their entry and moving toward a recorded target.'}</p>}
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
        : active === 'Positions' ? 'Each plot is one open position. Plot area reflects cost basis, height tracks the recorded target, branching shows tier, and up to 24 root gems represent original purchases (all records are in the inspector).' : 'Purchase records show original cost and acquisition date. The position number identifies the shared position; these are not separate sell orders.'}</p>
    </div>}
    {pages > 1 && <nav className="garden-pages" aria-label="Garden pages">
      <button type="button" disabled={page === 0} onClick={() => { setBed(active); setIndex(page - 1) }}>Previous plots</button>
      <span>{page + 1} of {pages}</span>
      <button type="button" disabled={page + 1 === pages} onClick={() => { setBed(active); setIndex(page + 1) }}>Next plots</button>
    </nav>}
  </section>
}
