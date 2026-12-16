import React from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import AddFundModal from '../src/components/AddFundModal'
import dogePilot from '../../docs/doge-pilot-fund.example.json'

// Match the existing modal tests: jsdom has no native dialog modality.
HTMLDialogElement.prototype.showModal = function () { this.open = true }
HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')) }

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('prepares an exact stopped paper pilot without sending anything until Create Fund', async () => {
  const onCreated = vi.fn()
  const onClose = vi.fn()
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ success: true }) })))
  render(<AddFundModal open exchanges={[{ name: 'gemini', pair: 'BTCUSD' }, { name: 'coinbase', pair: 'BTC-USDC' }]} onCreated={onCreated} onClose={onClose} />)
  fireEvent.click(screen.getByRole('button', { name: 'Prepare $100 DOGE paper pilot' }))
  expect(fetch).not.toHaveBeenCalled()
  expect(screen.getByLabelText('Exchange').value).toBe('coinbase')
  expect(screen.getByLabelText('Pair').value).toBe('DOGE-USD')
  expect(screen.getByLabelText(/Initial Capital/).value).toBe('100')
  expect(screen.getByLabelText(/Start in dry-run/).checked).toBe(true)
  for (const field of ['Exchange', 'Pair', /Initial Capital/, /Start in dry-run/]) expect(screen.getByLabelText(field).disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Create Fund' }))
  await waitFor(() => expect(onCreated).toHaveBeenCalledWith({ exchange: 'coinbase', pair: 'DOGE-USD' }))
  expect(fetch).toHaveBeenCalledTimes(1)
  const [url, options] = fetch.mock.calls[0]
  expect(url).toBe('/api/coinbase/funds')
  expect(options.method).toBe('POST')
  expect(JSON.parse(options.body)).toEqual(dogePilot)
  expect(JSON.parse(options.body).regime.fixedDeploymentLimit).toBe(100)
  await waitFor(() => expect(onClose).toHaveBeenCalled())
})

it('does not offer duplicate pilot creation for an existing DOGE fund', () => {
  render(<AddFundModal open exchanges={[{ name: 'coinbase', pair: 'DOGE-USD' }]} />)
  expect(screen.queryByRole('button', { name: 'Prepare $100 DOGE paper pilot' })).toBeNull()
  expect(screen.getByText(/DOGE-USD fund already exists/)).toBeTruthy()
})

it('switches back to editable custom fields without submitting', () => {
  vi.stubGlobal('fetch', vi.fn())
  render(<AddFundModal open exchanges={[{ name: 'coinbase', pair: 'BTC-USDC' }]} />)
  fireEvent.click(screen.getByRole('button', { name: 'Prepare $100 DOGE paper pilot' }))
  fireEvent.click(screen.getByRole('button', { name: 'Use custom settings' }))
  expect(screen.getByLabelText('Pair').disabled).toBe(false)
  expect(screen.getByLabelText(/Start in dry-run/).disabled).toBe(false)
  expect(fetch).not.toHaveBeenCalled()
})
