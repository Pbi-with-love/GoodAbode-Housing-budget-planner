import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthSession } from "../lib/auth";
import { fetchBudget, removeBudget, saveBudget } from "./budgetService";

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

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("budgetService auth contract", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  it("loads the authenticated user's budget without a user_id query", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ budget: null }));

    await expect(fetchBudget(session)).resolves.toBeNull();

    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/budget");
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer secret-token",
    );
  });

  it("saves only the budget amount while authenticating the owner from token", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({ id: "budget-1", user_id: "user-1", amount: 1500 }),
    );

    await expect(saveBudget(session, 1500)).resolves.toMatchObject({
      user_id: "user-1",
      amount: 1500,
    });

    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/budget");
    expect(init?.method).toBe("PUT");
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer secret-token",
    );
    expect(JSON.parse(String(init?.body))).toEqual({ amount: 1500 });
  });

  it("deletes the authenticated user's budget without a user ID body", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 204 }));

    await expect(removeBudget(session)).resolves.toBeUndefined();

    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/budget");
    expect(init?.method).toBe("DELETE");
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer secret-token",
    );
    expect(init?.body).toBeUndefined();
  });
});


it.each([0, -1, 0.001, NaN, Infinity])("rejects unusable budget %s without an API call", async amount => {
  vi.stubGlobal("fetch", vi.fn());
  await expect(saveBudget(session, amount)).rejects.toThrow("Budget must be greater than €0");
  expect(fetch).not.toHaveBeenCalled();
});
