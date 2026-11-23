import { useId, type SubmitEventHandler } from "react";
import {
  NEARBY_RADII,
  PLACE_CATEGORIES,
  type PlaceCategory,
} from "../lib/housing";
import "./HousingPreferences.css";

type HousingPreferencesProps = {
  selected: PlaceCategory[];
  radius: string;
  submitting: boolean;
  errorMessage: string;
  onToggle: (category: PlaceCategory) => void;
  onRadiusChange: (radius: string) => void;
  onClear: () => void;
  onSubmit: SubmitEventHandler<HTMLFormElement>;
};

function HousingPreferences({
  selected,
  radius,
  submitting,
  errorMessage,
  onToggle,
  onRadiusChange,
  onClear,
  onSubmit,
}: HousingPreferencesProps) {
  const titleId = useId();

  return (
    <form
      className="housing-preferences"
      aria-labelledby={titleId}
      onSubmit={onSubmit}
    >
      <div className="housing-preferences__heading">
        <h2 id={titleId}>What matters to you?</h2>
        <p>
          Pick the services you want close by. Only homes within reach of every
          one you choose are kept, and the best matches are ranked first.
        </p>
      </div>

      <fieldset className="housing-preferences__fieldset">
        <legend>Close to</legend>

        <div className="housing-preferences__options">
          {PLACE_CATEGORIES.map((category) => (
            <label key={category.value} className="housing-preferences__option">
              <input
                type="checkbox"
                name="preferences"
                value={category.value}
                checked={selected.includes(category.value)}
                onChange={() => onToggle(category.value)}
              />
              <span>
                <strong>{category.label}</strong>
                <small>{category.description}</small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="housing-preferences__field">
        <label htmlFor="nearby-radius">Within</label>
        <select
          id="nearby-radius"
          name="radius"
          value={radius}
          onChange={(event) => onRadiusChange(event.target.value)}
        >
          {NEARBY_RADII.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {errorMessage && (
        <p className="housing-preferences__error" role="alert">
          {errorMessage}
        </p>
      )}

      <div className="housing-preferences__actions">
        <button
          type="button"
          className="housing-preferences__clear"
          onClick={onClear}
        >
          Clear preferences
        </button>

        <button
          type="submit"
          className="housing-preferences__submit"
          disabled={submitting}
        >
          {submitting ? "Finding homes…" : "Recommend homes"}
        </button>
      </div>
    </form>
  );
}

export default HousingPreferences;
