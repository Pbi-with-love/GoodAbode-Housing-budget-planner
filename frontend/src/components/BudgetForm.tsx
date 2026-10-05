import type { FormEvent } from "react";
import type { FormStatus } from "../lib/housing";

type BudgetFormProps = {
  amount: string;
  status: FormStatus;
  feedback: string;
  onAmountChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

function BudgetForm({
  amount,
  status,
  feedback,
  onAmountChange,
  onSubmit,
}: BudgetFormProps) {
  const error = status === "error";

  return (
    <section className="section">
      <h3>Monthly budget</h3>
      <form onSubmit={onSubmit}>
        <label htmlFor="amount">Monthly budget (€)</label>
        <input
          id="amount"
          name="amount"
          type="number"
          inputMode="decimal"
          step="0.01"
          placeholder="e.g. 1500.00"
          value={amount}
          onChange={(event) => onAmountChange(event.target.value)}
          aria-invalid={error}
          aria-describedby={error ? "budget-feedback" : undefined}
        />
        <button type="submit" disabled={status === "submitting"}>
          {status === "submitting" ? "Setting…" : "Set budget"}
        </button>
      </form>
      <p
        id="budget-feedback"
        className={`feedback ${status}`}
        role="status"
        aria-live="polite"
      >
        {feedback}
      </p>
    </section>
  );
}

export default BudgetForm;
