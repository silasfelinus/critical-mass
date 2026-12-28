import React from 'react'
import { act, cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { renderWithToasts as render } from './renderWithToasts'
import ConfigEditor from '../src/components/ConfigEditor'

vi.mock('../src/App', () => ({ getBaseCurrency: () => 'BTC', getQuoteCurrency: () => 'USD' }))
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const setup = regime => {
  vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => ({ ok: true, json: async () => options.method ? {} : { presets: {} } })))
  const view = render(<ConfigEditor config={{ productId: 'BTC-USD', regime }} strategy="regime" />)
  fireEvent.click(screen.getByRole('button', { name: 'Advanced Configuration' }))
  return view
}
const save = async expected => {
  fireEvent.click(screen.getByRole('button', { name: /Save Configuration/ }))
  await screen.findByText('Configuration saved!')
  const [, options] = fetch.mock.calls.find(([, options]) => options?.method === 'PUT')
  expect(JSON.parse(options.body)).toEqual(expected)
}

it('preserves zero values, input identity and partial numeric drafts through unrelated edits', async () => {
  setup({ cautionScale: 0, trendScale: 0, holdbackRatio: 0, maxAssetExposure: 0,
    drawdownResetHours: 0, cycleResetHours: 0, entryOffsetBps: 0, entryOffsetUpBps: 0, entryOffsetDownBps: 0 })
  const zeroLabels = ['Caution Scale', 'Trend Scale', 'Holdback Ratio', 'Max BTC Exposure',
    'Drawdown Reset (hrs)', 'Cycle Reset (hrs)', 'Entry Offset (bps)', 'Entry Offset Up (bps)', 'Entry Offset Down (bps)']
  for (const label of zeroLabels) {
    const input = screen.getByLabelText(label)
    expect(input.value).toBe('0')
    fireEvent.blur(input)
    expect(input.value).toBe('0')
  }
  const partial = screen.getByLabelText('Base Size (USD)')
  partial.focus()
  fireEvent.change(partial, { target: { value: '0.' } })
  fireEvent.change(screen.getByLabelText('Product ID'), { target: { value: 'ETH-USD' } })
  expect(screen.getByLabelText('Base Size (USD)')).toBe(partial)
  expect(document.activeElement).toBe(partial)
  expect(partial.value).toBe('0.')
  await save({ productId: 'ETH-USD', regime: { baseSizeUsdc: 0 } })
  for (const label of zeroLabels) expect(screen.getByLabelText(label).value).toBe('0')
})

