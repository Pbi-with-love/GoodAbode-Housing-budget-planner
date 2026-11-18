import { afterEach, expect, it, vi } from "vitest";
import { fetchDrivingRoute } from "./routingService";
afterEach(() => vi.unstubAllGlobals());
it("uses longitude and latitude in home-to-destination order and converts geometry", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: "Ok", routes: [{ distance: 1234, duration: 240, geometry: { coordinates: [[23.8, 61.5], [23.81, 61.51]] } }] }))));
  const route = await fetchDrivingRoute({ lat: 61.5, lng: 23.8 }, { lat: 61.51, lng: 23.81 });
  expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/driving/23.8,61.5;23.81,61.51?"), expect.any(Object));
  expect(route.geometry).toEqual([{ lat: 61.5, lng: 23.8 }, { lat: 61.51, lng: 23.81 }]);
});
it("rejects missing routes without a straight-line fallback", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: "NoRoute", routes: [] }))));
  await expect(fetchDrivingRoute({ lat: 61.5, lng: 23.8 }, { lat: 61.51, lng: 23.81 })).rejects.toThrow("No driving route");
});
