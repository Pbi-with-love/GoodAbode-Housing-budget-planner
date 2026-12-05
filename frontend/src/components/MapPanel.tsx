import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  Layer,
  Map as MapGL,
  Marker,
  NavigationControl,
  Popup,
  Source,
  type MapEvent,
  type MapLayerMouseEvent,
  type MapRef,
} from "react-map-gl/maplibre";
import type { ExpressionSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { money, placeCategoryStyle, type HousingOption, type NearbyPlace } from "../lib/housing";
import { shortDestinationName } from "../lib/commute";
import type { Destination, RoutePoint } from "../types/transport";
import { MAP_STYLE, POI_CATEGORIES, POI_MIN_ZOOM, TAMPERE_CENTER, TAMPERE_ZOOM } from "../data/mapConfig";

type MapPanelProps = {
  options: HousingOption[];
  destinations: Destination[];
  selectedHousingId: string | null;
  selectedDestinationId?: string | null;
  /** Optional route geometry; rendered as a line once the backend provides it. */
  routeGeometry?: RoutePoint[];
  /** Matched services of the selected home; drawn as dashed spokes from it. */
  nearbyPlaces?: NearbyPlace[];
  onSelectHousing: (id: string) => void;
  detailsHref?: (housingId: string) => string;
};

// Point-of-interest layers in the OpenFreeMap "liberty" style, plus our own featured layer.
const BASE_POI_LAYERS = ["poi_r20", "poi_r7", "poi_r1"];
const FEATURED_LAYER = "poi_featured";
const POI_LAYERS = [...BASE_POI_LAYERS, "poi_transit", FEATURED_LAYER];
const ANY_FEATURED: ExpressionSpecification = ["any", ...POI_CATEGORIES.map((c) => c.filter)];

// Grey dot for POI icons missing from the style's sprite, so their labels still show.
function fallbackIcon() {
  const size = 10;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if ((x - 4.5) ** 2 + (y - 4.5) ** 2 > 16) continue;
      data.set([136, 136, 136, 255], (y * size + x) * 4);
    }
  }
  return { width: size, height: size, data };
}

function handleLoad({ target: map }: MapEvent) {
  // Featured categories are drawn only by our layer, so turning a chip off really hides them.
  for (const id of BASE_POI_LAYERS) {
    const base = map.getFilter(id);
    // The liberty style writes its filters as expressions, not legacy filters.
    if (base) map.setFilter(id, ["all", base as ExpressionSpecification, ["!", ANY_FEATURED]]);
  }
  // In time: the base POI layers (where sprite gaps are) only draw from zoom 15.
  map.setMissingStyleImageResolver((id) => {
    if (!map.hasImage(id)) map.addImage(id, fallbackIcon());
  });
}

type OpenPopup =
  | { kind: "housing"; id: string }
  | { kind: "destination"; id: string }
  | { kind: "poi"; lat: number; lng: number; name: string; category: string };

// A minimal error boundary so a failed map (e.g. no WebGL) never takes down the page.
class MapErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function accentColor() {
  // MapLibre paints on canvas, so CSS variables must be resolved to a real colour.
  return getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#a8442e";
}

// Stable empty value so the centring effect does not re-run on every render.
const NO_NEARBY: NearbyPlace[] = [];

