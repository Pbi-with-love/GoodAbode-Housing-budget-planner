import type { HousingOption } from "../lib/housing";
import HousingCard from "./HousingCard";

export type HousingListStatus = "loading" | "success" | "error";

type HousingListProps = {
  options: HousingOption[];
  selectedHousingId: string | null;
  status: HousingListStatus;
  errorMessage: string;
  onSelect: (id: string) => void;
  onRetry: () => void;
  showAffordability?: boolean;
  comparedIds?: string[];
  onToggleComparison?: (id: string) => void;
  selectedDestinationId?: string;
};

function resultLabel(count: number): string {
  return count === 1 ? "1 housing option" : `${count} housing options`;
}

function HousingList({
  options,
  selectedHousingId,
  status,
  errorMessage,
  onSelect,
  onRetry,
  showAffordability,
  comparedIds = [],
  onToggleComparison,
  selectedDestinationId,
}: HousingListProps) {
  return (
    <section
      className="housing-results"
      aria-labelledby="housing-results-title"
    >
      <div className="housing-results__header">
        <div>
          <p className="eyebrow">Available housing</p>
          <h2 id="housing-results-title">
            {status === "success"
              ? resultLabel(options.length)
              : "Housing options"}
          </h2>
        </div>
      </div>

      {status === "loading" && (
        <p className="housing-results__message" role="status">
          Loading housing options…
        </p>
      )}

      {status === "error" && (
        <div className="housing-results__message" role="alert">
          <p>{errorMessage || "Unable to load housing options."}</p>

          <button type="button" className="secondary" onClick={onRetry}>
            Try again
          </button>
        </div>
      )}

      {status === "success" && options.length === 0 && (
        <div className="housing-results__message">
          <h3>No housing options found</h3>
          <p>Try changing the search or add a housing option.</p>
        </div>
      )}

      {status === "success" && options.length > 0 && (
        <div className="housing-list">
          {options.map((option) => (
            <HousingCard
              key={option.id}
              option={option}
              selected={option.id === selectedHousingId}
              onSelect={onSelect}
              showAffordability={showAffordability}
              compared={comparedIds.includes(option.id)}
              comparisonDisabled={comparedIds.length >= 3}
              onToggleComparison={onToggleComparison}
              selectedDestinationId={selectedDestinationId}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export default HousingList;
