import type { HousingOption, NearbyPlace } from "./housing";
import { haversineKm } from "./commute";
import type { Destination } from "../types/transport";

type LngLat = [number, number];
type Padding = number | { top: number; bottom: number; left: number; right: number };

export type MapFocus =
  | { kind: "fit"; bounds: [LngLat, LngLat]; padding: Padding; maxZoom?: number }
  | { kind: "fly"; center: LngLat; zoom: number };

/** Homes farther than this from the destination (bad coordinates, another city) never drive the camera. */
export const DESTINATION_RADIUS_KM = 60;

function bounds(points: LngLat[]): [LngLat, LngLat] {
  const lngs = points.map((p) => p[0]);
  const lats = points.map((p) => p[1]);
  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ];
}

export function isNearDestination(
  location: { latitude: number; longitude: number },
  destination: Destination,
): boolean {
  return (
    haversineKm(location, {
      latitude: destination.coordinates.lat,
      longitude: destination.coordinates.lng,
    }) <= DESTINATION_RADIUS_KM
  );
}

/** Where the map camera should go for the current selection, or null to leave it alone. */
export function mapFocus(
  options: HousingOption[],
  housing: HousingOption | undefined,
  destination: Destination | undefined,
  nearbyPlaces: NearbyPlace[],
): MapFocus | null {
  if (destination) {
    const dest: LngLat = [destination.coordinates.lng, destination.coordinates.lat];
    if (housing && isNearDestination(housing.location, destination)) {
      return {
        kind: "fit",
        bounds: bounds([[housing.location.longitude, housing.location.latitude], dest]),
        // Extra room on every side so the destination's name label is not cut off at the map edge.
        padding: { top: 56, bottom: 72, left: 110, right: 110 },
      };
    }
    // No home picked, or the picked home is implausibly far: show the destination and the homes around it.
    const near = options
      .filter((o) => isNearDestination(o.location, destination))
      .map((o): LngLat => [o.location.longitude, o.location.latitude]);
    return { kind: "fit", bounds: bounds([dest, ...near]), padding: 56, maxZoom: 14 };
  }
  if (housing && nearbyPlaces.length > 0) {
    // Keep the home and every matched service in view, so the spokes are readable.
    return {
      kind: "fit",
      bounds: bounds([
        [housing.location.longitude, housing.location.latitude],
        ...nearbyPlaces.map((item): LngLat => [item.place.longitude, item.place.latitude]),
      ]),
      padding: 56,
    };
  }
  if (housing) {
    return { kind: "fly", center: [housing.location.longitude, housing.location.latitude], zoom: 14 };
  }
  return null;
}
