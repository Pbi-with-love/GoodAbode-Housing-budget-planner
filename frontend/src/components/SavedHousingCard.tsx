import { useState } from "react";
import { HOUSING_TYPES, money, type HousingOption } from "../lib/housing";
import type { Collection } from "../lib/favorites";
import Badge from "./Badge";
import BudgetStatus from "./BudgetStatus";
import "./SavedHousingCard.css";

function housingTypeLabel(type: string): string {
  const entry = HOUSING_TYPES.find((housingType) => housingType.value === type);
  return entry ? entry.label : type;
}

type SavedHousingCardProps = {
  option: HousingOption;
  removeLabel: string;
  onRemove: () => void;
  removing?: boolean;
  collections?: Collection[];
  onAddToCollection?: (collectionId: string) => void;
};

export default function SavedHousingCard({
  option,
  removeLabel,
  onRemove,
  removing,
  collections,
  onAddToCollection,
}: SavedHousingCardProps) {
  const [collectionId, setCollectionId] = useState("");
  const imageUrl = option.images[0]?.urls.medium;
  const hasSauna = option.amenities.some((amenity) => amenity.name === "Sauna");

  const showCollectionPicker =
    onAddToCollection !== undefined && collections !== undefined && collections.length > 0;

  function handleCollectionChange(value: string) {
    if (!value || !onAddToCollection) {
      return;
    }
    onAddToCollection(value);
    setCollectionId("");
  }

  return (
    <article className="saved-card">
      <div className="saved-card__media">
        {imageUrl ? (
          <img src={imageUrl} alt={option.name} loading="lazy" />
        ) : (
          <div className="saved-card__placeholder" />
        )}
        <div className="saved-card__badges">
          <Badge variant="type" label={housingTypeLabel(option.housing_type)} />
          {hasSauna && <Badge variant="amenity" label="Sauna" />}
        </div>
      </div>

      <div className="saved-card__body">
        <div className="saved-card__total">
          {money(option.total)} <span>/ month</span>
        </div>
        <div className="saved-card__name">{option.name}</div>
        <div className="saved-card__address">
          {option.location.address}, {option.location.city}
        </div>

        <div className="saved-card__status">
          <BudgetStatus
            status={option.budget_status}
            remaining={option.remaining}
            over_by={option.over_by}
          />
        </div>

        <div className="saved-card__actions">
          {showCollectionPicker && (
            <select
              className="saved-card__collection-select"
              value={collectionId}
              aria-label={`Add ${option.name} to a collection`}
              onChange={(event) => handleCollectionChange(event.target.value)}
            >
              <option value="">Add to collection…</option>
              {collections.map((collection) => (
                <option key={collection.id} value={collection.id}>
                  {collection.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="saved-card__remove"
            onClick={onRemove}
            disabled={removing}
          >
            {removing ? "Removing…" : removeLabel}
          </button>
        </div>
      </div>
    </article>
  );
}
