// Client-side types and helpers for the housing/budget backend. The backend is
// the source of truth for totals and status; these helpers only parse and
// format what it returns.

export type BudgetStatus = "no_budget" | "within" | "over";

export type FormStatus = "idle" | "submitting" | "error" | "success";

export type HousingOption = {
  name: string;
  rent: number;
  utilities: number;
  internet: number;
  total: number;
  status: BudgetStatus;
  remaining?: number;
  over_by?: number;
};

export type BudgetSuccess = { amount: number; message: string };

export function isBudgetSuccess(value: unknown): value is BudgetSuccess {
  return (
    typeof value === "object" &&
    value !== null &&
    "amount" in value &&
    typeof value.amount === "number" &&
    "message" in value &&
    typeof value.message === "string"
  );
}

export function isHousingOption(value: unknown): value is HousingOption {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const option = value as Record<string, unknown>;
  return (
    typeof option.name === "string" &&
    typeof option.rent === "number" &&
    typeof option.utilities === "number" &&
    typeof option.internet === "number" &&
    typeof option.total === "number" &&
    (option.status === "no_budget" ||
      option.status === "within" ||
      option.status === "over")
  );
}

/** Reads `{ option: ... }`, treating a missing or malformed option as "none". */
export function readOption(value: unknown): HousingOption | null {
  if (typeof value !== "object" || value === null || !("option" in value)) {
    return null;
  }
  const option = (value as { option: unknown }).option;
  return isHousingOption(option) ? option : null;
}

export function readBudget(value: unknown): number | null {
  if (typeof value !== "object" || value === null || !("amount" in value)) {
    return null;
  }
  const amount = (value as { amount: unknown }).amount;
  return typeof amount === "number" ? amount : null;
}

export function readErrorMessage(value: unknown): string {
  if (
    typeof value === "object" &&
    value !== null &&
    "error" in value &&
    typeof value.error === "string"
  ) {
    return value.error;
  }
  return "That did not work. Please try again.";
}

/** Formats a euro amount with two decimals and the euro sign. */
export function money(value: number): string {
  return `€${value.toFixed(2)}`;
}

/**
 * The backend prefixes every validation error with the field it refers to
 * (for example "Rent is required."), so only the offending input is marked
 * invalid instead of all of them.
 */
export function invalidOptionField(message: string): string | null {
  for (const label of ["Name", "Rent", "Utilities", "Internet"]) {
    if (message.startsWith(label)) {
      return label.toLowerCase();
    }
  }
  return null;
}
