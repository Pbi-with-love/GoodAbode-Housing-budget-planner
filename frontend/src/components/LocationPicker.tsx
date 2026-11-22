import { useId, useRef } from "react";
import { Map as MapGL, Marker, NavigationControl, type MapRef } from "react-map-gl/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";
import { MAP_STYLE, TAMPERE_CENTER } from "../data/mapConfig";
import "./LocationPicker.css";

export type MapPosition = { latitude: number; longitude: number };

type Props = {
  value: MapPosition | null;
  onChange: (position: MapPosition) => void;
};

export default function LocationPicker({ value, onChange }: Props) {
  const helpId = useId();
  const mapRef = useRef<MapRef>(null);

  return (
    <div className="location-picker" role="group" aria-label="Location on map">
      <div
        className="location-picker__map"
        role="region"
        aria-label="Choose location on map"
        aria-describedby={helpId}
        onKeyDown={(event) => {
          // Arrow keys pan the map (MapLibre keyboard handler); Enter drops the pin at the centre.
          if (event.key !== "Enter" || !mapRef.current) return;
          event.preventDefault();
          const center = mapRef.current.getCenter();
          onChange({ latitude: center.lat, longitude: center.lng });
        }}
      >
        <MapGL
          ref={mapRef}
          initialViewState={{
            longitude: value?.longitude ?? TAMPERE_CENTER.lng,
            latitude: value?.latitude ?? TAMPERE_CENTER.lat,
            zoom: value ? 16 : 12,
          }}
          mapStyle={MAP_STYLE}
          style={{ width: "100%", height: "100%" }}
          scrollZoom={false}
          dragRotate={false}
          onClick={({ lngLat }) => onChange({ latitude: lngLat.lat, longitude: lngLat.lng })}
        >
          <NavigationControl showCompass={false} position="top-left" />
          {value && (
            <Marker longitude={value.longitude} latitude={value.latitude}>
              <span className="location-picker__pin" aria-hidden="true" />
            </Marker>
          )}
        </MapGL>
      </div>
      <p id={helpId} className="location-picker__help">
        Click to place the pin, or use arrow keys and press Enter.
      </p>
      <p className="location-picker__status" role="status">
        {value ? "Pin selected" : "No pin selected"}
      </p>
    </div>
  );
}
