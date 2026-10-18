import { Component, useEffect, type ReactNode } from "react";
import L from "leaflet";
import {
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";
import type { Destination, GeoPoint, RoutePoint } from "../types/transport";
import { TAMPERE_CENTER, TAMPERE_ZOOM, tileProvider } from "../data/mapConfig";

type MapPanelProps = {
  /** Null until a housing option exists; then the stored coordinates are used. */
  housingLocation: GeoPoint | null;
  destinations: Destination[];
  selectedDestinationId: string | null;
  /** Optional route geometry; rendered as a polyline once the backend provides it. */
  routeGeometry?: RoutePoint[];
  housingName?: string;
};

const HOUSING_ICON = L.divIcon({
  className: "leaflet-marker housing-marker",
  iconSize: [16, 16],
  iconAnchor: [8, 8],
});

function destinationIcon(selected: boolean) {
  return L.divIcon({
    className: `leaflet-marker destination-marker${
      selected ? " destination-marker--selected" : ""
    }`,
    iconSize: selected ? [14, 14] : [10, 10],
    iconAnchor: selected ? [7, 7] : [5, 5],
  });
}

/** Keeps the map focused: re-measures once on mount and fits the selected pair. */
function MapFocus({
  housingLocation,
  destinations,
  selectedDestinationId,
}: {
  housingLocation: GeoPoint | null;
  destinations: Destination[];
  selectedDestinationId: string | null;
}) {
  const map = useMap();

  // Leaflet sometimes measures the container before the layout has settled;
  // nudge it once after mount so the map fills its box.
  useEffect(() => {
    const id = window.setTimeout(() => map.invalidateSize(), 0);
    return () => window.clearTimeout(id);
  }, [map]);

  useEffect(() => {
    const selected = destinations.find((d) => d.id === selectedDestinationId);
    if (!selected) {
      return;
    }
    if (housingLocation) {
      map.fitBounds(
        L.latLngBounds(
          [housingLocation.lat, housingLocation.lng],
          [selected.coordinates.lat, selected.coordinates.lng],
        ),
        { padding: [48, 48] },
      );
    } else {
      map.setView([selected.coordinates.lat, selected.coordinates.lng], 14);
    }
  }, [map, housingLocation, destinations, selectedDestinationId]);

  return null;
}

// A minimal error boundary so a failed map never takes down the rest of the page.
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

function MapPanel({
  housingLocation,
  destinations,
  selectedDestinationId,
  routeGeometry,
  housingName,
}: MapPanelProps) {
  return (
    <MapErrorBoundary
      fallback={<div className="map-fallback">The map could not be loaded.</div>}
    >
      <div
        className="map-region"
        role="region"
        aria-label="Map of the housing option and university campuses"
      >
        <MapContainer
          className="map-container"
          center={[TAMPERE_CENTER.lat, TAMPERE_CENTER.lng]}
          zoom={TAMPERE_ZOOM}
          scrollWheelZoom={false}
        >
          <TileLayer
            url={tileProvider.url}
            attribution={tileProvider.attribution}
            maxZoom={tileProvider.maxZoom}
          />

          {housingLocation && (
            <Marker
              position={[housingLocation.lat, housingLocation.lng]}
              icon={HOUSING_ICON}
            >
              <Popup>{housingName ?? "Your housing"}</Popup>
            </Marker>
          )}

          {destinations.map((destination) => (
            <Marker
              key={destination.id}
              position={[
                destination.coordinates.lat,
                destination.coordinates.lng,
              ]}
              icon={destinationIcon(
                destination.id === selectedDestinationId,
              )}
            >
              <Popup>
                <span className="marker-popup__institution">
                  {destination.institution}
                </span>
                <span className="marker-popup__campus">
                  {destination.campus}
                </span>
              </Popup>
            </Marker>
          ))}

          {routeGeometry && routeGeometry.length > 1 && (
            <Polyline
              positions={routeGeometry.map((point) => [point.lat, point.lng])}
            />
          )}

          <MapFocus
            housingLocation={housingLocation}
            destinations={destinations}
            selectedDestinationId={selectedDestinationId}
          />
        </MapContainer>
      </div>

      {/* The canvas is not readable by assistive technology, so the same
          locations are listed as text. */}
      <ul className="visually-hidden">
        {housingLocation && <li>Housing option at the map pin</li>}
        {destinations.map((destination) => (
          <li key={destination.id}>
            {destination.displayName}
            {destination.id === selectedDestinationId ? " (selected)" : ""}
          </li>
        ))}
      </ul>
    </MapErrorBoundary>
  );
}

export default MapPanel;
