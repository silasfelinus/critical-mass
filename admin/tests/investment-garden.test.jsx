import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import InvestmentGarden, { gardenBeds } from '../src/components/InvestmentGarden'
import FundPricePair from '../src/components/FundPricePair'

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
  expect(screen.getAllByRole('option')).toHaveLength(12)
  fireEvent.click(screen.getByRole('button', { name: 'Next plots' }))
  expect(screen.getAllByRole('option')).toHaveLength(3)
  expect(screen.getByText('Bought: 1.88 USD')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Inspect plot'), { target: { value: 'plot:15' } })
  expect(screen.getByText('Bought: 1.86 USD')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Growing 0' }))
  fireEvent.click(screen.getByRole('button', { name: 'Planted 15' }))
  expect(screen.getAllByRole('option')).toHaveLength(12)
})

test('headline uses the server-reported average, and never substitutes a fake zero', () => {
  const view = render(<FundPricePair asset="DOGE" price={.04721} average={.04741} quote="USD" />)
  expect(screen.getByText('$0.04721')).toBeTruthy()
  expect(screen.getByText('$0.04741')).toBeTruthy()
  view.rerender(<FundPricePair asset="DOGE" price={.04721} average={0} quote="USD" />)
  expect(screen.getByText('Unavailable')).toBeTruthy()
})
