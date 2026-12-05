// Client-side types and parsers for account sessions. The backend issues a
// bearer-token session on registration and login; the token is stored locally
// and sent back with authenticated requests.

export const USER_ROLES = ["tenant", "landlord", "admin"] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const REGISTER_ROLES = ["tenant", "landlord"] as const;

export type RegisterRole = (typeof REGISTER_ROLES)[number];

// The v2 identity fields are optional so a session stored before they existed
// still parses; `userRole` supplies the tenant default for those sessions.
export type AuthUser = {
  id: string;
  name: string;
  email: string;
  created_at: string;
  role?: UserRole;
  phone?: string | null;
  avatar_url?: string | null;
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

export function isUserRole(value: unknown): value is UserRole {
  return USER_ROLES.some((role) => role === value);
}

export function isRegisterRole(value: unknown): value is RegisterRole {
  return REGISTER_ROLES.some((role) => role === value);
}

/** Parses an optional `?role=` query parameter, defaulting to tenant. */
export function parseRegisterRole(value: string | null | undefined): RegisterRole {
  if (typeof value === "string" && value.trim().toLowerCase() === "landlord") {
    return "landlord";
  }
  return "tenant";
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || value === null || typeof value === "string";
}

export function isAuthUser(value: unknown): value is AuthUser {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.email === "string" &&
    typeof value.created_at === "string" &&
    (value.role === undefined || isUserRole(value.role)) &&
    isOptionalString(value.phone) &&
    isOptionalString(value.avatar_url)
  );
}

/** The session role, treating a session stored before roles existed as a tenant. */
export function userRole(user: AuthUser | null | undefined): UserRole {
  return user?.role ?? "tenant";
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
