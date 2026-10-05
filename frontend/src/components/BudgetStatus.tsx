import { money, type HousingOption } from "../lib/housing";

type BudgetStatusProps = {
  option: HousingOption;
  budget: number | null;
};

function BudgetStatus({ option, budget }: BudgetStatusProps) {
  if (option.status === "no_budget" || budget === null) {
    return (
      <p className="budget-status--neutral">
        Set a monthly budget to see whether this option fits.
      </p>
    );
  }

  const over = option.status === "over";
  const percent = Math.min(100, Math.round((option.total / budget) * 100));

  let message: string;
  if (over && option.over_by !== undefined && option.over_by > 0) {
    message = `${money(option.over_by)} over budget`;
  } else if (over) {
    message = "At your limit — this option uses the whole budget.";
  } else {
    message = `${money(option.remaining ?? 0)} remaining`;
  }

  return (
    <div className="budget-status">
      <div className="budget-status__ratio">
        <span className="budget-status__total">{money(option.total)}</span>
        <span className="budget-status__budget">/ {money(budget)}</span>
      </div>
      <div
        className="budget-status__bar"
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Monthly budget used"
      >
        <span
          className={`budget-status__fill${
            over ? " budget-status__fill--over" : ""
          }`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className={`budget-status__message ${over ? "over" : "within"}`}>
        {message}
      </p>
    </div>
  );
}

export default BudgetStatus;
