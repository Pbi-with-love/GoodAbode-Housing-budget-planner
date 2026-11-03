import { useRef } from "react";
import type { Map as LeafletMap } from "leaflet";
import { CircleMarker, MapContainer, TileLayer, useMapEvents } from "react-leaflet";
import { TAMPERE_CENTER, tileProvider } from "../data/mapConfig";
import "./LocationPicker.css";

export type MapPosition = { latitude: number; longitude: number };

type Props = {
  value: MapPosition | null;
  onChange: (position: MapPosition) => void;
};

function PickPoint({ onChange }: Pick<Props, "onChange">) {
  useMapEvents({ click: ({ latlng }) => onChange({ latitude: latlng.lat, longitude: latlng.lng }) });
  return null;
}

function LocationPicker({ value, onChange }: Props) {
  const map = useRef<LeafletMap | null>(null);

  return (
    <div className="location-picker" role="group" aria-label="Location on map">
      <MapContainer
        ref={map}
        className="location-picker__map"
        center={value ? [value.latitude, value.longitude] : [TAMPERE_CENTER.lat, TAMPERE_CENTER.lng]}
        zoom={value ? 16 : 12}
        scrollWheelZoom={false}
      >
        <TileLayer url={tileProvider.url} attribution={tileProvider.attribution} />
        <PickPoint onChange={onChange} />
        {value && <CircleMarker center={[value.latitude, value.longitude]} radius={9} pathOptions={{ color: "#fff", fillColor: "#6d3bff", fillOpacity: 1, weight: 3 }} />}
      </MapContainer>
      <div className="location-picker__actions">
        <p role="status">{value ? "Location selected" : "Choose the property's position"}</p>
        <button type="button" className="secondary" onClick={() => {
          const centre = map.current?.getCenter();
          if (centre) onChange({ latitude: centre.lat, longitude: centre.lng });
        }}>Use map centre</button>
      </div>
    </div>
  );
}

export default LocationPicker;
