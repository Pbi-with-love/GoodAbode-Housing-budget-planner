import type { CommuteRoute, Destination } from "../types/transport";

type DestinationCardProps = {
  destination: Destination;
  route?: CommuteRoute;
  loading?: boolean;
  selected: boolean;
  onSelect: (id: string) => void;
};

function DestinationCard({
  destination,
  route,
  loading = false,
  selected,
  onSelect,
}: DestinationCardProps) {
  const duration = loading ? "…" : route ? `${route.durationMinutes} min` : "No route";

  return (
    <button
      type="button"
      className={`destination-card${
        selected ? " destination-card--selected" : ""
      }`}
      onClick={() => onSelect(destination.id)}
      aria-pressed={selected}
    >
      <span className="destination-card__names">
        <span className="destination-card__institution">
          {destination.institution}
        </span>
        <span className="destination-card__campus">{destination.campus}</span>
      </span>
      <span className="destination-card__duration">{duration}</span>
    </button>
  );
}

export default DestinationCard;
