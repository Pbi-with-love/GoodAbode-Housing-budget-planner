// Single place that knows the HTTP contract. Components deal in domain types
// from ./housing and never assemble URLs or read raw payloads themselves.

import {
  isBudget,
  isRecord,
  readBudget,
  readOptions,
  type Budget,
  type HousingOption,
  type HousingPayload,
} from "./housing";

const JSON_HEADERS = { "Content-Type": "application/json" };
const UNEXPECTED = "The backend returned an unexpected response.";

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/** Turns any thrown value into a message that is safe to show in the UI. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  return "Could not reach the backend. Is it running?";
}

function readErrorMessage(payload: unknown): string {
  if (isRecord(payload) && typeof payload.error === "string") {
    return payload.error;
  }
  return "That did not work. Please try again.";
}

async function request(path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(path, init);
  const payload: unknown =
    response.status === 204 ? null : await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiError(readErrorMessage(payload), response.status);
  }
  return payload;
}

function userQuery(userId: string): string {
  return `user_id=${encodeURIComponent(userId)}`;
}

function firstOption(payload: unknown): HousingOption {
  const options = readOptions(payload);
  if (options === null || options.length === 0) {
    throw new ApiError(UNEXPECTED, 0);
  }
  return options[0];
}

// --- Session ---------------------------------------------------------------
// The backend is user-scoped but has no login yet; it hands out a stable demo
// user id. Cached for the page session so every request does not refetch it.

let sessionRequest: Promise<string> | null = null;

export function getSessionUserId(): Promise<string> {
  sessionRequest ??= request("/api/session")
    .then((payload) => {
      if (!isRecord(payload) || typeof payload.user_id !== "string") {
        throw new ApiError(UNEXPECTED, 0);
      }
      return payload.user_id;
    })
    .catch((error: unknown) => {
      sessionRequest = null;
      throw error;
    });

  return sessionRequest;
}

// --- Budget ----------------------------------------------------------------

export async function fetchBudget(userId: string): Promise<Budget | null> {
  const payload = await request(`/api/budget?${userQuery(userId)}`);
  if (!isRecord(payload) || !("budget" in payload)) {
    throw new ApiError(UNEXPECTED, 0);
  }
  const stored = readBudget(payload);
  if (payload.budget !== null && stored === null) {
    throw new ApiError(UNEXPECTED, 0);
  }
  return stored;
}

export async function saveBudget(
  userId: string,
  amount: string,
): Promise<Budget> {
  const payload = await request("/api/budget", {
    method: "PUT",
    headers: JSON_HEADERS,
    body: JSON.stringify({ user_id: userId, amount }),
  });
  if (!isBudget(payload)) {
    throw new ApiError(UNEXPECTED, 0);
  }
  return payload;
}

export async function removeBudget(userId: string): Promise<void> {
  await request("/api/budget", {
    method: "DELETE",
    headers: JSON_HEADERS,
    body: JSON.stringify({ user_id: userId }),
  });
}

// --- Housing options -------------------------------------------------------

export async function fetchHousingOptions(
  userId: string,
): Promise<HousingOption[]> {
  const payload = await request(`/api/housing-option?${userQuery(userId)}`);
  const options = readOptions(payload);
  if (options === null) {
    throw new ApiError(UNEXPECTED, 0);
  }
  return options;
}

export async function createHousingOption(
  userId: string,
  payload: HousingPayload,
): Promise<HousingOption> {
  const response = await request(`/api/housing-option?${userQuery(userId)}`, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
  return firstOption(response);
}

export async function updateHousingOption(
  userId: string,
  id: string,
  payload: HousingPayload,
): Promise<HousingOption> {
  const response = await request(`/api/housing-option?${userQuery(userId)}`, {
    method: "PUT",
    headers: JSON_HEADERS,
    body: JSON.stringify({ ...payload, id }),
  });
  return firstOption(response);
}

export async function deleteHousingOption(id: string): Promise<void> {
  await request(`/api/housing-option?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}
