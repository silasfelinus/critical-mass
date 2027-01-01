import React, { useId, useState } from 'react'
import Button from '../ui/Button'
import { previewGardenExpansion } from '../../utils/gardenExpansion.mjs'

export default function GardenExpansionReview({ config, quoteCurrency, isDryRun, pendingOrdersList }) {
  const id = useId()
  const [amount, setAmount] = useState('')
  const [acknowledged, setAcknowledged] = useState(false)
  const [reviewed, setReviewed] = useState(false)
  const preview = previewGardenExpansion(config, amount)
  const quote = quoteCurrency || 'quote currency'
  const format = n => typeof n === 'number' && Number.isFinite(n) ?
    n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + quote : 'Unavailable'
  return (
    <details className="rounded-lg border border-emerald-700 bg-gray-800/60">
      <summary className="min-h-11 cursor-pointer px-4 py-3 font-medium text-emerald-300">Expand Garden</summary>
      <div className="space-y-3 px-4 pb-4 text-sm text-gray-200">
        <p className="font-semibold text-yellow-300">Review only — no capital or order changes</p>
        <p>The verified portfolio binding prevents capital increases through ordinary Config edits. A separate authorization workflow is required.</p>
        <div className="grid grid-cols-2 gap-2">
          <div>Recorded principal <strong className="block">{format(config?.depositedCapital)}</strong></div>
          <div>Fixed deployment ceiling <strong className="block">{format(config?.fixedDeploymentLimit)}</strong></div>
          <div>Dashboard pending orders <strong className="block">{Array.isArray(pendingOrdersList) ? pendingOrdersList.length : 'Unavailable'}</strong></div>
          <div>Verified available {quote} <strong className="block">Not verified</strong></div>
        </div>
        <label className="block" htmlFor={id}>Additional capital to review ({quote})</label>
        <input id={id} type="text" inputMode="decimal" value={amount}
          onChange={e => { setAmount(e.target.value); setAcknowledged(false); setReviewed(false) }}
          className="min-h-11 w-full rounded bg-gray-900 border border-gray-500 px-3 focus:outline focus:outline-2 focus:outline-emerald-400" />
        {amount && !preview.ok && <p role="alert" className="text-yellow-300">{preview.error}</p>}
        {preview.ok && <div className="grid grid-cols-2 gap-2">
          <div>Illustrative new principal <strong className="block">{format(preview.proposedPrincipal)}</strong></div>
          <div>Illustrative ceiling (+ same amount) <strong className="block">{format(preview.proposedCeiling)}</strong></div>
        </div>}
        <p>Before authorization: stop and reconcile the live fund, verify portfolio permissions, outstanding commitments and fee-inclusive available {quote}. This screen does not perform those checks.</p>
        {isDryRun && <p>Paper mode: this is not evidence of live funds.</p>}
        <label className="flex items-start gap-2">
          <input type="checkbox" checked={acknowledged} onChange={e => { setAcknowledged(e.target.checked); setReviewed(false) }} />
          I understand this is a local review, not approval to trade or increase capital.
        </label>
        <Button variant="secondary" disabled={!preview.ok || !acknowledged} onClick={() => setReviewed(true)}>Complete review</Button>
        {reviewed && preview.ok && acknowledged && <p role="status">Review complete. No settings were saved. Authorization is not available yet.</p>}
      </div>
    </details>
  )
}
