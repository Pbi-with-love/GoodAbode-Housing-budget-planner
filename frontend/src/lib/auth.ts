// Client-side types and parsers for account sessions. The backend issues a
// bearer-token session on registration and login; the token is stored locally
// and sent back with authenticated requests.

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  created_at: string;
};

export type AuthSession = {
  user: AuthUser;
  access_token: string;
  token_type: "Bearer";
  expires_at: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function isAuthUser(value: unknown): value is AuthUser {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.email === "string" &&
    typeof value.created_at === "string"
  );
}

export function isAuthSession(value: unknown): value is AuthSession {
  if (!isRecord(value)) {
    return false;
  }

  return (
    isAuthUser(value.user) &&
    typeof value.access_token === "string" &&
    value.token_type === "Bearer" &&
    typeof value.expires_at === "string"
  );
}

export function readAuthSession(value: unknown): AuthSession | null {
  return isAuthSession(value) ? value : null;
}
