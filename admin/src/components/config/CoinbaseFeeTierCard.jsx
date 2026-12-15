import { useState } from 'react'
import { SectionCard } from './ConfigFormControls'
import Button from '../ui/Button'
import { apiGet } from '../../utils/apiClient'
import { COINBASE_DEFAULT_FEE_RATE_PER_SIDE } from '../../../../shared/fee-defaults.mjs'

const percent = rate => `${(rate * 100).toFixed(3)}%`
const validRate = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 0.1

export default function CoinbaseFeeTierCard({ configuredFeeRate }) {
  const [tier, setTier] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const estimate = configuredFeeRate ?? COINBASE_DEFAULT_FEE_RATE_PER_SIDE
  const refresh = async () => {
    setBusy(true)
    setTier(null)
    setError(null)
    try {
      const result = await apiGet('/api/coinbase/spot-fee-tier')
      if (!result.ok || !validRate(result.data?.makerFeeRate) || !validRate(result.data?.takerFeeRate)) {
        setError('Coinbase fee tier unavailable. The configured estimate is unchanged.')
        return
      }
      setTier(result.data)
    } catch {
      setError('Coinbase fee tier unavailable. The configured estimate is unchanged.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SectionCard title="Coinbase spot fees">
      <div className="text-xs text-gray-400">Configured estimate per side: {percent(estimate)}</div>
      <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={refresh}>
        {busy ? 'Checking Coinbase…' : 'Check Coinbase fee tier'}
      </Button>
      {error && <p role="alert" className="text-xs text-yellow-400">{error}</p>}
      {tier && (
        <div className="space-y-1 mt-2 text-xs">
          {tier.pricingTier && <div>Tier: {tier.pricingTier}</div>}
          <div>Maker: {percent(tier.makerFeeRate)}</div>
          <div>Taker: {percent(tier.takerFeeRate)}</div>
          <div className="text-gray-400">Fetched: {tier.fetchedAt}</div>
          {estimate < Math.max(tier.makerFeeRate, tier.takerFeeRate) &&
            <p role="alert" className="text-yellow-400">Configured estimate is below an exchange fee rate. Review the fee setting before live trading.</p>}
          {tier.costPlusCommission && <p role="alert" className="text-yellow-400">Cost-plus pricing reported; these rates may not cover all charges.</p>}
        </div>
      )}
      <div className="mt-2 text-xs text-gray-400">Read-only account lookup. It does not save settings or change orders. Actual execution fees may differ.</div>
    </SectionCard>
  )
}
