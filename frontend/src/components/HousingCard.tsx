import { money, type HousingOption } from "../lib/housing";
type HousingCardProps = {
  option: HousingOption;
  selected: boolean;
  onSelect: (id: string) => void;
};

function HousingCard({ option, selected, onSelect }: HousingCardProps) {
  const imageUrl = option.images[0]?.image_url;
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
            <span>Housing subtotal</span>
            <strong>{money(option.total)} / month</strong>
          </div>

          {/* Travel values need backend route data; the frontend must not invent them. */}
          <div className="housing-card__pending-cost">
            <span>Transport and commute</span>
            <strong>Not available yet</strong>
          </div>
        </div>
      </button>
    </article>
  );
}

export default HousingCard;
