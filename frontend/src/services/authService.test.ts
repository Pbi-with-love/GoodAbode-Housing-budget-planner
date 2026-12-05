import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthSession } from "../lib/auth";
import {
  authenticatedFetch,
  loginAccount,
  registerAccount,
} from "./authService";

const session: AuthSession = {
  user: {
    id: "user-1",
    name: "Test User",
    email: "test@example.com",
    created_at: "2026-01-01T00:00:00Z",
  },
  access_token: "secret-token",
  token_type: "Bearer",
  expires_at: "2026-02-01T00:00:00Z",
};

describe("authService API contract", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify(session), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    ));
  });

  it("logs in with the backend's email/password JSON contract", async () => {
    await expect(
      loginAccount({ email: "test@example.com", password: "password123" }),
    ).resolves.toEqual(session);

    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/auth/login");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("Content-Type")).toBe(
      "application/json",
    );
    expect(JSON.parse(String(init?.body))).toEqual({
      email: "test@example.com",
      password: "password123",
    });
  });

  it("registers with the backend's name/email/password JSON contract", async () => {
    await expect(
      registerAccount({
        name: "Test User",
        email: "test@example.com",
        password: "password123",
      }),
    ).resolves.toEqual(session);

    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/auth/register");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      name: "Test User",
      email: "test@example.com",
      password: "password123",
    });
  });

  it("sends the selected role on register and keeps the role from the response", async () => {
    const landlordSession: AuthSession = {
      ...session,
      user: { ...session.user, role: "landlord" },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(landlordSession), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    await expect(
      registerAccount({
        name: "Landlord User",
        email: "landlord@example.com",
        password: "password123",
        role: "landlord",
      }),
    ).resolves.toEqual(landlordSession);

    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/auth/register");
    expect(JSON.parse(String(init?.body))).toEqual({
      name: "Landlord User",
      email: "landlord@example.com",
      password: "password123",
      role: "landlord",
    });
  });
});

describe("authenticatedFetch", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
  });

  it("sends the backend-compatible Authorization bearer header", async () => {
    await authenticatedFetch(session, "/api/budget", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount: 1500 }),
    });

    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/budget");
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer secret-token",
    );
    expect(new Headers(init?.headers).get("Content-Type")).toBe(
      "application/json",
    );
    expect(init?.body).toBe(JSON.stringify({ amount: 1500 }));
  });
});