it('keeps reactive, ladder and auto-switch visibility with an edited-only payload', async () => {
  setup({ entryMode: 'reactive', ladderAutoSwitch: false })
  expect(screen.queryByLabelText('Max ATH Drop %')).toBeNull()
  expect(screen.getByLabelText('Max Spread (bps)')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Entry Mode'), { target: { value: 'ladder' } })
  expect(screen.getByLabelText('Max ATH Drop %')).toBeTruthy()
  expect(screen.queryByLabelText('Max Spread (bps)')).toBeNull()
  fireEvent.change(screen.getByLabelText('Entry Mode'), { target: { value: 'reactive' } })
  fireEvent.click(screen.getByLabelText('Auto-Switch on Vol'))
  expect(screen.getByLabelText('Auto-Switch Vol Mult')).toBeTruthy()
  expect(screen.getByLabelText('Max ATH Drop %')).toBeTruthy()
  expect(screen.getByLabelText('Max Spread (bps)')).toBeTruthy()
  await save({ regime: { ladderAutoSwitch: true } })
})

it('keeps macro, celestial and TP auto-management conditional fields and save values', async () => {
  setup({ macroEnabled: false, celestialEnabled: false, tpAutoManaged: false })
  expect(screen.queryByLabelText('Update Interval (ms)')).toBeNull()
  expect(screen.queryByLabelText('Evaluation Cycles')).toBeNull()
  expect(screen.queryByText(/Higher tiers have wider TP targets/)).toBeNull()
  fireEvent.click(screen.getByRole('switch', { name: 'Enable Macro Regime' }))
  fireEvent.click(screen.getByRole('switch', { name: 'Enable position consolidation' }))
  fireEvent.click(screen.getByRole('switch', { name: 'Enable Auto-Management' }))
  expect(screen.getByLabelText('Update Interval (ms)')).toBeTruthy()
  expect(screen.getByLabelText('Evaluation Cycles')).toBeTruthy()
  expect(screen.getByText(/Higher tiers have wider TP targets/)).toBeTruthy()
  await save({ regime: { macroEnabled: true, celestialEnabled: true, tpAutoManaged: true } })
})

it.each(['save', 'toggle'])('disables every extracted fund control while a %s is pending', async action => {
  let finish
  vi.stubGlobal('fetch', vi.fn((url, options = {}) => options.method
    ? new Promise(resolve => { finish = () => resolve({ ok: true, json: async () => ({}) }) })
    : Promise.resolve({ ok: true, json: async () => ({ presets: {} }) })))
  render(<ConfigEditor config={{ productId: 'BTC-USD', regime: { macroEnabled: true, tpAutoManaged: true, entryMode: 'ladder' } }} strategy="regime" />)
  fireEvent.click(action === 'save' ? screen.getByRole('button', { name: /Save Configuration/ }) : screen.getByRole('switch', { name: 'Dry Run' }))
  const fieldset = screen.getByLabelText('Product ID').closest('fieldset')
  expect(fieldset.disabled).toBe(true)
  const controls = [...fieldset.querySelectorAll('input, select, button')]
  expect(controls.length).toBeGreaterThan(50)
  for (const control of controls) expect(control.matches(':disabled')).toBe(true)
  await act(async () => finish())
  expect(fieldset.disabled).toBe(false)
  for (const control of controls) expect(control.matches(':disabled')).toBe(false)
})

it('reads Coinbase fee tier without saving or changing the estimate', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => ({
    ok: true,
    json: async () => String(url).endsWith('/spot-fee-tier')
      ? { pricingTier: 'Intro', makerFeeRate: 0.005, takerFeeRate: 0.009, fetchedAt: '2026-12-15T00:00:00Z' }
      : { presets: {} },
  })))
  render(<ConfigEditor config={{ productId: 'BTC-USD', regime: { feeRate: 0.001 } }} strategy="regime" />)
  fireEvent.click(screen.getByRole('button', { name: 'Check Coinbase fee tier' }))
  await screen.findByText('Taker: 0.900%')
  expect(screen.getByText('Maker: 0.500%')).toBeTruthy()
  expect(screen.getByText(/Configured estimate is below an exchange fee rate/)).toBeTruthy()
  expect(screen.getByLabelText('Fee rate per side (decimal)').value).toBe('0.001')
  expect(fetch.mock.calls.some(([, options]) => ['PUT', 'POST', 'PATCH'].includes(options?.method))).toBe(false)
})

it.each([['coinbase', undefined, '0.009'], ['gemini', undefined, '0.001'], ['coinbase', 0, '0']])(
  'shows the effective fee estimate for %s (override %s)', (exchange, feeRate, expected) => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ presets: {} }) })))
    render(<ConfigEditor config={{ productId: 'BTC-USD', regime: { feeRate } }} exchange={exchange} strategy="regime" />)
    expect(screen.getByLabelText('Fee rate per side (decimal)').value).toBe(expected)
  }
)

