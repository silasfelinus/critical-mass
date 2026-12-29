// Synthetic-only: no gateway, exchange, operator configuration, or credentials.
import React, { StrictMode, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import FundPricePair from '../src/components/FundPricePair'
import InvestmentGarden from '../src/components/InvestmentGarden'
import { TIERS } from '../../shared/celestial-tiers.mjs'
import '../src/index.css'

const drawCounts = new WeakMap()
for (const Context of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
  if (!Context) continue
  for (const method of ['drawArrays', 'drawElements']) {
    const original = Context.prototype[method]
    Context.prototype[method] = function (...args) {
      drawCounts.set(this.canvas, (drawCounts.get(this.canvas) || 0) + 1)
      return original.apply(this, args)
    }
  }
}
window.__gardenDraws = () => drawCounts.get(document.querySelector('.garden-viewport canvas')) || 0

const now = Date.UTC(2026, 0, 1)
const price = .04721
const average = .04741
const bodies = Array.from({ length: 13 }, (_, i) => {
  const entry = .041 + i * .001
  const qty = (i + 1) * 100
  return {
    id: 'fixture-' + i, tier: TIERS[i % TIERS.length].name,
    createdAt: now + i * 60000, avgPrice: entry, assetQty: qty,
    costBasis: entry * qty, tpPrice: entry + .01, tpOrderId: 'fixture-target-' + i,
    buyOrders: [
      { orderId: 'fixture-buy-' + i, price: entry, assetQty: qty, sizeUsdc: entry * qty, filledAt: now + i * 60000 },
    ],
  }
})
const paper = [
  { orderId: 'fixture-paper-buy', side: 'buy', filledAt: now },
  { orderId: 'fixture-paper-sale', side: 'sell', filledAt: now + 60000, pnl: -1.25 },
]
const live = [
  { orderId: 'fixture-live-sale', side: 'sell', timestamp: now, bodyPnl: 999 },
]

function Fixture() {
  const [asset, setAsset] = useState('DOGE')
  const [snapshot, setSnapshot] = useState({ bodies })
  const factor = asset === 'BTC' ? 1e6 : 1
  const displaySnapshot = useMemo(() => factor === 1 ? snapshot : ({
    bodies: snapshot.bodies.map(b => ({
      ...b, avgPrice: b.avgPrice * factor, tpPrice: b.tpPrice * factor, assetQty: b.assetQty / factor,
      buyOrders: b.buyOrders.map(buy => ({ ...buy, price: buy.price * factor, assetQty: buy.assetQty / factor })),
    })),
  }), [snapshot, factor])
  return <main style={{ maxWidth: 1200, padding: 12, margin: 'auto' }}>
    <FundPricePair asset={asset} price={price * factor} average={average * factor} quote="USD" />
    <InvestmentGarden asset={asset} celestial={displaySnapshot} currentPrice={price * factor} quoteCurrency="USD"
      isDryRun dryRunFilled={paper} liveFills={live} />
    <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
      <button id="change-species" onClick={() => setAsset('BTC')}>Change species</button>
      <button id="refresh-snapshot" onClick={() => setSnapshot({ bodies: bodies.map(b => ({ ...b })) })}>Refresh identical snapshot</button>
    </div>
  </main>
}

const root = createRoot(document.getElementById('root'))
root.render(<StrictMode><Fixture /></StrictMode>)
window.__gardenUnmount = () => root.unmount()
