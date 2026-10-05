// Domain types for the map and commute features. Transport data is normalized
// into these shapes (rather than a raw third-party API response), so swapping
// the mock service for a backend later should only touch the service layer.

export type TransportMode = "walk" | "bus" | "tram";

export type GeoPoint = {
  lat: number;
  lng: number;
};

/** A single point along a route's future geometry. */
export type RoutePoint = GeoPoint;

export type Destination = {
  id: string;
  institution: string;
  campus: string;
  displayName: string;
  coordinates: GeoPoint;
};

export type CommuteRoute = {
  destinationId: string;
  destinationName: string;
  durationMinutes: number;
  walkingMinutes: number;
  transfers: number;
  modes: TransportMode[];
  /** Optional polyline geometry, provided by the backend later. */
  geometry?: RoutePoint[];
};
