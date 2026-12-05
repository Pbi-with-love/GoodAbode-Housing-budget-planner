import { resolveDestination } from "../data/destinations";
import { shortDestinationName } from "../lib/commute";
import type { HousingOption } from "../lib/housing";
import HousingCard from "./HousingCard";

export type HousingListStatus = "loading" | "success" | "error";

export type HousingSortOption = "default" | "price_asc" | "nearest";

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
  sortBy?: HousingSortOption;
  onSortChange?: (sort: HousingSortOption) => void;
  isRecommended?: boolean;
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
  sortBy = "default",
  onSortChange,
  isRecommended = false,
}: HousingListProps) {
  const destination = selectedDestinationId
    ? resolveDestination(selectedDestinationId)
    : undefined;

  return (
    <section
      className="housing-results"
      aria-labelledby="housing-results-title"
    >
      <div className="housing-results__header">
        <div>
          <p className="eyebrow">Available housing</p>
          <h2 id="housing-results-title" aria-live="polite">
            {status === "success"
              ? resultLabel(options.length)
              : "Housing options"}
          </h2>
        </div>

        {onSortChange && status === "success" && options.length > 0 && (
          <div className="housing-results__sort">
            <label htmlFor="housing-sort">Sort</label>
            <select
              id="housing-sort"
              value={sortBy === "nearest" && !destination ? "default" : sortBy}
              onChange={(event) =>
                onSortChange(event.target.value as HousingSortOption)
              }
            >
              <option value="default">
                {isRecommended ? "Recommended" : "Newest"}
              </option>
              <option value="price_asc">Price: low to high</option>
              {destination && (
                <option value="nearest">
                  Nearest to {shortDestinationName(destination)}
                </option>
              )}
            </select>
          </div>
        )}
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
