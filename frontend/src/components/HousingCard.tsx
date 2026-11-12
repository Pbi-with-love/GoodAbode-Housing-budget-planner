import { money, type HousingOption } from "../lib/housing";
import HousingAffordability from "./HousingAffordability";
import FavoriteButton from "./FavoriteButton";
type HousingCardProps = {
  option: HousingOption;
  selected: boolean;
  onSelect: (id: string) => void;
  showAffordability?: boolean;
  compared?: boolean;
  comparisonDisabled?: boolean;
  onToggleComparison?: (id: string) => void;
};

function HousingCard({ option, selected, onSelect, showAffordability, compared, comparisonDisabled, onToggleComparison }: HousingCardProps) {
  const imageUrl = option.images[0]?.urls.medium;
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
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={`${option.name} in ${option.location.city}`}
            />
          ) : (
            <div className="housing-card__image-placeholder">
              No image available
            </div>
          )}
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
              <dd>{option.bedrooms}</dd>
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

          {/* Travel values need backend route data; the frontend must not invent them. */}
          <div className="housing-card__pending-cost">
            <span>Transport and commute</span>
            <strong>Not available yet</strong>
          </div>
        </div>
      </button>
      <FavoriteButton housingId={option.id} name={option.name} />
      {onToggleComparison && (
        <label className="housing-card__compare">
          <input type="checkbox" checked={compared ?? false} disabled={comparisonDisabled && !compared} onChange={() => onToggleComparison(option.id)} />
          Compare {option.name}
        </label>
      )}
    </article>
  );
}

export default HousingCard;
