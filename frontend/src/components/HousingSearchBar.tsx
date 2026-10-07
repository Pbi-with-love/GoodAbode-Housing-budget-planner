import type { SubmitEventHandler } from "react";
import type { Destination } from "../types/transport";

type HousingSearchBarProps = {
  location: string;
  destinationId: string;
  budget: string;
  minimumBedrooms: string;
  maximumUtilities?: string;
  destinations: Destination[];
  showBudget?: boolean;
  showBedrooms?: boolean;
  showUtilities?: boolean;
  submitLabel?: string;
  onLocationChange: (value: string) => void;
  onDestinationChange: (value: string) => void;
  onBudgetChange: (value: string) => void;
  onMinimumBedroomsChange: (value: string) => void;
  onMaximumUtilitiesChange?: (value: string) => void;
  onSubmit: SubmitEventHandler<HTMLFormElement>;
};

function HousingSearchBar({
  location,
  destinationId,
  budget,
  minimumBedrooms,
  maximumUtilities = "",
  destinations,
  showBudget = true,
  showBedrooms = true,
  showUtilities = false,
  submitLabel = "Compare",
  onLocationChange,
  onDestinationChange,
  onBudgetChange,
  onMinimumBedroomsChange,
  onMaximumUtilitiesChange,
  onSubmit,
}: HousingSearchBarProps) {
  return (
    <form
      className="housing-search"
      aria-label="Housing search"
      onSubmit={onSubmit}
    >
      <div className="housing-search__field">
        <label htmlFor="housing-location">Housing location</label>
        <input
          id="housing-location"
          name="location"
          type="search"
          placeholder="Neighbourhood or address"
          value={location}
          onChange={(event) => onLocationChange(event.target.value)}
        />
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

      {showBudget && (
        <div className="housing-search__field housing-search__field--budget">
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
            onChange={(event) => onMinimumBedroomsChange(event.target.value)}
          >
            <option value="">Any</option>
            <option value="1">1</option>
            <option value="2">2+</option>
            <option value="3">3+</option>
            <option value="4">4+</option>
          </select>
        </div>
      )}

      <div className="housing-search__actions">
        <button type="submit" className="housing-search__submit">
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

export default HousingSearchBar;
