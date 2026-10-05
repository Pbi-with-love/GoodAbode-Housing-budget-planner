import type { GeoPoint } from "../types/transport";

// Development-only housing location (Kaleva, Tampere). The backend will supply
// real coordinates later; the UI consumes a plain `{ lat, lng }`, so replacing
// this with `housing.location` requires no component changes.
export const mockHousingLocation: GeoPoint = {
  lat: 61.4968,
  lng: 23.7886,
};
