import { Link } from "react-router-dom";
import { resolveDestination } from "../data/destinations";
import { estimateCommute, formatCommuteSummary } from "../lib/commute";
import {
  listingDetailHref,
  money,
  type RecommendedOption,
} from "../lib/housing";
import "./RecommendedHomes.css";

type RecommendedHomesProps = {
  items: RecommendedOption[];
  total: number;
  loading: boolean;
  errorMessage: string;
  onSelect: (id: string) => void;
  selectedDestinationId?: string;
};

function RecommendedHomes({
  items,
  total,
  loading,
  errorMessage,
  onSelect,
  selectedDestinationId,
}: RecommendedHomesProps) {
  const destination = selectedDestinationId
    ? resolveDestination(selectedDestinationId)
    : undefined;

  return (
    <section
      className="recommendations"
      aria-labelledby="recommendations-title"
      aria-busy={loading}
    >
      <div className="recommendations__heading">
        <p className="eyebrow">Recommended for you</p>
        <h2 id="recommendations-title">Homes that match your preferences</h2>
        <p className="recommendations__note">
          Ranked by how close each home is to the services you chose, then by how
          it fits your monthly budget.
        </p>
      </div>

      {loading && (
        <p className="recommendations__message" role="status">
          Scoring homes against your preferences…
        </p>
      )}

      {!loading && errorMessage && (
        <p className="recommendations__message" role="alert">
          {errorMessage}
        </p>
      )}

      {!loading && !errorMessage && items.length === 0 && (
        <p className="recommendations__message">
          No published home is within reach of every preference. Widen the
          radius or choose fewer services.
        </p>
      )}

      {!loading && !errorMessage && items.length > 0 && (
        <>
          <ul className="recommendations__list">
            {items.slice(0, 3).map((option) => {
              const commute = destination
                ? estimateCommute(option.location, destination)
                : null;

              return (
                <li key={option.id} className="recommendation">
                  <div className="recommendation__heading">
                    <h3>{option.name}</h3>
                    <span
                      className="recommendation__score"
                      aria-label={`Match score ${option.recommendation.score} of 100`}
                    >
                      {option.recommendation.score}/100
                    </span>
                  </div>

                  <p className="recommendation__address">
                    {option.location.address}, {option.location.city}
                  </p>
                  <p className="recommendation__cost">
                    {money(option.total)} / month
                  </p>

                  {commute && (
                    <p className="recommendation__commute">
                      <svg
                        className="recommendation__commute-icon"
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Z" />
                        <circle cx="12" cy="10" r="2.5" />
                      </svg>
                      <span>{formatCommuteSummary(commute)}</span>
                    </p>
                  )}

                  <ul className="recommendation__reasons">
                    {option.recommendation.reasons.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>

                  <div className="recommendation__actions">
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => onSelect(option.id)}
                    >
                      Show services on the map
                    </button>
                    <Link
                      to={listingDetailHref(option.id, selectedDestinationId)}
                    >
                      View details
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>

          {total > 3 && (
            <p className="recommendations__more">
              {total - 3} more matching{" "}
              {total - 3 === 1 ? "home" : "homes"} in the list below.
            </p>
          )}
        </>
      )}
    </section>
  );
}

export default RecommendedHomes;
