import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import GardenExpansionReview from '../src/components/regime/GardenExpansionReview'

afterEach(cleanup)

test('review has no authorization, requires acknowledgment, and invalidates confirmation after edits', () => {
  render(<GardenExpansionReview config={{ depositedCapital: 100, fixedDeploymentLimit: 80 }}
    quoteCurrency="USD" isDryRun={false} pendingOrdersList={[]} />)
  fireEvent.click(screen.getByText('Expand Garden'))
  const amount = screen.getByLabelText('Additional capital to review (USD)')
  const complete = screen.getByRole('button', { name: 'Complete review' })
  expect(complete.disabled).toBe(true)
  expect(screen.getByText('Not verified')).toBeTruthy()
  fireEvent.change(amount, { target: { value: '25.50' } })
  expect(screen.getByText('125.50 USD')).toBeTruthy()
  expect(screen.getByText('105.50 USD')).toBeTruthy()
  expect(complete.disabled).toBe(true)
  fireEvent.click(screen.getByRole('checkbox'))
  expect(complete.disabled).toBe(false)
  fireEvent.click(complete)
  expect(screen.getByRole('status').textContent).toContain('No settings were saved')
  fireEvent.change(amount, { target: { value: '0' } })
  expect(screen.queryByRole('status')).toBeNull()
  expect(screen.getByRole('alert')).toBeTruthy()
  expect(complete.disabled).toBe(true)
})
