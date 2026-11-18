import { Component, useEffect, type ReactNode } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";
import { money, type HousingOption } from "../lib/housing";
import type { Destination, RoutePoint } from "../types/transport";
import { TAMPERE_CENTER, TAMPERE_ZOOM, tileProvider } from "../data/mapConfig";

type MapPanelProps = {
  options: HousingOption[];
  destinations: Destination[];
  selectedHousingId: string | null;
  selectedDestinationId: string | null;
  /** Optional route geometry; rendered as a polyline once the backend provides it. */
  routeGeometry?: RoutePoint[];
  onSelectHousing: (id: string) => void;
};

function housingIcon(selected: boolean) {
  return L.divIcon({
    className: `leaflet-marker housing-marker${
      selected ? " housing-marker--selected" : ""
    }`,
    iconSize: selected ? [18, 18] : [14, 14],
    iconAnchor: selected ? [9, 9] : [7, 7],
  });
}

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

type MapFocusProps = {
  options: HousingOption[];
  destinations: Destination[];
  selectedHousingId: string | null;
  selectedDestinationId: string | null;
};

function MapFocus({
  options,
  destinations,
  selectedHousingId,
  selectedDestinationId,
}: MapFocusProps) {
  const map = useMap();

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      map.invalidateSize();
    }, 0);

    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => map.invalidateSize());
    observer?.observe(map.getContainer());
    return () => { window.clearTimeout(timeoutId); observer?.disconnect(); };
  }, [map]);

  useEffect(() => {
    const housing = options.find((option) => option.id === selectedHousingId);

    const destination = destinations.find(
      (item) => item.id === selectedDestinationId,
    );

    if (housing && destination) {
      map.fitBounds(
        L.latLngBounds(
          [housing.location.latitude, housing.location.longitude],
          [destination.coordinates.lat, destination.coordinates.lng],
        ),
        { padding: [48, 48] },
      );

      return;
    }

    if (housing) {
      map.setView([housing.location.latitude, housing.location.longitude], 14);
    }
  }, [map, options, destinations, selectedHousingId, selectedDestinationId]);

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
  options,
  destinations,
  selectedHousingId,
  selectedDestinationId,
  routeGeometry,
  onSelectHousing,
}: MapPanelProps) {
  return (
    <MapErrorBoundary
      fallback={
        <div className="map-fallback">The map could not be loaded.</div>
      }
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

        {options.map((option) => (
          <Marker
            key={option.id}
            position={[option.location.latitude, option.location.longitude]}
            icon={housingIcon(option.id === selectedHousingId)}
            title={option.name}
            alt={option.name}
            eventHandlers={{
              click: () => onSelectHousing(option.id),
            }}
          >
            <Popup>
              <span className="marker-popup__institution">{option.name}</span>

              <span className="marker-popup__campus">
                {option.location.address}
              </span>

              <span className="marker-popup__price">
                {money(option.total)} / month
              </span>
            </Popup>
          </Marker>
        ))}

        {destinations.map((destination) => (
          <Marker
            key={destination.id}
            position={[
              destination.coordinates.lat,
              destination.coordinates.lng,
            ]}
            icon={destinationIcon(destination.id === selectedDestinationId)}
            title={destination.displayName}
            alt={destination.displayName}
          >
            <Popup>
              <span className="marker-popup__institution">
                {destination.institution}
              </span>
              <span className="marker-popup__campus">{destination.campus}</span>
            </Popup>
          </Marker>
        ))}

        {routeGeometry && routeGeometry.length > 1 && (
          <Polyline pathOptions={{ color: "var(--accent)" }}
            positions={routeGeometry.map((point) => [point.lat, point.lng])}
          />
        )}

        <MapFocus
          options={options}
          destinations={destinations}
          selectedHousingId={selectedHousingId}
          selectedDestinationId={selectedDestinationId}
        />
      </MapContainer>
    </MapErrorBoundary>
  );
}

export default MapPanel;
