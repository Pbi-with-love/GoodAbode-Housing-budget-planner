import { Link } from "react-router-dom";
import { money, HOUSING_TYPES, type HousingOption } from "../lib/housing";
import Badge from "./Badge";
import BudgetStatus from "./BudgetStatus";
import CardImage from "./CardImage";
import FavoriteButton from "./FavoriteButton";
import "./HomeHousingCard.css";

type HomeHousingCardProps = {
  option: HousingOption;
  onExplore?: (id: string) => void;
  href?: string;
  extraFact?: string;
};

function housingTypeLabel(type: string): string {
  const entry = HOUSING_TYPES.find((t) => t.value === type);
  return entry ? entry.label : type;
}

export default function HomeHousingCard({
  option,
  onExplore,
  href,
  extraFact,
}: HomeHousingCardProps) {
  const hasSauna = option.amenities.some((a) => a.name === "Sauna");

  return (
    <article className="card">
      <div className="card__media">
        <CardImage
          images={option.images}
          alt={option.name}
          placeholderClassName="card__image-placeholder"
          width="720"
          height="480"
          loading="lazy"
        />
        <div className="card__badges">
          <Badge variant="type" label={housingTypeLabel(option.housing_type)} />
          {option.budget_status === "within" && (
            <Badge variant="within" label="Within budget" />
          )}
          {option.budget_status === "over" && (
            <Badge variant="over" label="Over budget" />
          )}
          {hasSauna && <Badge variant="amenity" label="Sauna" />}
        </div>
        <FavoriteButton housingId={option.id} name={option.name} />
      </div>
      <div className="card__body">
        <div className="card__total">
          {money(option.total)} <span>/ month</span>
        </div>
        <div className="card__facts">
          {option.bedrooms} bd · {option.bathrooms} ba · {option.size_m2} m²
          {extraFact && ` · ${extraFact}`}
        </div>
        <div className="card__name">{option.name}</div>
        <div className="card__address">
          {option.location.address}, {option.location.city}
        </div>
        <div className="card__footer">
          <BudgetStatus
            status={option.budget_status}
            remaining={option.remaining}
            over_by={option.over_by}
          />
          {option.budget_status === "no_budget" && <span />}
          {href ? (
            <Link className="card__action" to={href}>
              View details
            </Link>
          ) : (
            <button
              type="button"
              className="card__action"
              onClick={() => onExplore?.(option.id)}
            >
              Explore
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
