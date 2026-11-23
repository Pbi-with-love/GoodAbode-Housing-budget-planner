import { haversineKm } from '../destination/destination.model.js';
import type { GeoPoint } from '../destination/destination.model.js';

export const PLACE_CATEGORIES = ['transport', 'grocery', 'hospital', 'kindergarten'] as const;
export type PlaceCategory = (typeof PLACE_CATEGORIES)[number];

export interface Place {
  id: string;
  name: string;
  category: PlaceCategory;
  address: string;
  latitude: number;
  longitude: number;
}

/**
 * The closest place of one category to a listing. Distances are straight-line
 * metres plus a walking estimate, like the campus commute, not a route search.
 */
export interface NearbyPlace {
  category: PlaceCategory;
  place: Place;
  distance_m: number;
  walking_minutes: number;
}

/** Default radius for a "close to" preference, in metres. */
export const DEFAULT_NEARBY_M = 800;

/** 4.8 km/h, the same walking speed the campus commute estimates use. */
const WALKING_METRES_PER_MINUTE = 80;

/** Rounded-up walking time; any real trip takes at least a minute. */
export function walkingMinutes(distanceMetres: number): number {
  return Math.max(1, Math.ceil(distanceMetres / WALKING_METRES_PER_MINUTE));
}

export function distanceMetres(from: GeoPoint, to: GeoPoint): number {
  return Math.round(haversineKm(from, to) * 1000);
}

/**
 * The nearest place of every requested category, closest first. A category with
 * no place in the catalogue is left out rather than reported as infinitely far.
 */
export function nearestPlaces(
  from: GeoPoint,
  places: readonly Place[],
  categories: readonly PlaceCategory[],
): NearbyPlace[] {
  const nearby: NearbyPlace[] = [];

  for (const category of categories) {
    let nearest: { place: Place; distance_m: number } | undefined;

    for (const place of places) {
      if (place.category !== category) continue;
      const distance = distanceMetres(from, place);
      if (nearest === undefined || distance < nearest.distance_m) {
        nearest = { place, distance_m: distance };
      }
    }

    if (nearest !== undefined) {
      nearby.push({
        category,
        place: nearest.place,
        distance_m: nearest.distance_m,
        walking_minutes: walkingMinutes(nearest.distance_m),
      });
    }
  }

  return nearby.sort(
    (left, right) => left.distance_m - right.distance_m || left.category.localeCompare(right.category),
  );
}

/** True when every requested category has a place within the radius. */
export function isNearAll(nearby: readonly NearbyPlace[], categories: readonly PlaceCategory[], maxMetres: number): boolean {
  return categories.every((category) =>
    nearby.some((item) => item.category === category && item.distance_m <= maxMetres),
  );
}
