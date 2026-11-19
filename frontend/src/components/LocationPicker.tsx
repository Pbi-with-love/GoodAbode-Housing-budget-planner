import { useEffect, useId } from "react";
import {
  CircleMarker,
  MapContainer,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { TAMPERE_CENTER, tileProvider } from "../data/mapConfig";
import "./LocationPicker.css";

export type MapPosition = { latitude: number; longitude: number };

type Props = {
  value: MapPosition | null;
  onChange: (position: MapPosition) => void;
};

function PickPoint({
  onChange,
  helpId,
}: Pick<Props, "onChange"> & { helpId: string }) {
  const map = useMap();
  useMapEvents({
    click: ({ latlng }) =>
      onChange({ latitude: latlng.lat, longitude: latlng.lng }),
    keydown: ({ originalEvent }) => {
      if (originalEvent.key !== "Enter") return;
      originalEvent.preventDefault();
      const position = map.getCenter();
      onChange({ latitude: position.lat, longitude: position.lng });
    },
  });
  useEffect(() => {
    const container = map.getContainer();
    container.setAttribute("role", "region");
    container.setAttribute("aria-label", "Choose location on map");
    container.setAttribute("aria-describedby", helpId);
  }, [map, helpId]);
  return null;
}

export default function LocationPicker({ value, onChange }: Props) {
  const helpId = useId();
  return (
    <div className="location-picker" role="group" aria-label="Location on map">
      <MapContainer
        className="location-picker__map"
        center={
          value
            ? [value.latitude, value.longitude]
            : [TAMPERE_CENTER.lat, TAMPERE_CENTER.lng]
        }
        zoom={value ? 16 : 12}
        scrollWheelZoom={false}
      >
        <TileLayer
          url={tileProvider.url}
          attribution={tileProvider.attribution}
        />
        <PickPoint onChange={onChange} helpId={helpId} />
        {value && (
          <CircleMarker
            center={[value.latitude, value.longitude]}
            radius={9}
            pathOptions={{
              color: "#fff",
              fillColor: "var(--accent)",
              fillOpacity: 1,
              weight: 3,
            }}
          />
        )}
      </MapContainer>
      <p id={helpId} className="location-picker__help">
        Click to place the pin, or use arrow keys and press Enter.
      </p>
      <p className="location-picker__status" role="status">
        {value ? "Pin selected" : "No pin selected"}
      </p>
    </div>
  );
}
