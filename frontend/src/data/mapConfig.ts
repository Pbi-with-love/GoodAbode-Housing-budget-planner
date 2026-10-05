import type { GeoPoint } from "../types/transport";

// Default view over the Tampere urban area. City-level zoom so the three
// campuses are recognisable without zooming out to all of Finland.
export const TAMPERE_CENTER: GeoPoint = { lat: 61.489, lng: 23.81 };
export const TAMPERE_ZOOM = 12;

// Tile configuration is kept in one place so a different provider can be
// swapped in later without touching the components that render the map.
export const tileProvider = {
  url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  maxZoom: 19,
};
