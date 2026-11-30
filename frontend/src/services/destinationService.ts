import { readErrorMessage } from "../lib/housing";
import type { Destination } from "../types/transport";

export async function searchDestinations(query: string, signal?: AbortSignal): Promise<Destination[]> {
  const response = await fetch(`/api/destinations/search?q=${encodeURIComponent(query.trim())}`, { signal });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(readErrorMessage(body));
  if (typeof body !== "object" || body === null || !("destinations" in body) || !Array.isArray(body.destinations)) throw new Error("Invalid destination results.");
  return body.destinations.map((item: unknown) => {
    if (typeof item !== "object" || item === null || !("latitude" in item) || !("longitude" in item) || !("display_name" in item) || !("id" in item) || typeof item.latitude !== "number" || typeof item.longitude !== "number" || typeof item.display_name !== "string" || typeof item.id !== "string" || !Number.isFinite(item.latitude) || !Number.isFinite(item.longitude) || Math.abs(item.latitude) > 90 || Math.abs(item.longitude) > 180) throw new Error("Invalid destination results.");
    return { id: item.id, institution: "Selected destination", campus: item.display_name, displayName: item.display_name, coordinates: { lat: item.latitude, lng: item.longitude } };
  });
}
