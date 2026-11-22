export interface Destination {
  id: string;
  institution: string;
  campus: string;
  display_name: string;
  address: string;
  latitude: number;
  longitude: number;
}

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

/**
 * Straight-line distance to a destination plus heuristic travel times.
 * These are planning estimates, not timetable data.
 */
export interface Commute {
  destination: Destination;
  distance_km: number;
  walking_minutes: number;
  cycling_minutes: number;
  transit_minutes: number;
  driving_minutes: number;
}

const EARTH_RADIUS_KM = 6371.0088;
const WALKING_SPEED_KMH = 4.8;
const CYCLING_SPEED_KMH = 15;
const TRANSIT_SPEED_KMH = 20;
const TRANSIT_OVERHEAD_MINUTES = 5;
// Average city speed plus time to park; still a straight-line estimate like the others.
const DRIVING_SPEED_KMH = 30;
const DRIVING_OVERHEAD_MINUTES = 5;

/** Great-circle distance in kilometres between two WGS84 coordinates. */
export function haversineKm(from: GeoPoint, to: GeoPoint): number {
  const fromLatitude = (from.latitude * Math.PI) / 180;
  const toLatitude = (to.latitude * Math.PI) / 180;
  const latitudeDelta = ((to.latitude - from.latitude) * Math.PI) / 180;
  const longitudeDelta = ((to.longitude - from.longitude) * Math.PI) / 180;

  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(fromLatitude) * Math.cos(toLatitude) * Math.sin(longitudeDelta / 2) ** 2;
  const clamped = Math.min(1, Math.max(0, a));

  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(clamped));
}

export function estimate(from: GeoPoint, destination: Destination): Commute {
  const distanceKm = haversineKm(from, {
    latitude: destination.latitude,
    longitude: destination.longitude,
  });

  return {
    destination,
    distance_km: roundToHundredths(distanceKm),
    walking_minutes: travelMinutes(distanceKm, WALKING_SPEED_KMH, 0),
    cycling_minutes: travelMinutes(distanceKm, CYCLING_SPEED_KMH, 0),
    transit_minutes: travelMinutes(distanceKm, TRANSIT_SPEED_KMH, TRANSIT_OVERHEAD_MINUTES),
    driving_minutes: travelMinutes(distanceKm, DRIVING_SPEED_KMH, DRIVING_OVERHEAD_MINUTES),
  };
}

function travelMinutes(distanceKm: number, speedKmh: number, overheadMinutes: number): number {
  if (distanceKm <= 0) {
    return 0;
  }
  return Math.ceil((distanceKm / speedKmh) * 60 + overheadMinutes);
}

function roundToHundredths(value: number): number {
  return Math.round(value * 100) / 100;
}
