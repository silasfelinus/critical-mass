import React from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import InvestmentGarden, { gardenBeds, sortGardenPlots } from '../src/components/InvestmentGarden'
import FundPricePair from '../src/components/FundPricePair'
import { gardenTheme, gardenZoom } from '../src/components/gardenArt.mjs'

afterEach(cleanup)

const body = { id: 'plot', tpPrice: 2, buyOrders: [
  { orderId: 'a', price: 1, assetQty: 12 },
  { orderId: 'b', price: 1.8, assetQty: 2 },
] }

test('uses distinct planted and growing beds with real recorded targets', () => {
  const result = gardenBeds({ bodies: [body] }, 1.5, [])
  expect(result.Growing[0]).toMatchObject({ key: 'plot:a', entry: 1, goal: 2, progress: .5 })
  expect(result.Planted[0]).toMatchObject({ key: 'plot:b', progress: 0 })
  expect(gardenBeds({ bodies: [body] }, null, []).Planted[0].progress).toBeNull()
  expect(gardenBeds({ bodies: [{ ...body, tpPrice: null }] }, 9, []).Planted[0].hasTarget).toBe(false)
})

test('the 3D alternative exposes planted numbers and paper harvest with realized loss', () => {
  render(<InvestmentGarden celestial={{ bodies: [body] }} currentPrice={1.5} quoteCurrency="USD" isDryRun
    dryRunFilled={[
      { orderId: 'b', side: 'buy', filledAt: Date.UTC(2026, 11, 24) },
      { orderId: 's', side: 'sell', filledAt: Date.UTC(2026, 11, 25), pnl: -1.25 },
    ]} />)
  expect(screen.getByText('Paper trading')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'List view' }))
  expect(screen.getByText('Bought: 1 USD')).toBeTruthy()
  expect(screen.getByText('Sell target: 2 USD')).toBeTruthy()
  expect(screen.getByText('50% to target')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Planted 1' }))
  expect(screen.getByText('Bought: 1.8 USD')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Harvested 1' }))
  expect(screen.getByText('Realized P/L')).toBeTruthy()
  expect(screen.getByText('-1.25 USD', { selector: 'dd' })).toBeTruthy()
})

test('does not infer purchase history or P/L for an unpaired sale', () => {
  render(<InvestmentGarden celestial={{ bodies: [] }} isDryRun
    dryRunFilled={[{ orderId: 's', side: 'sell', type: 'body_tp', filledAt: Date.UTC(2026, 11, 25) }]} />)
  expect(screen.getByRole('option', { name: /P\/L unavailable/ })).toBeTruthy()
  expect(screen.getAllByText('Unavailable').length).toBe(2)
})

