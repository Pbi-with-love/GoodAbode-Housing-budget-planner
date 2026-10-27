import {
  useId,
  useState,
  type KeyboardEvent,
  type SubmitEventHandler,
} from "react";
import { HOUSING_TYPES } from "../lib/housing";
import type { Destination } from "../types/transport";

type HousingSearchBarProps = {
  location: string;
  destinationId: string;
  budget: string;
  minimumBedrooms: string;
  maximumUtilities?: string;
  housingType?: string;
  destinations: Destination[];
  placeSuggestions: readonly string[];
  showBudget?: boolean;
  showBedrooms?: boolean;
  showUtilities?: boolean;
  showHousingType?: boolean;
  showClear?: boolean;
  submitLabel?: string;
  onLocationChange: (value: string) => void;
  onDestinationChange: (value: string) => void;
  onBudgetChange: (value: string) => void;
  onMinimumBedroomsChange: (value: string) => void;
  onMaximumUtilitiesChange?: (value: string) => void;
  onHousingTypeChange?: (value: string) => void;
  onClear?: () => void;
  onSubmit: SubmitEventHandler<HTMLFormElement>;
};

function HousingSearchBar({
  location,
  destinationId,
  budget,
  minimumBedrooms,
  maximumUtilities = "",
  housingType = "",
  destinations,
  placeSuggestions,
  showBudget = true,
  showBedrooms = true,
  showUtilities = false,
  showHousingType = false,
  showClear = false,
  submitLabel = "Compare",
  onLocationChange,
  onDestinationChange,
  onBudgetChange,
  onMinimumBedroomsChange,
  onMaximumUtilitiesChange,
  onHousingTypeChange,
  onClear,
  onSubmit,
}: HousingSearchBarProps) {
  const placeSuggestionsId = useId();
  const [activePlaceIndex, setActivePlaceIndex] = useState<number | null>(null);
  const [isPlaceListOpen, setIsPlaceListOpen] = useState(false);
  const query = location.trim().toLocaleLowerCase();
  const matchingPlaces = query
    ? placeSuggestions.filter((place) =>
        place.toLocaleLowerCase().includes(query),
      )
    : [];
  const showPlaceSuggestions = isPlaceListOpen && matchingPlaces.length > 0;

  function handlePlaceKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && matchingPlaces.length > 0) {
      event.preventDefault();
      setIsPlaceListOpen(true);
      setActivePlaceIndex((current) =>
        current === null ? 0 : Math.min(current + 1, matchingPlaces.length - 1),
      );
    } else if (event.key === "ArrowUp" && matchingPlaces.length > 0) {
      event.preventDefault();
      setIsPlaceListOpen(true);
      setActivePlaceIndex((current) =>
        current === null ? matchingPlaces.length - 1 : Math.max(current - 1, 0),
      );
    } else if (
      event.key === "Enter" &&
      activePlaceIndex !== null &&
      matchingPlaces[activePlaceIndex]
    ) {
      event.preventDefault();
      onLocationChange(matchingPlaces[activePlaceIndex]);
      setActivePlaceIndex(null);
      setIsPlaceListOpen(false);
    } else if (event.key === "Escape") {
      setActivePlaceIndex(null);
      setIsPlaceListOpen(false);
    }
  }

  const showSecondaryFilters =
    showBudget || showBedrooms || showUtilities || showHousingType;

  return (
    <form
      className="housing-search"
      aria-label="Housing search"
      onSubmit={onSubmit}
    >
      <div className="housing-search__group housing-search__group--primary">
        <div className="housing-search__field housing-search__location-field">
          <label htmlFor="housing-location">Housing location</label>
          <input
            id="housing-location"
            name="location"
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showPlaceSuggestions}
            aria-controls={placeSuggestionsId}
            aria-activedescendant={
              activePlaceIndex === null
                ? undefined
                : `${placeSuggestionsId}-option-${activePlaceIndex}`
            }
            placeholder="Neighbourhood or address"
            autoComplete="off"
            value={location}
            onChange={(event) => {
              onLocationChange(event.target.value);
              setActivePlaceIndex(null);
              setIsPlaceListOpen(true);
            }}
            onKeyDown={handlePlaceKeyDown}
            onFocus={() => {
              if (query) setIsPlaceListOpen(true);
            }}
            onBlur={() => setIsPlaceListOpen(false)}
          />
          {showPlaceSuggestions && (
            <ul
              id={placeSuggestionsId}
              className="housing-place-suggestions"
              role="listbox"
              aria-label="Tampere place suggestions"
            >
              {matchingPlaces.map((place, index) => (
                <li
                  id={`${placeSuggestionsId}-option-${index}`}
                  key={place}
                  role="option"
                  aria-selected={index === activePlaceIndex}
                  className={
                    index === activePlaceIndex
                      ? "housing-place-suggestions__option housing-place-suggestions__option--active"
                      : "housing-place-suggestions__option"
                  }
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    onLocationChange(place);
                    setActivePlaceIndex(null);
                    setIsPlaceListOpen(false);
                  }}
                >
                  {place}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="housing-search__field">
          <label htmlFor="housing-destination">Destination</label>
          <select
            id="housing-destination"
            name="destination"
            value={destinationId}
            onChange={(event) => onDestinationChange(event.target.value)}
          >
            <option value="">Choose a destination</option>

            {destinations.map((destination) => (
              <option key={destination.id} value={destination.id}>
                {destination.displayName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {showSecondaryFilters && (
        <div className="housing-search__group housing-search__group--secondary">
          {showBudget && (
            <div className="housing-search__field">
              <label htmlFor="housing-budget">Maximum housing cost</label>
              <input
                id="housing-budget"
                name="budget"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                placeholder="€ per month"
                value={budget}
                onChange={(event) => onBudgetChange(event.target.value)}
              />
            </div>
          )}

          {showUtilities && onMaximumUtilitiesChange && (
            <div className="housing-search__field">
              <label htmlFor="maximum-utilities">Maximum utilities</label>
              <input
                id="maximum-utilities"
                name="maximumUtilities"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                placeholder="€ per month"
                value={maximumUtilities}
                onChange={(event) =>
                  onMaximumUtilitiesChange(event.target.value)
                }
              />
            </div>
          )}

          {showBedrooms && (
            <div className="housing-search__field">
              <label htmlFor="minimum-bedrooms">Bedrooms</label>
              <select
                id="minimum-bedrooms"
                name="minimumBedrooms"
                value={minimumBedrooms}
                onChange={(event) =>
                  onMinimumBedroomsChange(event.target.value)
                }
              >
                <option value="">Any</option>
                <option value="1">1</option>
                <option value="2">2+</option>
                <option value="3">3+</option>
                <option value="4">4+</option>
              </select>
            </div>
          )}

          {showHousingType && (
            <div className="housing-search__field">
              <label htmlFor="housing-type">Housing type</label>
              <select
                id="housing-type"
                name="housingType"
                value={housingType}
                onChange={(event) =>
                  onHousingTypeChange?.(event.target.value)
                }
              >
                <option value="">Any type</option>
                {HOUSING_TYPES.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      <div className="housing-search__actions">
        {showClear && onClear && (
          <button
            type="button"
            className="housing-search__clear"
            onClick={onClear}
          >
            Clear filters
          </button>
        )}

        <button type="submit" className="housing-search__submit">
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

export default HousingSearchBar;
