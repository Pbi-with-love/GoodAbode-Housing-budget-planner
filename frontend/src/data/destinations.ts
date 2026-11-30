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

export function resolveDestination(id: string): Destination | undefined {
  const fixed = destinations.find(item => item.id === id);
  if (fixed) return fixed;
  if (id.length > 1600 || !id.startsWith("custom:")) return undefined;
  const match = /^custom:([^:]+):([^:]+):(.+)$/.exec(id);
  if (!match) return undefined;
  const lat = Number(match[1]), lng = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return undefined;
  try {
    const name = decodeURIComponent(match[3]).trim();
    if (!name || name.length > 150) return undefined;
    return { id, displayName: name, institution: "Selected destination", campus: name, coordinates: { lat, lng } };
  } catch { return undefined; }
}
