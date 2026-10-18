import { money, type HousingOption } from "../lib/housing";
import BudgetStatus from "./BudgetStatus";

type HousingSummaryProps = {
  option: HousingOption;
  budget: number | null;
  removing: boolean;
  onRemove: () => void;
};

function HousingSummary({
  option,
  budget,
  removing,
  onRemove,
}: HousingSummaryProps) {
  const images = option.images
    .slice()
    .sort((a, b) => a.display_order - b.display_order);
  const perSquareMetre =
    option.size_m2 > 0 ? money(option.total / option.size_m2) : null;

  return (
    <section className="section" aria-label="Housing summary">
      <h3>Housing summary</h3>
      <div className={`summary ${option.status}`}>
        <h4>{option.name}</h4>
        <p className="summary__location">
          {option.location.address}, {option.location.postal_code}{" "}
          {option.location.city}, {option.location.country}
        </p>

        {images.length > 0 && (
          <ul className="summary__images">
            {images.map((image, index) => (
              <li key={image.id}>
                <img
                  src={image.image_url}
                  alt={`${option.name} photo ${index + 1}`}
                  loading="lazy"
                />
              </li>
            ))}
          </ul>
        )}

        <dl>
          <dt>Rent</dt>
          <dd>{money(option.rent)}</dd>
          <dt>Utilities</dt>
          <dd>{money(option.utilities)}</dd>
          <dt>Internet</dt>
          <dd>{money(option.internet)}</dd>
          <dt>Bedrooms</dt>
          <dd>{option.bedrooms}</dd>
          <dt>Bathrooms</dt>
          <dd>{option.bathrooms}</dd>
          <dt>Size</dt>
          <dd>{option.size_m2} m²</dd>
          {perSquareMetre && (
            <>
              <dt>Per m²</dt>
              <dd>{perSquareMetre}</dd>
            </>
          )}
        </dl>

        <p className="total">
          {money(option.total)} <span className="total__period">/ month</span>
        </p>

        <BudgetStatus option={option} budget={budget} />

        {option.description && (
          <p className="summary__description">{option.description}</p>
        )}

        {option.amenities.length > 0 && (
          <ul className="amenity-list" aria-label="Amenities">
            {option.amenities.map((amenity) => (
              <li key={amenity.id}>{amenity.name}</li>
            ))}
          </ul>
        )}

        <button
          type="button"
          className="secondary"
          onClick={onRemove}
          disabled={removing}
        >
          {removing ? "Removing…" : "Remove option"}
        </button>
      </div>
    </section>
  );
}

export default HousingSummary;
