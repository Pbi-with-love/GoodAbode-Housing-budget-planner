import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import {
  HOUSING_TYPES,
  NEARBY_RADII,
  PLACE_CATEGORIES,
  type PlaceCategory,
} from "../lib/housing";
import type { Destination } from "../types/transport";
import DestinationSearch from "./DestinationSearch";
import "./FindHomesPanel.css";

export type ActiveFilterKey =
  | "location"
  | "destination"
  | "budget"
  | "bedrooms"
  | "housingType"
  | "maximumUtilities"
  | "maxCommute"
  | `amenity:${PlaceCategory}`;

export type ActiveFilterChip = {
  key: ActiveFilterKey;
  label: string;
};

export type FindHomesPanelProps = {
  location: string;
  destinationId: string;
  budget: string;
  minimumBedrooms: string;
  maximumUtilities: string;
  housingType: string;
  maxCommuteMinutes: string;
  preferredCategories: PlaceCategory[];
  nearbyRadius: string;
  destinations: Destination[];
  placeSuggestions: readonly string[];
  submitting: boolean;
  errorMessage: string;
  liveMatchCount: number | null;
  activeChips: ActiveFilterChip[];
  destinationResetKey?: number;
  onLocationChange: (value: string) => void;
  onDestinationChange: (value: string) => void;
  onBudgetChange: (value: string) => void;
  onMinimumBedroomsChange: (value: string) => void;
  onMaximumUtilitiesChange: (value: string) => void;
  onHousingTypeChange: (value: string) => void;
  onMaxCommuteChange: (value: string) => void;
  onTogglePreference: (category: PlaceCategory) => void;
  onRadiusChange: (radius: string) => void;
  onRemoveFilter: (key: ActiveFilterKey) => void;
  onClearAll: () => void;
  onSubmit: () => void;
};

// eslint-disable-next-line react-refresh/only-export-components
export const MAX_COMMUTE_OPTIONS = [
  { value: "", label: "Any time" },
  { value: "15", label: "Up to 15 min" },
  { value: "30", label: "Up to 30 min" },
  { value: "45", label: "Up to 45 min" },
] as const;

// eslint-disable-next-line react-refresh/only-export-components
export const BEDROOM_OPTIONS = [
  { value: "", label: "Any" },
  { value: "1", label: "1" },
  { value: "2", label: "2+" },
  { value: "3", label: "3+" },
  { value: "4", label: "4+" },
] as const;

const FOCUSABLE_SELECTOR =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ).filter(
    (element) =>
      !element.hasAttribute("disabled") &&
      element.getAttribute("aria-hidden") !== "true",
  );
}

