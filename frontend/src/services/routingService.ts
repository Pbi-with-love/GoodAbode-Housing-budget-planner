import type { GeoPoint, RoutePoint } from "../types/transport";

export type DrivingRoute = { geometry: RoutePoint[]; distanceMetres: number; durationSeconds: number };

export async function fetchDrivingRoute(from: GeoPoint, to: GeoPoint, signal?: AbortSignal): Promise<DrivingRoute> {
  const timeout = AbortSignal.timeout(15000);
  const response = await fetch(`https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) throw new Error("Driving route unavailable. Please try again.");
  const payload = await response.json();
  const route = payload?.routes?.[0];
  if (payload?.code !== "Ok" || !route || !Number.isFinite(route.distance) || route.distance < 0 ||
      !Number.isFinite(route.duration) || route.duration < 0 || !Array.isArray(route.geometry?.coordinates) ||
      route.geometry.coordinates.length < 2 || !route.geometry.coordinates.every((point: unknown) =>
        Array.isArray(point) && point.length >= 2 && Number.isFinite(point[0]) && Number.isFinite(point[1]) && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90)) {
    throw new Error("No driving route was found between this home and destination.");
  }
  return { geometry: route.geometry.coordinates.map(([lng, lat]: [number, number]) => ({ lat, lng })), distanceMetres: route.distance, durationSeconds: route.duration };
}
