import type { AuthSession } from "../lib/auth";
import { readBudget, readBudgetResponse, type Budget } from "../lib/budget";
import { readErrorMessage } from "../lib/housing";
import { authenticatedFetch } from "./authService";

const BUDGET_API = "/api/budget";

async function readPayload(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

async function requireSuccess(response: Response): Promise<unknown> {
  const payload = await readPayload(response);

  if (!response.ok) {
    throw new Error(readErrorMessage(payload));
  }

  return payload;
}

export async function fetchBudget(
  session: AuthSession,
): Promise<Budget | null> {
  const response = await authenticatedFetch(session, BUDGET_API);

  return readBudgetResponse(await requireSuccess(response));
}

export async function saveBudget(
  session: AuthSession,
  amount: number,
): Promise<Budget> {
  if (!Number.isFinite(amount) || Math.round(amount * 100) <= 0) {
    throw new Error("Budget must be greater than €0. Use Remove budget if you do not want to set one.");
  }
  const response = await authenticatedFetch(session, BUDGET_API, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount }),
  });

  const budget = readBudget(await requireSuccess(response));

  if (!budget) {
    throw new Error("The server returned an invalid budget.");
  }

  return budget;
}

export async function removeBudget(session: AuthSession): Promise<void> {
  const response = await authenticatedFetch(session, BUDGET_API, {
    method: "DELETE",
  });

  if (!response.ok) {
    const payload = await readPayload(response);
    throw new Error(readErrorMessage(payload));
  }
}
