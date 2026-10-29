import { afterEach, describe, expect, it, vi } from "vitest";
import { listHousingOptions } from "./housingService";

afterEach(() => vi.unstubAllGlobals());

describe("housing budget integration", () => {
  it("requests backend budget enrichment for the signed-in user", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ options: [] })));
    vi.stubGlobal("fetch", fetchMock);
    await listHousingOptions("student-id");
    expect(fetchMock).toHaveBeenCalledWith("/api/housing-option?user_id=student-id");
  });
  it("keeps anonymous housing browsing available", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ options: [] })));
    vi.stubGlobal("fetch", fetchMock);
    await listHousingOptions();
    expect(fetchMock).toHaveBeenCalledWith("/api/housing-option");
  });
});
