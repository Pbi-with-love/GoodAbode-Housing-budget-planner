import { readBudget, readBudgetResponse, type Budget } from "../lib/budget";
import { readErrorMessage } from "../lib/housing";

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

export async function fetchBudget(userId: string): Promise<Budget | null> {
  const response = await fetch(
    `${BUDGET_API}?user_id=${encodeURIComponent(userId)}`,
  );

  return readBudgetResponse(await requireSuccess(response));
}

export async function saveBudget(
  userId: string,
  amount: number,
): Promise<Budget> {
  const response = await fetch(BUDGET_API, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user_id: userId, amount }),
  });

  const budget = readBudget(await requireSuccess(response));

  if (!budget) {
    throw new Error("The server returned an invalid budget.");
  }

  return budget;
}

export async function removeBudget(userId: string): Promise<void> {
  const response = await fetch(BUDGET_API, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user_id: userId }),
  });

  if (!response.ok) {
    const payload = await readPayload(response);
    throw new Error(readErrorMessage(payload));
  }
}
