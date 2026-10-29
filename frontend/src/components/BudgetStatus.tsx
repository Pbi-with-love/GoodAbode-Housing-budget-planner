import { money } from "../lib/housing";
import type { BudgetStatus as BudgetStatusType } from "../lib/housing";

type BudgetStatusProps = {
  status: BudgetStatusType;
  remaining?: number;
  over_by?: number;
};

export default function BudgetStatus({
  status,
  remaining,
  over_by,
}: BudgetStatusProps) {
  if (status === "within" && remaining !== undefined) {
    return (
      <span className="card__budget card__budget--within">
        {money(remaining)} left
      </span>
    );
  }

  if (status === "over" && over_by !== undefined) {
    return (
      <span className="card__budget card__budget--over">
        {money(over_by)} over
      </span>
    );
  }

  return null;
}