function MapPanel({
  options,
  destinations,
  selectedHousingId,
  selectedDestinationId,
  routeGeometry,
  nearbyPlaces = NO_NEARBY,
  onSelectHousing,
  detailsHref,
}: MapPanelProps) {
  const mapRef = useRef<MapRef>(null);
  const [popup, setPopup] = useState<OpenPopup | null>(null);
  const [shownCategories, setShownCategories] = useState(() => POI_CATEGORIES.map((c) => c.id));
  const featuredFilter: ExpressionSpecification = [
    "any",
    ...POI_CATEGORIES.filter((c) => shownCategories.includes(c.id)).map((c) => c.filter),
  ];
  const selectedHousing = options.find((option) => option.id === selectedHousingId);

  // Keep the map focused on the selected home, or on the home–destination pair.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const housing = options.find((option) => option.id === selectedHousingId);
    const destination = destinations.find((item) => item.id === selectedDestinationId);
    if (housing && destination) {
      map.fitBounds(
        [
          [housing.location.longitude, housing.location.latitude],
          [destination.coordinates.lng, destination.coordinates.lat],
        ],
        // Extra room on every side so the destination's name label is not cut off at the map edge.
        { padding: { top: 56, bottom: 72, left: 110, right: 110 } },
      );
    } else if (housing && nearbyPlaces.length > 0) {
      // Keep the home and every matched service in view, so the spokes are readable.
      const longitudes = [housing.location.longitude, ...nearbyPlaces.map((item) => item.place.longitude)];
      const latitudes = [housing.location.latitude, ...nearbyPlaces.map((item) => item.place.latitude)];
      map.fitBounds(
        [
          [Math.min(...longitudes), Math.min(...latitudes)],
          [Math.max(...longitudes), Math.max(...latitudes)],
        ],
        { padding: 56 },
      );
    } else if (housing) {
      map.flyTo({ center: [housing.location.longitude, housing.location.latitude], zoom: 14 });
    } else if (destination) {
      // No home picked yet: show the destination together with the homes being compared to it.
      const longitudes = [destination.coordinates.lng, ...options.map((o) => o.location.longitude)];
      const latitudes = [destination.coordinates.lat, ...options.map((o) => o.location.latitude)];
      map.fitBounds(
        [
          [Math.min(...longitudes), Math.min(...latitudes)],
          [Math.max(...longitudes), Math.max(...latitudes)],
        ],
        { padding: 56, maxZoom: 14 },
      );
    }
  }, [options, destinations, selectedHousingId, selectedDestinationId, nearbyPlaces]);

  function handlePoiClick(event: MapLayerMouseEvent) {
    const feature = event.features?.[0];
    // Same name the style prints on the map label.
    const name = feature?.properties?.name_en ?? feature?.properties?.name;
    if (!feature || typeof name !== "string") return;
    setPopup({
      kind: "poi",
      lat: event.lngLat.lat,
      lng: event.lngLat.lng,
      name,
      category: String(feature.properties?.subclass ?? feature.properties?.class ?? "").replaceAll("_", " "),
    });
  }

  const selectedDestination = destinations.find((item) => item.id === selectedDestinationId);

  const popupHousing = popup?.kind === "housing" ? options.find((o) => o.id === popup.id) : undefined;
  const popupDestination =
    popup?.kind === "destination" ? destinations.find((d) => d.id === popup.id) : undefined;

  return (
    <MapErrorBoundary fallback={<div className="map-fallback">The map could not be loaded.</div>}>
      <div className="map-container">
      <div className="map-poi-filters" role="group" aria-label="Places shown on the map">
        {POI_CATEGORIES.map((category) => {
          const shown = shownCategories.includes(category.id);
          return (
            <button
              key={category.id}
              type="button"
              className="map-poi-filter"
              aria-pressed={shown}
              onClick={() =>
                setShownCategories((current) =>
                  shown ? current.filter((id) => id !== category.id) : [...current, category.id],
                )
              }
            >
              {category.label}
            </button>
          );
        })}
      </div>
      <MapGL
        ref={mapRef}
        initialViewState={{ longitude: TAMPERE_CENTER.lng, latitude: TAMPERE_CENTER.lat, zoom: TAMPERE_ZOOM }}
        mapStyle={MAP_STYLE}
        style={{ width: "100%", height: "100%" }}
        // Ctrl/⌘ + scroll zooms; a plain scroll keeps scrolling the page.
        cooperativeGestures
        dragRotate={false}
        interactiveLayerIds={POI_LAYERS}
        onClick={handlePoiClick}
        onLoad={handleLoad}
      >
        <NavigationControl showCompass={false} position="top-left" />

        <Layer
          id={FEATURED_LAYER}
          type="symbol"
          source="openmaptiles"
          source-layer="poi"
          minzoom={POI_MIN_ZOOM}
          filter={featuredFilter}
          layout={{
            "icon-image": ["get", "class"],
            "text-field": ["coalesce", ["get", "name_en"], ["get", "name"]],
            "text-font": ["Noto Sans Italic"],
            "text-size": 12,
            "text-max-width": 9,
            "text-anchor": "top",
            "text-offset": [0, 0.6],
            "text-optional": true,
          }}
          paint={{ "text-color": "#666", "text-halo-color": "#ffffff", "text-halo-width": 1, "text-halo-blur": 0.5 }}
        />

        {routeGeometry && routeGeometry.length > 1 && (
          <Source
            type="geojson"
            data={{
              type: "Feature",
              properties: {},
              geometry: { type: "LineString", coordinates: routeGeometry.map((p) => [p.lng, p.lat]) },
            }}
          >
            <Layer type="line" paint={{ "line-color": accentColor(), "line-width": 4 }} />
          </Source>
        )}

        {/* Straight home-to-destination link until a real route is drawn. */}
        {selectedHousing && selectedDestination && !(routeGeometry && routeGeometry.length > 1) && (
          <Source
            type="geojson"
            data={{
              type: "Feature",
              properties: {},
              geometry: {
                type: "LineString",
                coordinates: [
                  [selectedHousing.location.longitude, selectedHousing.location.latitude],
                  [selectedDestination.coordinates.lng, selectedDestination.coordinates.lat],
                ],
              },
            }}
          >
            <Layer
              type="line"
              paint={{ "line-color": accentColor(), "line-width": 3, "line-dasharray": [2, 1.5], "line-opacity": 0.9 }}
            />
          </Source>
        )}

        {selectedHousing && nearbyPlaces.length > 0 && (
          <Source
            type="geojson"
            data={{
              type: "FeatureCollection",
              features: nearbyPlaces.map((item) => ({
                type: "Feature" as const,
                properties: { color: placeCategoryStyle(item.category).color },
                geometry: {
                  type: "LineString" as const,
                  coordinates: [
                    [selectedHousing.location.longitude, selectedHousing.location.latitude],
                    [item.place.longitude, item.place.latitude],
                  ],
                },
              })),
            }}
          >
            <Layer
              type="line"
              paint={{
                "line-color": ["get", "color"],
                "line-width": 2,
                "line-dasharray": [2, 2],
                "line-opacity": 0.85,
              }}
            />
          </Source>
        )}

        {nearbyPlaces.map((item) => {
          const style = placeCategoryStyle(item.category);
          return (
            <Marker
              key={`${item.category}:${item.place.id}`}
              longitude={item.place.longitude}
              latitude={item.place.latitude}
            >
              <button
                type="button"
                className="map-marker nearby-marker"
                style={{ background: style.color }}
                title={`${item.place.name} — ${item.distance_m} m`}
                aria-label={`${item.place.name}, ${item.distance_m} metres away, ${item.walking_minutes} minute walk`}
                onClick={(event) => {
                  event.stopPropagation();
                  setPopup({
                    kind: "poi",
                    lat: item.place.latitude,
                    lng: item.place.longitude,
                    name: item.place.name,
                    category: `${style.label} · ${item.distance_m} m · ${item.walking_minutes} min walk`,
                  });
                }}
              />
            </Marker>
          );
        })}

        {options.map((option) => {
          const selected = option.id === selectedHousingId;
          return (
            <Marker
              key={option.id}
              longitude={option.location.longitude}
              latitude={option.location.latitude}
              style={{ zIndex: selected ? 2 : 1 }}
            >
              <button
                type="button"
                className={`map-marker housing-marker${selected ? " housing-marker--selected" : ""}`}
                title={option.name}
                aria-label={`${option.name}, ${money(option.total)} per month`}
                aria-pressed={selected}
                onClick={(event) => {
                  event.stopPropagation();
                  onSelectHousing(option.id);
                  setPopup({ kind: "housing", id: option.id });
                }}
              />
            </Marker>
          );
        })}

        {destinations.map((destination) => {
          const selected = destination.id === selectedDestinationId;
          return (
            <Marker
              key={destination.id}
              longitude={destination.coordinates.lng}
              latitude={destination.coordinates.lat}
              style={{ zIndex: 3 }}
            >
              <button
                type="button"
                className={`map-marker destination-marker${selected ? " destination-marker--selected" : ""}`}
                title={destination.displayName}
                aria-label={`Destination: ${destination.displayName}`}
                onClick={(event) => {
                  event.stopPropagation();
                  setPopup({ kind: "destination", id: destination.id });
                }}
              >
                <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                  <path d="M6 21V4h10l-1.5 4L16 12H6" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
                </svg>
                {selected && (
                  <span className="destination-marker__label" aria-hidden="true">
                    {shortDestinationName(destination).split(",")[0]}
                  </span>
                )}
              </button>
            </Marker>
          );
        })}

        {popupHousing && (
          <Popup
            longitude={popupHousing.location.longitude}
            latitude={popupHousing.location.latitude}
            offset={12}
            onClose={() => setPopup(null)}
          >
            <span className="marker-popup__institution">{popupHousing.name}</span>
            <span className="marker-popup__campus">{popupHousing.location.address}</span>
            <span className="marker-popup__price">{money(popupHousing.total)} / month</span>
            {detailsHref && (
              <Link className="marker-popup__link" to={detailsHref(popupHousing.id)}>
                View details
              </Link>
            )}
          </Popup>
        )}

        {popupDestination && (
          <Popup
            longitude={popupDestination.coordinates.lng}
            latitude={popupDestination.coordinates.lat}
            offset={10}
            onClose={() => setPopup(null)}
          >
            <span className="marker-popup__institution">{popupDestination.institution}</span>
            <span className="marker-popup__campus">{popupDestination.campus}</span>
          </Popup>
        )}

        {popup?.kind === "poi" && (
          <Popup longitude={popup.lng} latitude={popup.lat} offset={8} onClose={() => setPopup(null)}>
            <span className="marker-popup__institution">{popup.name}</span>
            {popup.category && <span className="marker-popup__campus marker-popup__category">{popup.category}</span>}
          </Popup>
        )}
      </MapGL>
      </div>
    </MapErrorBoundary>
  );
}

export default MapPanel;
