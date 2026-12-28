import React from 'react'
import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import InvestmentGarden from '../src/components/InvestmentGarden'

test('shows a planted purchase, sell goal and paper harvest with realized loss', () => {
  render(<InvestmentGarden celestial={{ bodies: [{ id: 'plot', tpPrice: 2, buyOrders: [{ orderId: 'a', price: 1, assetQty: 12 }] }] }}
    currentPrice={1.5} quoteCurrency="USD" isDryRun
    dryRunFilled={[
      { orderId: 'b', side: 'buy', filledAt: Date.UTC(2026, 11, 24) },
      { orderId: 's', side: 'sell', filledAt: Date.UTC(2026, 11, 25), pnl: -1.25 },
    ]} />)
  expect(screen.getByText('Paper trading')).toBeTruthy()
  expect(screen.getByText('Bought: 1 USD')).toBeTruthy()
  expect(screen.getByText('Sell target: 2 USD')).toBeTruthy()
  expect(screen.getByText('50% to target')).toBeTruthy()
  expect(screen.getByText(/Loss: -1.25 USD/)).toBeTruthy()
  expect(screen.getByText('Realized P/L:')).toBeTruthy()
})

test('does not infer purchase history or P/L for an unpaired sale', () => {
  render(<InvestmentGarden celestial={{ bodies: [] }} isDryRun
    dryRunFilled={[{ orderId: 's', side: 'sell', type: 'body_tp', filledAt: Date.UTC(2026, 11, 25) }]} />)
  expect(screen.getByText(/P\/L unavailable/)).toBeTruthy()
  expect(screen.getAllByText('Unavailable').length).toBe(2)
})
