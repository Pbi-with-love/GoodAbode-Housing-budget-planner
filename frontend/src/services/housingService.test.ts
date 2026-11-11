import { afterEach, describe, expect, it, vi } from "vitest";
import { listHousingOptions } from "./housingService";

afterEach(() => vi.unstubAllGlobals());

describe("housing budget integration", () => {
  it("sends the bearer token instead of user_id", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ options: [] })));
    vi.stubGlobal("fetch", fetchMock);
    await listHousingOptions({
      access_token: "tok",
      token_type: "Bearer",
      expires_at: "2099-01-01T00:00:00Z",
      user: { id: "u1", name: "S", email: "s@example.com", created_at: "2026-01-01" },
    } as never);
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/housing-option");
    expect(new Headers(fetchMock.mock.calls[0]![1].headers).get("Authorization")).toBe("Bearer tok");
  });
  it("keeps anonymous housing browsing available", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ options: [] })));
    vi.stubGlobal("fetch", fetchMock);
    await listHousingOptions();
    expect(fetchMock).toHaveBeenCalledWith("/api/housing-option");
    expect(fetchMock.mock.calls[0]).toHaveLength(1);
  });
});
