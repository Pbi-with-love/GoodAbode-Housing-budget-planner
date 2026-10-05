import type { CommuteRoute, Destination, TransportMode } from "../types/transport";
import TransportIcon from "./TransportIcon";

type RouteSummaryProps = {
  route: CommuteRoute;
  destination: Destination;
};

function legLabel(
  mode: TransportMode,
  index: number,
  modes: TransportMode[],
  walkingMinutes: number,
): string {
  if (mode === "walk") {
    const firstWalk = modes.indexOf("walk") === index;
    return firstWalk ? `Walk ${walkingMinutes} min` : "Walk";
  }
  return mode === "tram" ? "Tram" : "Bus";
}

function RouteSummary({ route, destination }: RouteSummaryProps) {
  const transfers =
    route.transfers === 0
      ? "No transfers"
      : `${route.transfers} ${route.transfers === 1 ? "transfer" : "transfers"}`;

  return (
    <div className="route-summary">
      <div className="route-summary__heading">
        <span className="route-summary__institution">
          {destination.institution}
        </span>
        <span className="route-summary__campus">{destination.campus}</span>
      </div>
      <p className="route-summary__duration">{route.durationMinutes} min</p>
      <p className="route-summary__legs">
        {route.modes.map((mode, index) => (
          <span key={index} className="route-summary__leg">
            {index > 0 && (
              <span className="route-summary__arrow" aria-hidden="true">
                →
              </span>
            )}
            <TransportIcon mode={mode} />
            <span>{legLabel(mode, index, route.modes, route.walkingMinutes)}</span>
          </span>
        ))}
      </p>
      <p className="route-summary__meta">{transfers}</p>
    </div>
  );
}

export default RouteSummary;