const pilotConfig = {
  productId: 'DOGE-USD', dryRun: true,
  regime: { depositedCapital: 100, maxUsdcDeployed: 96, maxDeploymentPercent: 80,
    baseSizeUsdc: 50, minOrderSizeUsdc: 3, feeRate: 0.001,
    fixedDeploymentLimit: 0, sizeAutoManaged: true, tpAutoManaged: true, maxDrawdownPercent: 12 },
}
const mountPilot = (props = {}) => {
  vi.stubGlobal('fetch', vi.fn(async (_url, options = {}) => ({
    ok: true, json: async () => options.method === 'PUT' ? {} : { presets: {} },
  })))
  return render(<ConfigEditor config={pilotConfig} exchange="coinbase" pair="DOGE-USD" strategy="regime" engineRunning={false} {...props} />)
}
it('stages paper settings without resetting accounting or sending an order, then saves only the diff', async () => {
  mountPilot()
  fireEvent.click(screen.getByRole('button', { name: 'Load paper pilot settings' }))
  expect(screen.getByLabelText('Base Size (USD)').value).toBe('10')
  expect(screen.getByLabelText('Fixed deployment limit (USD)').value).toBe('100')
  expect(screen.getByLabelText('Deposited Capital').value).toBe('100')
  expect(screen.getByLabelText('Max Deployed (USD)').value).toBe('96')
  expect(screen.getByLabelText('Max Drawdown %').value).toBe('12')
  expect(screen.getByRole('switch', { name: 'Dry Run' }).disabled).toBe(true)
  expect(fetch.mock.calls.some(([, o]) => ['PUT', 'PATCH', 'POST'].includes(o?.method))).toBe(false)
  await save({ regime: { baseSizeUsdc: 10, minOrderSizeUsdc: 5, feeRate: 0.009,
    fixedDeploymentLimit: 100, sizeAutoManaged: false, tpAutoManaged: false } })
  expect(fetch.mock.calls.some(([, o]) => ['PATCH', 'POST'].includes(o?.method))).toBe(false)
})

it.each([
  { engineRunning: true },
  { engineRunning: null },
  { config: { ...pilotConfig, dryRun: false } },
  { config: { ...pilotConfig, regime: { ...pilotConfig.regime, depositedCapital: 5000 } } },
])('does not stage paper settings outside the stopped $100 paper fund (%j)', props => {
  mountPilot(props)
  expect(screen.getByRole('button', { name: 'Load paper pilot settings' }).disabled).toBe(true)
})

it('reset discards staged settings and releases the dry-run toggle', () => {
  mountPilot()
  fireEvent.click(screen.getByRole('button', { name: 'Load paper pilot settings' }))
  fireEvent.click(screen.getByRole('button', { name: 'Reset', exact: true }))
  expect(screen.getByLabelText('Base Size (USD)').value).toBe('50')
  expect(screen.getByRole('switch', { name: 'Dry Run' }).disabled).toBe(false)
  expect(fetch.mock.calls.some(([, o]) => ['PUT', 'PATCH', 'POST'].includes(o?.method))).toBe(false)
})

it('shows essential controls first and keeps advanced settings collapsed with no writes', async () => {
  mountPilot()
  const toggle = screen.getByRole('button', { name: 'Advanced Configuration' })
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  const panel = document.getElementById(toggle.getAttribute('aria-controls'))
  expect(panel.hidden).toBe(true)
  expect(screen.getByLabelText('Base Size (USD)').closest('[hidden]')).toBeNull()
  expect(screen.getByLabelText('Fixed deployment limit (USD)').closest('[hidden]')).toBeNull()
  expect(screen.getByRole('button', { name: 'Check Coinbase fee tier' })).toBeTruthy()
  expect(screen.queryByRole('switch', { name: 'Enable Macro Regime' })).toBeNull()
  fireEvent.click(toggle)
  expect(panel.hidden).toBe(false)
  expect(screen.getByRole('switch', { name: 'Enable Macro Regime' })).toBeTruthy()
  fireEvent.change(screen.getByLabelText('k Factor (ATR mult)'), { target: { value: '0.9' } })
  fireEvent.click(toggle)
  expect(panel.hidden).toBe(true)
  expect(fetch.mock.calls.some(([, o]) => ['PUT', 'PATCH', 'POST'].includes(o?.method))).toBe(false)
  fireEvent.click(toggle)
  expect(screen.getByLabelText('k Factor (ATR mult)').value).toBe('0.9')
  await save({ regime: { kFactor: 0.9 } })
})


it('saves the explicit dedicated portfolio UUID without changing trading mode', async () => {
  setup({ livePilotPortfolioId: '', holdbackRatio: 0 });
  fireEvent.change(screen.getByLabelText('Dedicated live pilot portfolio UUID'), { target: { value: '11111111-1111-4111-8111-111111111111' } });
  await save({ regime: { livePilotPortfolioId: '11111111-1111-4111-8111-111111111111' } });
})
