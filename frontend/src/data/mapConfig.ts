import { setWorkerUrl, type ExpressionSpecification } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import type { GeoPoint } from "../types/transport";

// MapLibre looks for its worker next to its own file, which Vite moves when it
// bundles; point it at the worker Vite emits instead. Both map components import this.
setWorkerUrl(workerUrl);

// Default view over the Tampere urban area. City-level zoom so the three
// campuses are recognisable without zooming out to all of Finland.
export const TAMPERE_CENTER: GeoPoint = { lat: 61.489, lng: 23.81 };
export const TAMPERE_ZOOM = 12;

// OpenStreetMap data as vector tiles from OpenFreeMap: no API key, and the
// style already draws shops, stops and street labels. The style carries the
// OSM attribution, so MapLibre shows it automatically.
export const MAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";

// The style only reveals shops and cafés from zoom 15–17. These everyday
// places are drawn by our own layer from zoom 14 instead, and can be toggled.
// Filters match OpenMapTiles `poi` class/subclass values.
export const POI_MIN_ZOOM = 14;
export const POI_CATEGORIES: { id: string; label: string; filter: ExpressionSpecification }[] = [
  { id: "cafe", label: "Cafés", filter: ["in", ["get", "class"], ["literal", ["cafe", "bakery"]]] },
  { id: "grocery", label: "Groceries", filter: ["==", ["get", "class"], "grocery"] },
  { id: "kiosk", label: "Kiosks", filter: ["in", ["get", "subclass"], ["literal", ["kiosk", "convenience"]]] },
  {
    id: "sights",
    label: "Sights",
    filter: ["in", ["get", "class"], ["literal", ["attraction", "museum", "monument", "theatre"]]],
  },
];
