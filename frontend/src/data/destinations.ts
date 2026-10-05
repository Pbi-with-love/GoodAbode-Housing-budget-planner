import type { Destination } from "../types/transport";

// Fixed university destinations for the first version. Coordinates are
// approximate campus centroids (verified against OpenStreetMap / campus maps),
// not exact street addresses.
export const destinations: Destination[] = [
  {
    id: "tuni-city-centre",
    institution: "Tampere University",
    campus: "City Centre Campus",
    displayName: "Tampere University — City Centre Campus",
    coordinates: { lat: 61.4938, lng: 23.7799 },
  },
  {
    id: "tuni-hervanta",
    institution: "Tampere University",
    campus: "Hervanta Campus",
    displayName: "Tampere University — Hervanta Campus",
    coordinates: { lat: 61.4501, lng: 23.8603 },
  },
  {
    id: "tamk-main",
    institution: "TAMK",
    campus: "Main Campus",
    displayName: "TAMK — Main Campus",
    coordinates: { lat: 61.5041, lng: 23.8088 },
  },
];
