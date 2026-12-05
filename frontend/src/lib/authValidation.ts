export const NAME_MAX_LENGTH = 100;
export const EMAIL_MAX_LENGTH = 254;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type RegisterField = "name" | "email" | "password";
export type LoginField = "email" | "password";

export type ServerAuthError = {
  message: string;
  field?: RegisterField;
  isEmailConflict?: boolean;
};

export function validateName(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return "Enter your name.";
  }
  if (trimmed.length > NAME_MAX_LENGTH) {
    return `Name must be ${NAME_MAX_LENGTH} characters or fewer.`;
  }
  return null;
}

export function validateEmail(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return "Enter your email address.";
  }
  if (trimmed.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(trimmed)) {
    return "Enter a valid email address.";
  }
  return null;
}

export function validatePassword(
  value: string,
  mode: "register" | "login",
): string | null {
  if (value.length === 0) {
    return mode === "register" ? "Create a password." : "Enter your password.";
  }
  if (mode === "register" && value.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (value.length > PASSWORD_MAX_LENGTH) {
    return `Password must be ${PASSWORD_MAX_LENGTH} characters or fewer.`;
  }
  return null;
}

export function mapRegisterServerError(error: unknown): ServerAuthError {
  const raw = error instanceof Error ? error.message.trim() : "";

  if (!raw) {
    return { message: "Unable to create your account. Please try again." };
  }

  if (/already exists|already registered/i.test(raw)) {
    return {
      message: "An account with this email already exists.",
      field: "email",
      isEmailConflict: true,
    };
  }

  if (/failed to fetch|networkerror|load failed/i.test(raw)) {
    return {
      message: "Could not reach the server. Check your connection and try again.",
    };
  }

  if (/^name\b/i.test(raw)) {
    return { message: raw, field: "name" };
  }

  if (/^email\b/i.test(raw)) {
    return { message: raw, field: "email" };
  }

  if (/^password\b/i.test(raw)) {
    return { message: raw, field: "password" };
  }

  return { message: raw };
}

export function mapLoginServerError(error: unknown): string {
  const raw = error instanceof Error ? error.message.trim() : "";

  if (!raw) {
    return "Unable to log in. Please try again.";
  }

  if (/failed to fetch|networkerror|load failed/i.test(raw)) {
    return "Could not reach the server. Check your connection and try again.";
  }

  return raw;
}

/** Returns a safe relative redirect target from router state, or the fallback. */
export function safeRedirectTarget(state: unknown, fallback: string): string {
  const candidate = (state as { from?: unknown } | null)?.from;
  if (
    typeof candidate === "string" &&
    candidate.startsWith("/") &&
    !candidate.startsWith("//") &&
    candidate !== "/login" &&
    candidate !== "/register"
  ) {
    return candidate;
  }
  return fallback;
}
