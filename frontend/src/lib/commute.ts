import type { Destination } from "../types/transport";

export type GeoCoords = {
  latitude: number;
  longitude: number;
};

export type CommuteEstimate = {
  destinationName: string;
  distanceKm: number;
  walkingMinutes: number;
  cyclingMinutes: number;
  transitMinutes: number;
  drivingMinutes: number;
};

const EARTH_RADIUS_KM = 6371.0088;
const WALKING_SPEED_KMH = 4.8;
const CYCLING_SPEED_KMH = 15;
const TRANSIT_SPEED_KMH = 20;
const TRANSIT_OVERHEAD_MINUTES = 5;
const DRIVING_SPEED_KMH = 30;
const DRIVING_OVERHEAD_MINUTES = 5;

/** Great-circle distance in kilometres between two WGS84 coordinates. */
export function haversineKm(from: GeoCoords, to: GeoCoords): number {
  const fromLatitude = (from.latitude * Math.PI) / 180;
  const toLatitude = (to.latitude * Math.PI) / 180;
  const latitudeDelta = ((to.latitude - from.latitude) * Math.PI) / 180;
  const longitudeDelta = ((to.longitude - from.longitude) * Math.PI) / 180;

  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(fromLatitude) *
      Math.cos(toLatitude) *
      Math.sin(longitudeDelta / 2) ** 2;
  const clamped = Math.min(1, Math.max(0, a));

  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(clamped));
}

export function shortDestinationName(destination: Destination): string {
  if (destination.institution !== "Selected destination") {
    return `${destination.institution} ${destination.campus}`;
  }
  return destination.displayName;
}

export function estimateCommute(
  from: GeoCoords,
  destination: Destination,
): CommuteEstimate {
  const distanceKm = haversineKm(from, {
    latitude: destination.coordinates.lat,
    longitude: destination.coordinates.lng,
  });

  return {
    destinationName: shortDestinationName(destination),
    distanceKm: roundToHundredths(distanceKm),
    walkingMinutes: travelMinutes(distanceKm, WALKING_SPEED_KMH, 0),
    cyclingMinutes: travelMinutes(distanceKm, CYCLING_SPEED_KMH, 0),
    transitMinutes: travelMinutes(
      distanceKm,
      TRANSIT_SPEED_KMH,
      TRANSIT_OVERHEAD_MINUTES,
    ),
    drivingMinutes: travelMinutes(
      distanceKm,
      DRIVING_SPEED_KMH,
      DRIVING_OVERHEAD_MINUTES,
    ),
  };
}

export function formatCommuteSummary(commute: CommuteEstimate): string {
  return `${commute.distanceKm} km · ~${commute.transitMinutes} min by transit · ${commute.cyclingMinutes} min by bike to ${commute.destinationName}`;
}

function travelMinutes(
  distanceKm: number,
  speedKmh: number,
  overheadMinutes: number,
): number {
  if (distanceKm <= 0) {
    return 0;
  }
  return Math.ceil((distanceKm / speedKmh) * 60 + overheadMinutes);
}

function roundToHundredths(value: number): number {
  return Math.round(value * 100) / 100;
}
