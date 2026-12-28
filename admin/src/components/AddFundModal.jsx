import Button from './ui/Button'
import { useState } from 'react'
import ModalDialog from './ModalDialog'
import { apiPost } from '../utils/apiClient'
import dogePilot from '../../../docs/doge-pilot-fund.example.json'

/**
 * AddFundModal — create a new (exchange, pair) fund.
 *
 * The modal lets the operator pick an exchange that has API keys configured,
 * type a pair, set an initial allocation, and choose dry-run mode. The new
 * fund is created via POST /api/:exchange/funds and remains stopped until the
 * operator presses Start from the fund header.
 */

const coinbaseFormat = {
  placeholder: 'BTC-USDC',
  defaultPair: 'BTC-USDC',
  hint: 'Coinbase format: BASE-QUOTE (e.g. DOGE-USD).',
}

const formatPair = (value) => value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').replace(/_/g, '-')

// Mounted only while open (ModalDialog's mount-once contract), so every open
// starts from fresh initial state — no reset-on-open effect needed.
function AddFundDialog({ onClose, onCreated, exchanges = [] }) {
  const exchange = 'coinbase'
  const [pair, setPair] = useState(coinbaseFormat.defaultPair)
  const [totalAllocation, setTotalAllocation] = useState('5000')
  const [dryRun, setDryRun] = useState(true)
  const [pilotSelected, setPilotSelected] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)

  const fmt = coinbaseFormat
  const pilotExists = exchanges.some(e => e.name === 'coinbase' && (e.pair === dogePilot.pair || e.productId === dogePilot.productId))
  const pilotAvailable = !pilotExists
  const choosePilot = () => {
    setPair(dogePilot.pair)
    setTotalAllocation(String(dogePilot.totalAllocation))
    setDryRun(true)
    setPilotSelected(true)
    setError(null)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError(null)

    const trimmedPair = pair.trim()
    if (!trimmedPair) {
      setError('Pair is required')
      return
    }
    // Light client-side format validation matching the server regex
    if (!/^[A-Z0-9]{2,8}([-_][A-Z0-9]{2,8})?$/.test(trimmedPair)) {
      setError(`Invalid pair format: ${trimmedPair}. Expected ${fmt.placeholder} for ${exchange}.`)
      return
    }
    const allocation = parseFloat(totalAllocation)
    if (isNaN(allocation) || allocation <= 0) {
      setError('Total allocation must be a positive number')
      return
    }

    setSubmitting(true)
    try {
      // Keep the exact same disabled paper-pilot request as the documented example.
      // The server creates every fund stopped; this path never activates live mode.
      const payload = pilotSelected ? dogePilot : {
        pair: trimmedPair,
        productId: trimmedPair,
        totalAllocation: allocation,
        dryRun,
      }
      const res = await apiPost(`/api/${exchange}/funds`, payload)
      if (!res.ok) {
        setError(res.error)
        setSubmitting(false)
        return
      }
      // The fund exists now. Whatever the follow-up refresh does, close the
      // modal so the operator is not invited to create it a second time.
      try {
        await onCreated?.({ exchange, pair: trimmedPair })
      } catch (err) {
        console.error('Add fund follow-up failed:', err)
      } finally {
        onClose?.()
      }
    } catch (err) {
      setError(err.message || 'Network error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <ModalDialog onClose={onClose} labelledBy="add-fund-title" describedBy="add-fund-description" dismissible={!submitting}>
      <h2 id="add-fund-title" className="text-lg font-bold text-white mb-4">Add Fund</h2>
      <p id="add-fund-description" className="text-sm text-gray-400 mb-4">
        Create a new Coinbase fund. The fund is created stopped, and in <span className="text-purple-400">dry-run mode</span> unless you untick the box below. Nothing trades until you press Start in the fund header, so review its config first.
      </p>

      <form onSubmit={handleSubmit} className="space-y-4">
        {(
          <div className="rounded-sm border border-gray-700 p-3 space-y-2">
            <div className="text-sm font-medium text-white">DOGE-USD execution pilot</div>
            <p className="text-xs text-gray-400">Prepare a stopped $100 paper fund with a fixed $100 deployment limit and fee estimate. No money moves.</p>
            {pilotExists ? (
              <p className="text-xs text-yellow-400">A DOGE-USD fund already exists. Review it instead of creating another.</p>
            ) : pilotSelected ? (
              <Button type="button" variant="quiet" size="md" touchTarget="always" disabled={submitting} onClick={() => setPilotSelected(false)}>Use custom settings</Button>
            ) : (
              <Button type="button" variant="secondary" size="md" touchTarget="always" disabled={submitting || !pilotAvailable} onClick={choosePilot}>Prepare $100 DOGE paper pilot</Button>
            )}
          </div>
        )}
        <div>
          <label htmlFor="add-fund-pair" className="block text-xs uppercase tracking-wider text-gray-400 mb-1">Pair</label>
          <input
            id="add-fund-pair"
            autoFocus
            onFocus={(e) => e.target.select()}
            type="text"
            value={pair}
            onChange={(e) => setPair(formatPair(e.target.value))}
            placeholder={fmt.placeholder}
            className="w-full min-h-11 bg-gray-900 border border-gray-700 rounded-sm px-3 py-2 text-white font-mono focus:border-blue-500 focus:outline-hidden"
            disabled={submitting || pilotSelected}
            autoComplete="off"
          />
          <div className="text-xs text-gray-400 mt-1">{fmt.hint}</div>
        </div>

        <div>
          <label htmlFor="add-fund-allocation" className="block text-xs uppercase tracking-wider text-gray-400 mb-1">Initial Capital (quote currency)</label>
          <input
            id="add-fund-allocation"
            type="number"
            min="0"
            step="100"
            value={totalAllocation}
            onChange={(e) => setTotalAllocation(e.target.value)}
            className="w-full min-h-11 bg-gray-900 border border-gray-700 rounded-sm px-3 py-2 text-white font-mono focus:border-blue-500 focus:outline-hidden"
            disabled={submitting || pilotSelected}
          />
          <div className="text-xs text-gray-400 mt-1">Seeds <span className="font-mono">deposited capital</span> and <span className="font-mono">max deployed</span> for this fund. You can adjust both later in the fund's config.</div>
        </div>

        <div className="flex items-center gap-2">
          <input
            id="addFundDryRun"
            type="checkbox"
            checked={dryRun}
            onChange={(e) => setDryRun(e.target.checked)}
            className="w-4 h-4 bg-gray-900 border-gray-700 rounded-sm"
            disabled={submitting || pilotSelected}
          />
          <label htmlFor="addFundDryRun" className="text-sm text-gray-300">
            Start in dry-run mode (recommended)
          </label>
        </div>

        {error && (
          <div className="bg-red-900/50 border border-red-700 text-red-200 text-sm rounded-sm p-3">
            {error}
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2">
          <Button
            type="button"
            onClick={onClose}
            disabled={submitting}
            variant="quiet" size="md" touchTarget="always"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={submitting}
            variant="primary" size="md" touchTarget="always" className="font-medium"
          >
            {submitting ? 'Creating...' : 'Create Fund'}
          </Button>
        </div>
      </form>
    </ModalDialog>
  )
}

function AddFundModal({ open, ...props }) {
  if (!open) return null
  return <AddFundDialog {...props} />
}

export default AddFundModal
