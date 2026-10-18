import type { CommuteRoute, GeoPoint } from "../types/transport";
import { mockCommuteRoutes } from "../mocks/mockCommuteRoutes";

// Frontend seam for transport data. Today this returns mock data after a short
// delay (so the loading state is exercised); later it will call our backend,
// which normalizes Nysse / Digitransit responses into `CommuteRoute`. The UI
// does not need to know where the data comes from.
export async function getRoutes(from: GeoPoint | null): Promise<CommuteRoute[]> {
  void from; // Reserved for the backend call (housing coordinates).
  await delay(400);
  return mockCommuteRoutes.map((route) => ({ ...route }));
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
