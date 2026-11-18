// Client-side types and parsers for the monthly budget backend. A budget is
// per-user; the backend is the source of truth, and these helpers only parse
// what it returns.

export const BUDGET_SETTINGS_PATH = "/account?section=budget#housing-budget";

export type Budget = {
  id: string;
  user_id: string;
  amount: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function isBudget(value: unknown): value is Budget {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    typeof value.user_id === "string" &&
    typeof value.amount === "number"
  );
}

export function readBudget(value: unknown): Budget | null {
  return isBudget(value) ? value : null;
}

/** Reads the GET response `{ budget: Budget | null }`. */
export function readBudgetResponse(value: unknown): Budget | null {
  if (!isRecord(value)) {
    return null;
  }

  return readBudget(value.budget);
}

export function hasUsableBudget(budget: Budget | null | undefined): budget is Budget {
  return budget != null && Number.isFinite(budget.amount) && budget.amount > 0;
}
