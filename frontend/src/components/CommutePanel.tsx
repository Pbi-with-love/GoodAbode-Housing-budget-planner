import { useEffect, useState } from "react";
import type { CommuteRoute, Destination, GeoPoint } from "../types/transport";
import { getRoutes } from "../services/transportService";
import DestinationCard from "./DestinationCard";
import RouteSummary from "./RouteSummary";

type CommutePanelProps = {
  destinations: Destination[];
  housingLocation: GeoPoint | null;
  selectedDestinationId: string | null;
  onSelectDestination: (id: string) => void;
};

type LoadState =
  | { status: "loading" }
  | { status: "success"; routes: CommuteRoute[] }
  | { status: "error" };

function CommutePanel({
  destinations,
  housingLocation,
  selectedDestinationId,
  onSelectDestination,
}: CommutePanelProps) {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    getRoutes(housingLocation)
      .then((routes) => {
        if (!cancelled) {
          setState({ status: "success", routes });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setState({ status: "error" });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [housingLocation, reloadKey]);

  function retry() {
    setState({ status: "loading" });
    setReloadKey((n) => n + 1);
  }

  const selectedDestination = destinations.find(
    (d) => d.id === selectedDestinationId,
  );
  const selectedRoute =
    state.status === "success"
      ? state.routes.find((r) => r.destinationId === selectedDestinationId)
      : undefined;

  return (
    <section className="section commute" aria-label="Commute">
      <h3>Commute</h3>
      <p className="demo-note">
        <span className="demo-badge">Sample data</span> Travel times are
        illustrative until the live transit feed is connected.
      </p>

      {state.status === "error" ? (
        <div className="commute-note" role="status">
          <p>Unable to load routes.</p>
          <button type="button" className="secondary" onClick={retry}>
            Retry
          </button>
        </div>
      ) : (
        <>
          <div className="destination-list">
            {destinations.map((destination) => (
              <DestinationCard
                key={destination.id}
                destination={destination}
                route={
                  state.status === "success"
                    ? state.routes.find(
                        (r) => r.destinationId === destination.id,
                      )
                    : undefined
                }
                loading={state.status === "loading"}
                selected={destination.id === selectedDestinationId}
                onSelect={onSelectDestination}
              />
            ))}
          </div>

          {state.status === "loading" ? (
            <p className="commute-note" role="status">
              Loading routes…
            </p>
          ) : selectedDestination && selectedRoute ? (
            <RouteSummary
              route={selectedRoute}
              destination={selectedDestination}
            />
          ) : selectedDestination ? (
            <p className="commute-note">No route available.</p>
          ) : (
            <p className="commute-note">
              Select a destination to see the route.
            </p>
          )}
        </>
      )}
    </section>
  );
}

export default CommutePanel;
