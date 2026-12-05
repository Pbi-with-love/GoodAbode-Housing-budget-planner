import {
  isAuthUser,
  readAuthSession,
  type AuthSession,
  type AuthUser,
  type RegisterRole,
} from "../lib/auth";
import { readErrorMessage } from "../lib/housing";

const REGISTER_API = "/api/auth/register";
const LOGIN_API = "/api/auth/login";
const LOGOUT_API = "/api/auth/logout";
const ACCOUNT_API = "/api/account";

const STORAGE_KEY = "goodcode.session";

export type RegisterDetails = {
  name: string;
  email: string;
  password: string;
  role?: RegisterRole;
};

export type LoginDetails = {
  email: string;
  password: string;
};

/** Restores the last session from localStorage, or null when none is stored. */
export function readStoredSession(): AuthSession | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? readAuthSession(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function storeSession(session: AuthSession): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Storage may be unavailable (private mode); the in-memory session still
    // works for the rest of the page load.
  }
}

export function clearStoredSession(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing else to do when storage is unavailable.
  }
}

export function authenticatedFetch(
  session: AuthSession,
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `${session.token_type} ${session.access_token}`);
  return fetch(input, { ...init, headers });
}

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

async function requireSession(payload: unknown): Promise<AuthSession> {
  const session = readAuthSession(payload);

  if (!session) {
    throw new Error("The server returned an invalid session.");
  }

  return session;
}

export async function registerAccount(
  details: RegisterDetails,
): Promise<AuthSession> {
  const response = await fetch(REGISTER_API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(details),
  });

  return requireSession(await requireSuccess(response));
}

export async function loginAccount(details: LoginDetails): Promise<AuthSession> {
  const response = await fetch(LOGIN_API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(details),
  });

  return requireSession(await requireSuccess(response));
}

/**
 * Revokes the token server-side. An already-expired session or a network
 * failure is ignored so the caller can always clear the local session.
 */
export async function revokeSession(session: AuthSession | null): Promise<void> {
  if (!session) {
    return;
  }

  try {
    await authenticatedFetch(session, LOGOUT_API, { method: "POST" });
  } catch {
    // Ignore: local logout proceeds regardless.
  }
}

export async function changeAccountPassword(session: AuthSession, currentPassword: string, newPassword: string): Promise<void> {
  const response = await authenticatedFetch(session, `${ACCOUNT_API}/password`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  });
  if (!response.ok) throw new Error(readErrorMessage(await readPayload(response)));
}

export async function updateAccountName(
  session: AuthSession,
  name: string,
): Promise<AuthUser> {
  const response = await authenticatedFetch(session, ACCOUNT_API, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });

  const payload = await requireSuccess(response);

  if (!isAuthUser(payload)) {
    throw new Error("The server returned an invalid user.");
  }

  return payload;
}
