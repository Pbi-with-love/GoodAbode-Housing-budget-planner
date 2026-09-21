import { useState, type FormEvent } from 'react'
import './App.css'

type BudgetSuccess = { amount: number; message: string }

type Status = 'idle' | 'submitting' | 'error' | 'success'

function isBudgetSuccess(value: unknown): value is BudgetSuccess {
  return (
    typeof value === 'object' &&
    value !== null &&
    'amount' in value &&
    typeof value.amount === 'number' &&
    'message' in value &&
    typeof value.message === 'string'
  )
}

function readErrorMessage(value: unknown): string {
  if (
    typeof value === 'object' &&
    value !== null &&
    'error' in value &&
    typeof value.error === 'string'
  ) {
    return value.error
  }
  return 'Could not set the monthly budget. Please try again.'
}

function App() {
  const [amount, setAmount] = useState('')
  const [status, setStatus] = useState<Status>('idle')
  const [feedback, setFeedback] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setStatus('submitting')
    setFeedback('')

    try {
      const response = await fetch('/api/budget', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount }),
      })
      const payload: unknown = await response.json().catch(() => null)

      if (response.ok && isBudgetSuccess(payload)) {
        setStatus('success')
        setFeedback(payload.message)
      } else {
        setStatus('error')
        setFeedback(readErrorMessage(payload))
      }
    } catch {
      setStatus('error')
      setFeedback('Could not reach the backend. Is it running?')
    }
  }

  return (
    <main className="card">
      <h1 className="app-title">What does it actually cost?</h1>
      <p className="hint">Set your monthly budget to get started.</p>

      <form onSubmit={handleSubmit}>
        <label htmlFor="amount">Monthly budget</label>
        <input
          id="amount"
          name="amount"
          type="number"
          inputMode="decimal"
          step="0.01"
          placeholder="e.g. 1500.00"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          aria-invalid={status === 'error'}
        />
        <button type="submit" disabled={status === 'submitting'}>
          {status === 'submitting' ? 'Setting…' : 'Set budget'}
        </button>
      </form>

      <p
        className={`feedback ${status}`}
        role="status"
        aria-live="polite"
      >
        {feedback}
      </p>
    </main>
  )
}

export default App
