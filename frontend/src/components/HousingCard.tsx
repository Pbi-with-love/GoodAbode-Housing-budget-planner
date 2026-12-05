import { Link } from "react-router-dom";
import { resolveDestination } from "../data/destinations";
import { estimateCommute, formatCommuteSummary } from "../lib/commute";
import { listingDetailHref, money, type HousingOption } from "../lib/housing";
import HousingAffordability from "./HousingAffordability";
import CardImage from "./CardImage";
import FavoriteButton from "./FavoriteButton";
type HousingCardProps = {
  option: HousingOption;
  selected: boolean;
  onSelect: (id: string) => void;
  showAffordability?: boolean;
  compared?: boolean;
  comparisonDisabled?: boolean;
  onToggleComparison?: (id: string) => void;
  selectedDestinationId?: string;
};

function HousingCard({ option, selected, onSelect, showAffordability, compared, comparisonDisabled, onToggleComparison, selectedDestinationId }: HousingCardProps) {
  const destination = selectedDestinationId
    ? resolveDestination(selectedDestinationId)
    : undefined;
  const commute = destination
    ? estimateCommute(option.location, destination)
    : null;

  return (
    <article
      className={`housing-card${selected ? " housing-card--selected" : ""}`}
    >
      <button
        type="button"
        className="housing-card__select"
        onClick={() => onSelect(option.id)}
        aria-pressed={selected}
        aria-label={`Select ${option.name}`}
      >
        <div className="housing-card__media">
          <CardImage
            images={option.images}
            alt={`${option.name} in ${option.location.city}`}
            placeholderClassName="housing-card__image-placeholder"
            placeholderText="No image available"
          />
        </div>

        <div className="housing-card__content">
          <div className="housing-card__heading">
            <h3>{option.name}</h3>
          </div>

          <p className="housing-card__address">
            {option.location.address}, {option.location.city}
          </p>

          <dl className="housing-card__facts">
            <div>
              <dt>Bedrooms</dt>
              <dd>{option.bedrooms === 0 ? "Studio" : option.bedrooms}</dd>
            </div>
            <div>
              <dt>Bathrooms</dt>
              <dd>{option.bathrooms}</dd>
            </div>
            <div>
              <dt>Size</dt>
              <dd>{option.size_m2} m²</dd>
            </div>
          </dl>

          <dl className="housing-card__costs">
            <div>
              <dt>Rent</dt>
              <dd>{money(option.rent)}</dd>
            </div>
            <div>
              <dt>Utilities</dt>
              <dd>{money(option.utilities)}</dd>
            </div>
            <div>
              <dt>Internet</dt>
              <dd>{money(option.internet)}</dd>
            </div>
          </dl>

          <div className="housing-card__total">
            <span>Monthly housing total</span>
            <strong>{money(option.total)} / month</strong>
          </div>

          {showAffordability && <HousingAffordability option={option} />}

          {commute && (
            <p className="housing-card__commute">
              <svg
                className="housing-card__commute-icon"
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
        </div>
      </button>
      <FavoriteButton housingId={option.id} name={option.name} />
      <div className="housing-card__actions">
        <Link
          className="housing-card__details-link"
          to={listingDetailHref(option.id, selectedDestinationId)}
        >
          View details
        </Link>
        {onToggleComparison && (
          <label className="housing-card__compare">
            <input type="checkbox" checked={compared ?? false} disabled={comparisonDisabled && !compared} onChange={() => onToggleComparison(option.id)} aria-label={`Compare ${option.name}`} />
            {/* Short visible label keeps both card footers on one line; the input keeps the full name. */}
            Compare
          </label>
        )}
      </div>
    </article>
  );
}

export default HousingCard;