function MapPinIcon() {
  return (
    <svg
      className="find-homes__input-icon"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function SlidersIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <line x1="4" y1="6" x2="20" y2="6" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="18" x2="20" y2="18" />
      <circle cx="9" cy="6" r="2" fill="var(--panel)" />
      <circle cx="15" cy="12" r="2" fill="var(--panel)" />
      <circle cx="11" cy="18" r="2" fill="var(--panel)" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      className="find-homes__chip-check"
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function AmenityIcon({ category }: { category: PlaceCategory }) {
  switch (category) {
    case "transport":
      return (
        <svg
          className="find-homes__chip-icon"
          viewBox="0 0 24 24"
          width="16"
          height="16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="4" y="4" width="16" height="13" rx="2" />
          <path d="M4 11h16" />
          <path d="M8 20l1.5-3" />
          <path d="M16 20l-1.5-3" />
          <circle cx="8.5" cy="14.5" r="0.75" fill="currentColor" />
          <circle cx="15.5" cy="14.5" r="0.75" fill="currentColor" />
        </svg>
      );
    case "grocery":
      return (
        <svg
          className="find-homes__chip-icon"
          viewBox="0 0 24 24"
          width="16"
          height="16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 8h12l-1 12H7L6 8Z" />
          <path d="M9 8V6a3 3 0 0 1 6 0v2" />
        </svg>
      );
    case "hospital":
      return (
        <svg
          className="find-homes__chip-icon"
          viewBox="0 0 24 24"
          width="16"
          height="16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="4" y="4" width="16" height="16" rx="3" />
          <path d="M12 8v8" />
          <path d="M8 12h8" />
        </svg>
      );
    case "kindergarten":
      return (
        <svg
          className="find-homes__chip-icon"
          viewBox="0 0 24 24"
          width="16"
          height="16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 10.5 12 4l9 6.5" />
          <path d="M5 9.5V20h14V9.5" />
          <path d="M9.5 20v-5.5h5V20" />
        </svg>
      );
  }
}

export default function FindHomesPanel({
  location,
  destinationId,
  budget,
  minimumBedrooms,
  maximumUtilities,
  housingType,
  maxCommuteMinutes,
  preferredCategories,
  nearbyRadius,
  destinations,
  placeSuggestions,
  submitting,
  errorMessage,
  liveMatchCount,
  activeChips,
  destinationResetKey = 0,
  onLocationChange,
  onDestinationChange,
  onBudgetChange,
  onMinimumBedroomsChange,
  onMaximumUtilitiesChange,
  onHousingTypeChange,
  onMaxCommuteChange,
  onTogglePreference,
  onRadiusChange,
  onRemoveFilter,
  onClearAll,
  onSubmit,
}: FindHomesPanelProps) {
  const placeSuggestionsId = useId();
  const morePopoverId = useId();
  const amenitiesLabelId = useId();
  const mobileAmenitiesLabelId = useId();
  const sheetTitleId = useId();

  const [activePlaceIndex, setActivePlaceIndex] = useState<number | null>(null);
  const [isPlaceListOpen, setIsPlaceListOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [validationError, setValidationError] = useState("");

  const locationInputRef = useRef<HTMLInputElement>(null);
  const activeBarRef = useRef<HTMLDivElement>(null);
  const moreContainerRef = useRef<HTMLDivElement>(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);
  const morePopoverRef = useRef<HTMLDivElement>(null);
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  const sheetHostRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const shouldRestoreMobileFocusRef = useRef(false);

  const locationQuery = location.trim().toLocaleLowerCase();
  const matchingPlaces = locationQuery
    ? placeSuggestions.filter((place) =>
        place.toLocaleLowerCase().includes(locationQuery),
      )
    : [];
  const showPlaceSuggestions = isPlaceListOpen && matchingPlaces.length > 0;
  const safePlaceIndex =
    activePlaceIndex !== null && activePlaceIndex < matchingPlaces.length
      ? activePlaceIndex
      : null;

  useEffect(() => {
    if (!showPlaceSuggestions || safePlaceIndex === null) return;
    const option = document.getElementById(
      `${placeSuggestionsId}-opt-${safePlaceIndex}`,
    );
    option?.scrollIntoView?.({ block: "nearest" });
  }, [showPlaceSuggestions, safePlaceIndex, placeSuggestionsId]);

  function validateInputs(): string {
    if (budget.trim() !== "") {
      const value = Number(budget);
      if (!Number.isFinite(value) || value < 0) {
        return "Max per month must be €0 or higher.";
      }
    }
    if (maximumUtilities.trim() !== "") {
      const value = Number(maximumUtilities);
      if (!Number.isFinite(value) || value < 0) {
        return "Max utilities must be €0 or higher.";
      }
    }
    return "";
  }

  function submitFilters(): boolean {
    const error = validateInputs();
    setValidationError(error);
    if (error) {
      return false;
    }
    onSubmit();
    return true;
  }

  function handleChipRemove(key: ActiveFilterKey, index: number) {
    onRemoveFilter(key);
    const remainingCount = activeChips.length - 1;
    window.requestAnimationFrame(() => {
      if (remainingCount <= 0) {
        locationInputRef.current?.focus();
        return;
      }
      const removeButtons =
        activeBarRef.current?.querySelectorAll<HTMLButtonElement>(
          ".find-homes__active-chip-remove",
        );
      const nextTarget =
        removeButtons?.[Math.min(index, remainingCount - 1)] ??
        activeBarRef.current?.querySelector<HTMLButtonElement>(
          ".find-homes__clear-all",
        );
      nextTarget?.focus();
    });
  }

  const moreCount =
    (housingType !== "" ? 1 : 0) +
    (maximumUtilities.trim() !== "" ? 1 : 0) +
    (destinationId !== "" && maxCommuteMinutes !== "" ? 1 : 0);

  const mobileExtraFilterCount =
    (budget.trim() !== "" ? 1 : 0) +
    (minimumBedrooms !== "" ? 1 : 0) +
    moreCount +
    preferredCategories.length;

  function closeMorePopover(restoreFocus: boolean) {
    setMoreOpen(false);
    if (restoreFocus) {
      moreTriggerRef.current?.focus();
    }
  }

  function closeMobileSheet(restoreFocus: boolean) {
    shouldRestoreMobileFocusRef.current = restoreFocus;
    setMobileSheetOpen(false);
  }

  useEffect(() => {
    if (!moreOpen) return;

    const popover = morePopoverRef.current;
    if (popover) {
      const focusables = getFocusableElements(popover);
      focusables[0]?.focus();
    }

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setMoreOpen(false);
        moreTriggerRef.current?.focus();
        return;
      }

      if (event.key === "Tab" && morePopoverRef.current) {
        const focusables = getFocusableElements(morePopoverRef.current);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (event.shiftKey) {
          if (active === first || !morePopoverRef.current.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (
          active === last ||
          !morePopoverRef.current.contains(active)
        ) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    function handleMouseDown(event: MouseEvent) {
      if (
        moreContainerRef.current &&
        !moreContainerRef.current.contains(event.target as Node)
      ) {
        setMoreOpen(false);
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleMouseDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleMouseDown);
    };
  }, [moreOpen]);

  useEffect(() => {
    if (!mobileSheetOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const trigger = mobileTriggerRef.current;
    const sheetHost = sheetHostRef.current;
    const hiddenSiblings: Array<{
      el: HTMLElement;
      hadInert: boolean;
      prevAriaHidden: string | null;
    }> = [];

    for (const child of Array.from(document.body.children)) {
      if (child instanceof HTMLElement && child !== sheetHost) {
        hiddenSiblings.push({
          el: child,
          hadInert: child.hasAttribute("inert"),
          prevAriaHidden: child.getAttribute("aria-hidden"),
        });
        child.setAttribute("inert", "");
        child.setAttribute("aria-hidden", "true");
      }
    }

    const sheet = sheetRef.current;
    if (sheet) {
      const focusables = getFocusableElements(sheet);
      focusables[0]?.focus();
    }

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        shouldRestoreMobileFocusRef.current = true;
        setMobileSheetOpen(false);
        return;
      }

      if (event.key === "Tab" && sheetRef.current) {
        const focusables = getFocusableElements(sheetRef.current);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (event.shiftKey) {
          if (active === first || !sheetRef.current.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (active === last || !sheetRef.current.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      for (const { el, hadInert, prevAriaHidden } of hiddenSiblings) {
        if (!hadInert) {
          el.removeAttribute("inert");
        }
        if (prevAriaHidden === null) {
          el.removeAttribute("aria-hidden");
        } else {
          el.setAttribute("aria-hidden", prevAriaHidden);
        }
      }
      if (shouldRestoreMobileFocusRef.current) {
        shouldRestoreMobileFocusRef.current = false;
        trigger?.focus();
      }
    };
  }, [mobileSheetOpen]);

  function handlePlaceKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && matchingPlaces.length > 0) {
      event.preventDefault();
      setIsPlaceListOpen(true);
      setActivePlaceIndex((current) =>
        current === null ? 0 : (current + 1) % matchingPlaces.length,
      );
    } else if (event.key === "ArrowUp" && matchingPlaces.length > 0) {
      event.preventDefault();
      setIsPlaceListOpen(true);
      setActivePlaceIndex((current) =>
        current === null
          ? matchingPlaces.length - 1
          : (current - 1 + matchingPlaces.length) % matchingPlaces.length,
      );
    } else if (
      event.key === "Enter" &&
      safePlaceIndex !== null &&
      matchingPlaces[safePlaceIndex]
    ) {
      event.preventDefault();
      onLocationChange(matchingPlaces[safePlaceIndex]);
      setActivePlaceIndex(null);
      setIsPlaceListOpen(false);
    } else if (event.key === "Escape") {
      if (showPlaceSuggestions) {
        event.preventDefault();
      }
      setActivePlaceIndex(null);
      setIsPlaceListOpen(false);
    }
  }

  const sheetShowLabel =
    liveMatchCount !== null
      ? `Show ${liveMatchCount} ${liveMatchCount === 1 ? "home" : "homes"}`
      : "Show matching homes";

  const displayError = validationError || errorMessage;

  return (
    <form
      className="find-homes"
      aria-label="Find homes"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submitFilters();
      }}
    >
      <div className="find-homes__primary">
        <div className="find-homes__field find-homes__location-field">
          <label className="find-homes__label" htmlFor="housing-location">
            Where
          </label>
          <div className="find-homes__input-wrap">
            <MapPinIcon />
            <input
              ref={locationInputRef}
              id="housing-location"
              name="location"
              type="search"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={showPlaceSuggestions}
              aria-controls={showPlaceSuggestions ? placeSuggestionsId : undefined}
              aria-activedescendant={
                safePlaceIndex !== null
                  ? `${placeSuggestionsId}-opt-${safePlaceIndex}`
                  : undefined
              }
              placeholder="Neighbourhood or address"
              autoComplete="off"
              className="find-homes__input find-homes__input--with-icon find-homes__input--with-clear"
              value={location}
              onChange={(event) => {
                onLocationChange(event.target.value);
                setActivePlaceIndex(null);
                setIsPlaceListOpen(true);
              }}
              onKeyDown={handlePlaceKeyDown}
              onFocus={() => {
                if (locationQuery) setIsPlaceListOpen(true);
              }}
              onBlur={() => {
                setIsPlaceListOpen(false);
                setActivePlaceIndex(null);
              }}
            />
            {location && (
              <button
                type="button"
                className="find-homes__clear-input"
                aria-label="Clear location"
                onClick={() => {
                  onLocationChange("");
                  setActivePlaceIndex(null);
                  setIsPlaceListOpen(false);
                  locationInputRef.current?.focus();
                }}
              >
                ×
              </button>
            )}
          </div>

          {showPlaceSuggestions && (
            <ul
              id={placeSuggestionsId}
              className="find-homes__suggestions"
              role="listbox"
              aria-label="Tampere place suggestions"
            >
              {matchingPlaces.map((place, index) => {
                const isActive = index === safePlaceIndex;
                return (
                  <li
                    id={`${placeSuggestionsId}-opt-${index}`}
                    key={place}
                    role="option"
                    aria-selected={isActive}
                    className={
                      isActive
                        ? "find-homes__suggestion find-homes__suggestion--active"
                        : "find-homes__suggestion"
                    }
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActivePlaceIndex(index)}
                    onClick={() => {
                      onLocationChange(place);
                      setActivePlaceIndex(null);
                      setIsPlaceListOpen(false);
                    }}
                  >
                    {place}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <DestinationSearch
          value={destinationId}
          campuses={destinations}
          onChange={onDestinationChange}
          inputId="housing-destination"
          label="Commute to"
          placeholder="University, work, or address"
          resetKey={destinationResetKey}
        />

        <div className="find-homes__field find-homes__budget-field">
          <label className="find-homes__label" htmlFor="housing-budget">
            Max per month
          </label>
          <div className="find-homes__input-wrap">
            <span className="find-homes__currency" aria-hidden="true">
              €
            </span>
            <input
              id="housing-budget"
              name="budget"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              placeholder="Any"
              title="Filters these results only. Your saved housing budget stays the same."
              className="find-homes__input find-homes__input--currency"
              value={budget}
              onChange={(event) => {
                setValidationError("");
                onBudgetChange(event.target.value);
              }}
            />
          </div>
        </div>

        <div className="find-homes__primary-actions">
          <button
            type="button"
            ref={mobileTriggerRef}
            className="find-homes__mobile-filters-btn"
            aria-haspopup="dialog"
            aria-expanded={mobileSheetOpen}
            onClick={() => {
              setMoreOpen(false);
              setMobileSheetOpen(true);
            }}
          >
            <SlidersIcon />
            <span>
              Filters
              {mobileExtraFilterCount > 0 ? ` (${mobileExtraFilterCount})` : ""}
            </span>
          </button>

          <button
            type="submit"
            className="find-homes__submit"
            aria-busy={submitting}
          >
            <SearchIcon />
            <span>{submitting ? "Searching…" : "Search"}</span>
          </button>
        </div>
      </div>

      <div className="find-homes__secondary">
        <fieldset className="find-homes__bedrooms">
          <legend className="find-homes__group-label">Bedrooms</legend>
          <div
            className="find-homes__segmented"
            role="radiogroup"
            aria-label="Bedrooms"
          >
            {BEDROOM_OPTIONS.map((option) => {
              const checked = minimumBedrooms === option.value;
              return (
                <label
                  key={option.value || "any"}
                  className={
                    checked
                      ? "find-homes__segment find-homes__segment--active"
                      : "find-homes__segment"
                  }
                >
                  <input
                    type="radio"
                    className="visually-hidden"
                    name="minimumBedrooms"
                    value={option.value}
                    checked={checked}
                    onChange={() => onMinimumBedroomsChange(option.value)}
                  />
                  <span>{option.label}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div ref={moreContainerRef} className="find-homes__more">
          <button
            type="button"
            ref={moreTriggerRef}
            className="find-homes__more-btn"
            aria-expanded={moreOpen}
            aria-haspopup="dialog"
            aria-controls={morePopoverId}
            onClick={() => setMoreOpen((open) => !open)}
          >
            <SlidersIcon />
            <span>More filters</span>
            {moreCount > 0 && (
              <span
                className="find-homes__badge"
                aria-label={`${moreCount} active`}
              >
                {moreCount}
              </span>
            )}
          </button>

          {moreOpen && (
            <div
              id={morePopoverId}
              ref={morePopoverRef}
              className="find-homes__popover"
              role="dialog"
              aria-modal="false"
              aria-label="More filters"
            >
              <div className="find-homes__popover-field">
                <label className="find-homes__label" htmlFor="housing-type">
                  Housing type
                </label>
                <select
                  id="housing-type"
                  name="housingType"
                  className="find-homes__select"
                  value={housingType}
                  onChange={(event) => onHousingTypeChange(event.target.value)}
                >
                  <option value="">Any type</option>
                  {HOUSING_TYPES.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="find-homes__popover-field">
                <label
                  className="find-homes__label"
                  htmlFor="maximum-utilities"
                >
                  Max utilities (€ / mo)
                </label>
                <input
                  id="maximum-utilities"
                  name="maximumUtilities"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  placeholder="Any €"
                  className="find-homes__input"
                  value={maximumUtilities}
                  onChange={(event) => {
                    setValidationError("");
                    onMaximumUtilitiesChange(event.target.value);
                  }}
                />
              </div>

              <div className="find-homes__popover-field">
                <label className="find-homes__label" htmlFor="max-commute">
                  Max commute (transit)
                </label>
                <select
                  id="max-commute"
                  name="maxCommuteMinutes"
                  className="find-homes__select"
                  value={maxCommuteMinutes}
                  disabled={!destinationId}
                  onChange={(event) => onMaxCommuteChange(event.target.value)}
                >
                  {MAX_COMMUTE_OPTIONS.map((option) => (
                    <option key={option.value || "any"} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                {!destinationId && (
                  <small className="find-homes__field-hint">
                    Select a destination first
                  </small>
                )}
              </div>

              <div className="find-homes__popover-footer">
                <button
                  type="button"
                  className="find-homes__popover-reset"
                  onClick={() => {
                    onHousingTypeChange("");
                    onMaximumUtilitiesChange("");
                    onMaxCommuteChange("");
                  }}
                >
                  Reset
                </button>
                <button
                  type="button"
                  className="find-homes__popover-apply"
                  onClick={() => {
                    if (submitFilters()) {
                      closeMorePopover(true);
                    }
                  }}
                >
                  Apply
                </button>
              </div>
            </div>
          )}
        </div>

        <div
          className="find-homes__amenities"
          role="group"
          aria-labelledby={amenitiesLabelId}
        >
          <span id={amenitiesLabelId} className="find-homes__group-label">
            Close to
          </span>
          <div className="find-homes__chips">
            {PLACE_CATEGORIES.map((category) => {
              const selected = preferredCategories.includes(category.value);
              return (
                <button
                  key={category.value}
                  type="button"
                  className="find-homes__chip"
                  aria-pressed={selected}
                  onClick={() => onTogglePreference(category.value)}
                >
                  <span
                    className="find-homes__chip-dot"
                    style={{ backgroundColor: category.color }}
                    aria-hidden="true"
                  />
                  <AmenityIcon category={category.value} />
                  <span>{category.label}</span>
                  {selected && <CheckIcon />}
                </button>
              );
            })}
          </div>

          <div className="find-homes__radius">
            <label htmlFor="nearby-radius">Within</label>
            <select
              id="nearby-radius"
              name="radius"
              className="find-homes__select find-homes__select--compact"
              value={nearbyRadius}
              onChange={(event) => onRadiusChange(event.target.value)}
            >
              {NEARBY_RADII.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {displayError && (
        <p className="find-homes__error" role="alert">
          {displayError}
        </p>
      )}

      {activeChips.length > 0 && (
        <div
          ref={activeBarRef}
          className="find-homes__active"
          aria-label="Active filters"
        >
          {activeChips.map((chip, index) => (
            <span
              key={chip.key}
              className="find-homes__active-chip"
              title={chip.label}
            >
              <span className="find-homes__active-chip-label">{chip.label}</span>
              <button
                type="button"
                className="find-homes__active-chip-remove"
                aria-label={`Remove ${chip.label} filter`}
                onClick={() => handleChipRemove(chip.key, index)}
              >
                ×
              </button>
            </span>
          ))}
          <button
            type="button"
            className="find-homes__clear-all"
            onClick={() => {
              setValidationError("");
              onClearAll();
            }}
          >
            Clear all
          </button>
        </div>
      )}

      {mobileSheetOpen &&
        createPortal(
          <div ref={sheetHostRef} className="find-homes__sheet-host">
            <div
              className="find-homes__sheet-backdrop"
              aria-hidden="true"
              onClick={() => closeMobileSheet(true)}
            />
            <div
              ref={sheetRef}
              className="find-homes__sheet"
              role="dialog"
              aria-modal="true"
              aria-labelledby={sheetTitleId}
            >
              <div className="find-homes__sheet-header">
                <h2 id={sheetTitleId}>Filters</h2>
                <div className="find-homes__sheet-header-actions">
                  <button
                    type="button"
                    className="find-homes__sheet-clear"
                    onClick={() => {
                      setValidationError("");
                      onClearAll();
                    }}
                  >
                    Clear all
                  </button>
                  <button
                    type="button"
                    className="find-homes__sheet-close"
                    aria-label="Close filters"
                    onClick={() => closeMobileSheet(true)}
                  >
                    <CloseIcon />
                  </button>
                </div>
              </div>

              <div className="find-homes__sheet-body">
                <div className="find-homes__sheet-field">
                  <label
                    className="find-homes__label"
                    htmlFor="mobile-housing-budget"
                  >
                    Max per month
                  </label>
                  <div className="find-homes__input-wrap">
                    <span className="find-homes__currency" aria-hidden="true">
                      €
                    </span>
                    <input
                      id="mobile-housing-budget"
                      name="mobileBudget"
                      type="number"
                      inputMode="numeric"
                      min="0"
                      step="1"
                      placeholder="Any"
                      className="find-homes__input find-homes__input--currency"
                      value={budget}
                      onChange={(event) => {
                        setValidationError("");
                        onBudgetChange(event.target.value);
                      }}
                    />
                  </div>
                </div>

                <fieldset className="find-homes__sheet-fieldset">
                  <legend className="find-homes__label">Bedrooms</legend>
                  <div
                    className="find-homes__segmented find-homes__segmented--full"
                    role="radiogroup"
                    aria-label="Bedrooms"
                  >
                    {BEDROOM_OPTIONS.map((option) => {
                      const checked = minimumBedrooms === option.value;
                      return (
                        <label
                          key={option.value || "any"}
                          className={
                            checked
                              ? "find-homes__segment find-homes__segment--active"
                              : "find-homes__segment"
                          }
                        >
                          <input
                            type="radio"
                            className="visually-hidden"
                            name="mobileMinimumBedrooms"
                            value={option.value}
                            checked={checked}
                            onChange={() =>
                              onMinimumBedroomsChange(option.value)
                            }
                          />
                          <span>{option.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                <div className="find-homes__sheet-field">
                  <label
                    className="find-homes__label"
                    htmlFor="mobile-housing-type"
                  >
                    Housing type
                  </label>
                  <select
                    id="mobile-housing-type"
                    name="mobileHousingType"
                    className="find-homes__select"
                    value={housingType}
                    onChange={(event) => onHousingTypeChange(event.target.value)}
                  >
                    <option value="">Any type</option>
                    {HOUSING_TYPES.map((type) => (
                      <option key={type.value} value={type.value}>
                        {type.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="find-homes__sheet-field">
                  <label
                    className="find-homes__label"
                    htmlFor="mobile-maximum-utilities"
                  >
                    Max utilities (€ / mo)
                  </label>
                  <input
                    id="mobile-maximum-utilities"
                    name="mobileMaximumUtilities"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    step="1"
                    placeholder="Any €"
                    className="find-homes__input"
                    value={maximumUtilities}
                    onChange={(event) => {
                      setValidationError("");
                      onMaximumUtilitiesChange(event.target.value);
                    }}
                  />
                </div>

                <div className="find-homes__sheet-field">
                  <label
                    className="find-homes__label"
                    htmlFor="mobile-max-commute"
                  >
                    Max commute (transit)
                  </label>
                  <select
                    id="mobile-max-commute"
                    name="mobileMaxCommuteMinutes"
                    className="find-homes__select"
                    value={maxCommuteMinutes}
                    disabled={!destinationId}
                    onChange={(event) => onMaxCommuteChange(event.target.value)}
                  >
                    {MAX_COMMUTE_OPTIONS.map((option) => (
                      <option key={option.value || "any"} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  {!destinationId && (
                    <small className="find-homes__field-hint">
                      Select a destination first
                    </small>
                  )}
                </div>

                <div
                  className="find-homes__sheet-amenities"
                  role="group"
                  aria-labelledby={mobileAmenitiesLabelId}
                >
                  <span
                    id={mobileAmenitiesLabelId}
                    className="find-homes__label"
                  >
                    Close to
                  </span>
                  <div className="find-homes__chips">
                    {PLACE_CATEGORIES.map((category) => {
                      const selected = preferredCategories.includes(
                        category.value,
                      );
                      return (
                        <button
                          key={category.value}
                          type="button"
                          className="find-homes__chip"
                          aria-pressed={selected}
                          onClick={() => onTogglePreference(category.value)}
                        >
                          <span
                            className="find-homes__chip-dot"
                            style={{ backgroundColor: category.color }}
                            aria-hidden="true"
                          />
                          <AmenityIcon category={category.value} />
                          <span>{category.label}</span>
                          {selected && <CheckIcon />}
                        </button>
                      );
                    })}
                  </div>

                  <div className="find-homes__sheet-field">
                    <label
                      className="find-homes__label"
                      htmlFor="mobile-nearby-radius"
                    >
                      Within
                    </label>
                    <select
                      id="mobile-nearby-radius"
                      name="mobileRadius"
                      className="find-homes__select"
                      value={nearbyRadius}
                      onChange={(event) => onRadiusChange(event.target.value)}
                    >
                      {NEARBY_RADII.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="find-homes__sheet-footer">
                {validationError && (
                  <p className="find-homes__error" role="alert">
                    {validationError}
                  </p>
                )}
                <button
                  type="button"
                  className="find-homes__sheet-apply"
                  onClick={() => {
                    if (submitFilters()) {
                      closeMobileSheet(true);
                    }
                  }}
                >
                  {sheetShowLabel}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </form>
  );
}
