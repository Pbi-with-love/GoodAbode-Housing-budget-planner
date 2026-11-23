import { useEffect, useState } from "react";
import MapPanel from "../MapPanel";
import { destinations } from "../../data/destinations";
import {
  listingDetailHref,
  money,
  placeCategoryStyle,
  type HousingOption,
  type NearbyPlace,
} from "../../lib/housing";
import {
  fetchDrivingRoute,
  type DrivingRoute,
} from "../../services/routingService";
import "./TampereMap.css";

type TampereMapProps = {
  options: HousingOption[];
  selectedHousingId: string | null;
  selectedDestinationId?: string;
  onSelectHousing: (id: string) => void;
};

// Stable empty value: the map effect must not restart when a home has no matches.
const NO_NEARBY: NearbyPlace[] = [];

export default function TampereMap({
  options,
  selectedHousingId,
  selectedDestinationId = "",
  onSelectHousing,
}: TampereMapProps) {
  const housing = options.find((option) => option.id === selectedHousingId);
  const nearby = housing?.nearby ?? NO_NEARBY;
  const destination = destinations.find(
    (item) => item.id === selectedDestinationId,
  );
  const pairKey =
    housing && destination
      ? `${housing.id}:${housing.location.latitude}:${housing.location.longitude}:${destination.id}`
      : "";
  const [requestedPair, setRequestedPair] = useState("");
  const [result, setResult] = useState<{
    key: string;
    route?: DrivingRoute;
    error?: string;
  }>({ key: "" });
  const active = requestedPair !== "" && requestedPair === pairKey;
  const route = active && result.key === pairKey ? result.route : undefined;
  const error = active && result.key === pairKey ? result.error : undefined;
  const latitude = housing?.location.latitude;
  const longitude = housing?.location.longitude;
  const destinationLat = destination?.coordinates.lat;
  const destinationLng = destination?.coordinates.lng;

  useEffect(() => {
    if (
      !active ||
      latitude === undefined ||
      longitude === undefined ||
      destinationLat === undefined ||
      destinationLng === undefined
    )
      return;
    const controller = new AbortController();
    fetchDrivingRoute(
      { lat: latitude, lng: longitude },
      { lat: destinationLat, lng: destinationLng },
      controller.signal,
    )
      .then((route) => setResult({ key: pairKey, route }))
      .catch((err: unknown) => {
        if (!controller.signal.aborted)
          setResult({
            key: pairKey,
            error:
              err instanceof Error
                ? err.message
                : "Driving route unavailable. Please try again.",
          });
      });
    return () => controller.abort();
  }, [active, pairKey, latitude, longitude, destinationLat, destinationLng]);

  return (
    <div className="tampere-map">
      <MapPanel
        options={options}
        destinations={destination ? [destination] : []}
        selectedHousingId={selectedHousingId}
        selectedDestinationId={selectedDestinationId}
        routeGeometry={route?.geometry}
        nearbyPlaces={nearby}
        onSelectHousing={onSelectHousing}
        detailsHref={(housingId) => listingDetailHref(housingId, selectedDestinationId)}
      />
      {housing && (
        <section
          className="explore-map-details"
          aria-label="Selected home details"
        >
          <div className="explore-map-details__heading">
            <h2>{housing.name}</h2>
            <button
              type="button"
              aria-label="Close home details"
              onClick={() => onSelectHousing("")}
            >
              ×
            </button>
          </div>
          <p>
            {housing.location.address}, {housing.location.city}
          </p>
          <p>
            <strong>{money(housing.total)} / month</strong> · Rent{" "}
            {money(housing.rent)}, utilities {money(housing.utilities)},
            internet {money(housing.internet)}
          </p>
          {nearby.length > 0 && (
            <div className="explore-map-details__nearby">
              <h3>Nearby services</h3>
              <ul>
                {nearby.map((item) => {
                  const style = placeCategoryStyle(item.category);
                  return (
                    <li key={`${item.category}:${item.place.id}`}>
                      <span
                        className="explore-map-details__dot"
                        style={{ background: style.color }}
                        aria-hidden="true"
                      />
                      <span>
                        <strong>{item.place.name}</strong> — {item.distance_m} m,
                        about {item.walking_minutes} min walk
                      </span>
                    </li>
                  );
                })}
              </ul>
              <p className="explore-map-details__note">
                The dashed lines on the map run from this home to each matched
                service.
              </p>
            </div>
          )}
          <p>
            <strong>Start:</strong> {housing.location.address}
            <br />
            <strong>Destination:</strong>{" "}
            {destination?.displayName ??
              "Choose a destination above and press Search."}
          </p>
          {destination && (
            <button
              type="button"
              onClick={() => {
                setResult({ key: "" });
                setRequestedPair(active ? "" : pairKey);
              }}
            >
              {active ? "Hide route" : "Show driving route"}
            </button>
          )}
          {active && !route && !error && (
            <p role="status">Finding driving route…</p>
          )}
          {error && <p role="alert">{error} Hide the route and try again.</p>}
          {route && (
            <p role="status">
              Driving route: {(route.distanceMetres / 1000).toFixed(1)} km,
              about {Math.ceil(route.durationSeconds / 60)} min.
            </p>
          )}
          <p className="explore-map-details__note">
            Calculated using road data from OSRM. Estimated driving time
            excludes live traffic. Bus and tram routes are not currently
            supported.
          </p>
        </section>
      )}
    </div>
  );
}