test('can inspect planted records beyond the first twelve, and returns to page one on bed change', () => {
  const more = { ...body, buyOrders: Array.from({ length: 15 }, (_, i) => ({ orderId: i + 1, price: 2 - i * .01, assetQty: 2 })) }
  render(<InvestmentGarden celestial={{ bodies: [more] }} currentPrice={1} quoteCurrency="USD" />)
  expect(within(screen.getByLabelText('Inspect plot')).getAllByRole('option')).toHaveLength(12)
  fireEvent.click(screen.getByRole('button', { name: 'Next plots' }))
  expect(within(screen.getByLabelText('Inspect plot')).getAllByRole('option')).toHaveLength(3)
  expect(screen.getByText('Bought: 1.88 USD')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Inspect plot'), { target: { value: 'plot:15' } })
  expect(screen.getByText('Bought: 1.86 USD')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Growing 0' }))
  fireEvent.click(screen.getByRole('button', { name: 'Planted 15' }))
  expect(within(screen.getByLabelText('Inspect plot')).getAllByRole('option')).toHaveLength(12)
})

test('headline uses the server-reported average, and never substitutes a fake zero', () => {
  const view = render(<FundPricePair asset="DOGE" price={.04721} average={.04741} quote="USD" />)
  expect(screen.getByText('$0.04721')).toBeTruthy()
  expect(screen.getByText('$0.04741')).toBeTruthy()
  view.rerender(<FundPricePair asset="DOGE" price={.04721} average={0} quote="USD" />)
  expect(screen.getByText('Unavailable')).toBeTruthy()
})

test('consolidated positions use authoritative open basis and one shared covering order', () => {
  const consolidated = { ...body, tier: 'black_hole', costBasis: 10, assetQty: 5, avgPrice: 2, tpPrice: 3, tpOrderId: 'sell-one', buyOrders: [
    { orderId: 'a', price: 1, assetQty: 12, sizeUsdc: 12 },
    { orderId: 'b', price: 2, assetQty: 2, sizeUsdc: 4 },
  ] }
  const groups = gardenBeds({ bodies: [consolidated] }, 1.5, [])
  expect(groups.Positions).toHaveLength(1)
  expect(groups.Positions[0]).toMatchObject({ capital: 10, qty: 5, tier: 9, purchaseCount: 2, coveringOrder: true, health: -.25, progress: 0 })
  expect([...groups.Planted, ...groups.Growing].map(p => p.capital).sort((a,b) => a-b)).toEqual([4, 12])
  render(<InvestmentGarden celestial={{ bodies: [consolidated] }} currentPrice={1.5} quoteCurrency="USD" isDryRun={false} />)
  expect(screen.getByRole('button', { name: 'Positions 1' }).getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByText('Open cost basis: 10 USD')).toBeTruthy()
  expect(screen.getByText('2 recorded purchases · one recorded covering sell order')).toBeTruthy()
  expect(screen.getByText('Inspect original purchases (2)')).toBeTruthy()
})

test('arranges by independent age, growth, invested size and health without mutating or sorting unknown values first', () => {
  const plots = [
    { key: 'a', index: 0, when: 200, progress: .2, capital: 10, health: -.2 },
    { key: 'b', index: 1, when: 100, progress: .1, capital: 90, health: .05 },
    { key: 'c', index: 2, when: null, progress: null, capital: null, health: null },
  ]
  const keys = sort => sortGardenPlots(plots, sort).map(p => p.key)
  expect(keys('planted')).toEqual(['b', 'a', 'c'])
  expect(keys('growth')).toEqual(['a', 'b', 'c'])
  expect(keys('size')).toEqual(['b', 'a', 'c'])
  expect(keys('health')).toEqual(['b', 'a', 'c'])
  expect(plots.map(p => p.key)).toEqual(['a', 'b', 'c'])
})

test('selecting arrangement changes the inspection order without touching trading', () => {
  const more = { ...body, buyOrders: [
    { orderId: 'a', price: 1, assetQty: 2, sizeUsdc: 2, filledAt: 200 },
    { orderId: 'b', price: 1.1, assetQty: 10, sizeUsdc: 11, filledAt: 100 },
  ] }
  render(<InvestmentGarden celestial={{ bodies: [more] }} currentPrice={1.5} quoteCurrency="USD" />)
  expect(screen.getByLabelText('Inspect plot').value).toBe('plot:a')
  fireEvent.change(screen.getByLabelText('Arrange plots'), { target: { value: 'size' } })
  expect(screen.getByLabelText('Inspect plot').value).toBe('plot:b')
})

test('unknown execution mode never displays either paper or live harvests', () => {
  const paper = [{ orderId: 'paper-sell', side: 'sell', filledAt: Date.UTC(2026, 11, 25), pnl: 123 }]
  const live = [{ orderId: 'live-sell', side: 'sell', filledAt: Date.UTC(2026, 11, 25), bodyPnl: 456 }]
  render(<InvestmentGarden celestial={{ bodies: [] }} dryRunFilled={paper} liveFills={live} />)
  fireEvent.click(screen.getByRole('button', { name: 'Harvested 0' }))
  expect(screen.getByText('Harvest details unavailable.')).toBeTruthy()
})

test('currency themes have distinct species without changing financial data', () => {
  expect(gardenTheme('btc').name).toBe('Golden Grove')
  expect(gardenTheme('DOGE').name).toBe('Coral Bloom Garden')
  expect(gardenTheme('BTC').crystal).toBe(true)
  expect(gardenTheme('DOGE').crystal).toBe(false)
  expect(gardenTheme('ETH').colors).not.toEqual(gardenTheme('SOL').colors)
  expect(gardenTheme('unknown')).toEqual(gardenTheme(undefined))
  expect(gardenTheme('__proto__').name).toBe('Alien Conservatory')
  expect(gardenZoom(.1)).toBe(.75)
  expect(gardenZoom(4)).toBe(2.5)
  render(<InvestmentGarden asset="DOGE" celestial={{ bodies: [body] }} currentPrice={1.5} quoteCurrency="USD" />)
  expect(screen.getByText('Coral Bloom Garden · DOGE')).toBeTruthy()
  expect(screen.getByText('Bought: 1 USD')).toBeTruthy()
})

test('harvest arrangement supports sale date and realized P/L, nulls last', () => {
  const plots = [
    { index: 0, key: 'loss', when: 100, pnl: -2 },
    { index: 1, key: 'gain', when: 200, pnl: 3 },
    { index: 2, key: 'missing', when: null, pnl: null },
  ]
  expect(sortGardenPlots(plots, 'harvest-date').map(p => p.key)).toEqual(['gain', 'loss', 'missing'])
  expect(sortGardenPlots(plots, 'harvest-pnl').map(p => p.key)).toEqual(['gain', 'loss', 'missing'])
  expect(sortGardenPlots(plots, 'planted').map(p => p.key)).toEqual(['loss', 'gain', 'missing'])
})
