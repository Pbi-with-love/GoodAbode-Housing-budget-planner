import { describe, expect, it } from "vitest";
import { parseRegisterRole, readAuthSession, userRole, type AuthSession } from "./auth";

const legacySession: AuthSession = {
  user: {
    id: "user-1",
    name: "Aino",
    email: "aino@example.com",
    created_at: "2026-01-01T00:00:00Z",
  },
  access_token: "tok",
  token_type: "Bearer",
  expires_at: "2099-01-01T00:00:00Z",
};

const landlordSession = {
  ...legacySession,
  user: {
    ...legacySession.user,
    role: "landlord",
    phone: "+358 40 123 4567",
    avatar_url: "https://example.com/avatar.webp",
  },
};

describe("session user identity fields", () => {
  it("keeps the v2 role, phone and avatar when the backend sends them", () => {
    const session = readAuthSession(landlordSession);

    expect(session?.user).toEqual(landlordSession.user);
    expect(userRole(session?.user)).toBe("landlord");
  });

  it("accepts a nullable phone and avatar", () => {
    const session = readAuthSession({
      ...legacySession,
      user: { ...legacySession.user, role: "tenant", phone: null, avatar_url: null },
    });

    expect(session?.user.role).toBe("tenant");
    expect(session?.user.phone).toBeNull();
    expect(session?.user.avatar_url).toBeNull();
  });

  it("keeps a session stored before the change unchanged and treats it as a tenant", () => {
    const session = readAuthSession(legacySession);

    expect(session).toEqual(legacySession);
    expect(session?.user).not.toHaveProperty("role");
    expect(userRole(session?.user)).toBe("tenant");
  });

  it("rejects a role outside tenant, landlord and admin", () => {
    expect(
      readAuthSession({
        ...legacySession,
        user: { ...legacySession.user, role: "owner" },
      }),
    ).toBeNull();
  });

  it("rejects a phone or avatar that is not a string or null", () => {
    expect(
      readAuthSession({
        ...legacySession,
        user: { ...legacySession.user, phone: 42 },
      }),
    ).toBeNull();
    expect(
      readAuthSession({
        ...legacySession,
        user: { ...legacySession.user, avatar_url: 7 },
      }),
    ).toBeNull();
  });
});

describe("userRole", () => {
  it("defaults a missing user or role to tenant", () => {
    expect(userRole(null)).toBe("tenant");
    expect(userRole(undefined)).toBe("tenant");
    expect(userRole(legacySession.user)).toBe("tenant");
  });

  it("returns the role the session carries", () => {
    expect(userRole({ ...legacySession.user, role: "admin" })).toBe("admin");
  });
});

describe("parseRegisterRole", () => {
  it("selects landlord when explicitly requested and defaults everything else to tenant", () => {
    expect(parseRegisterRole("landlord")).toBe("landlord");
    expect(parseRegisterRole("  LANDLORD ")).toBe("landlord");
    expect(parseRegisterRole("tenant")).toBe("tenant");
    expect(parseRegisterRole("admin")).toBe("tenant");
    expect(parseRegisterRole(null)).toBe("tenant");
    expect(parseRegisterRole(undefined)).toBe("tenant");
  });
});
