import type { CommuteRoute, Destination } from "../types/transport";

type DestinationCardProps = {
  destination: Destination;
  route?: CommuteRoute;
  selected: boolean;
  onSelect: (id: string) => void;
};

function DestinationCard({
  destination,
  route,
  selected,
  onSelect,
}: DestinationCardProps) {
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
      <span className="destination-card__duration">
        {route ? `${route.durationMinutes} min` : "No route"}
      </span>
    </button>
  );
}

export default DestinationCard;
