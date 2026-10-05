import type { CommuteRoute } from "../types/transport";

// Development-only commute data. Durations are illustrative, not real Nysse
// timetables; they are replaced by backend data once transport integration
// lands. No route geometry is provided on purpose — drawing an invented route
// on a real map would be misleading.
export const mockCommuteRoutes: CommuteRoute[] = [
  {
    destinationId: "tuni-city-centre",
    destinationName: "Tampere University — City Centre Campus",
    durationMinutes: 18,
    walkingMinutes: 5,
    transfers: 0,
    modes: ["walk", "tram", "walk"],
  },
  {
    destinationId: "tuni-hervanta",
    destinationName: "Tampere University — Hervanta Campus",
    durationMinutes: 27,
    walkingMinutes: 6,
    transfers: 1,
    modes: ["walk", "tram", "walk"],
  },
  {
    destinationId: "tamk-main",
    destinationName: "TAMK — Main Campus",
    durationMinutes: 14,
    walkingMinutes: 3,
    transfers: 0,
    modes: ["walk", "bus", "walk"],
  },
];
