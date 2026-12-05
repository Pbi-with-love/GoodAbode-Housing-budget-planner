import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type { Destination } from "../types/transport";
import { resolveDestination } from "../data/destinations";
import { searchDestinations } from "../services/destinationService";
import "./DestinationSearch.css";

type Props = {
  value: string;
  campuses: Destination[];
  onChange: (id: string) => void;
  inputId?: string;
  label?: string;
  placeholder?: string;
  resetKey?: number;
};

const DEBOUNCE_MS = 300;

export default function DestinationSearch({
  value,
  campuses,
  onChange,
  inputId = "housing-destination",
  label = "Commute to",
  placeholder = "University, work, or address",
  resetKey = 0,
}: Props) {
  const listboxId = useId();
  const shortcutsHeadingId = useId();
  const resultsHeadingId = useId();

  const selected = resolveDestination(value);
  const [prevValue, setPrevValue] = useState(value);
  const [prevResetKey, setPrevResetKey] = useState(resetKey);
  const [pendingClearedFrom, setPendingClearedFrom] = useState<string | null>(
    null,
  );
  const [query, setQuery] = useState(selected?.displayName ?? "");
  const [results, setResults] = useState<Destination[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (prevResetKey !== resetKey) {
    setPrevResetKey(resetKey);
    setPrevValue(value);
    setPendingClearedFrom(null);
    setQuery(resolveDestination(value)?.displayName ?? "");
    setResults([]);
    setSearched(false);
    setError("");
    setOpen(false);
    setActiveIndex(null);
    setLoading(false);
  } else if (prevValue !== value) {
    setPrevValue(value);
    if (value === "" && pendingClearedFrom === prevValue) {
      setPendingClearedFrom(null);
    } else {
      setPendingClearedFrom(null);
      setQuery(resolveDestination(value)?.displayName ?? "");
      setResults([]);
      setSearched(false);
      setError("");
      setOpen(false);
      setActiveIndex(null);
      setLoading(false);
    }
  }

  function clearPendingDebounce() {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
  }

  useEffect(() => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    requestRef.current?.abort();
  }, [resetKey]);

  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      requestRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!open) return;

    function handleMouseDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        if (debounceRef.current !== null) {
          window.clearTimeout(debounceRef.current);
          debounceRef.current = null;
        }
        requestRef.current?.abort();
        setLoading(false);
        setOpen(false);
        setActiveIndex(null);
      }
    }

    document.addEventListener("mousedown", handleMouseDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
    };
  }, [open]);

  async function runSearch(searchTerm: string) {
    const trimmed = searchTerm.trim();
    if (trimmed.length < 3) {
      setError("Enter at least 3 characters.");
      return;
    }

    clearPendingDebounce();
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;

    setLoading(true);
    setError("");
    setOpen(true);

    try {
      const items = await searchDestinations(trimmed, controller.signal);
      if (!controller.signal.aborted) {
        setResults(items);
        setSearched(true);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(
          err instanceof Error
            ? err.message
            : "Search unavailable. Choose a campus or try again.",
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }

  function choose(item: Destination) {
    clearPendingDebounce();
    requestRef.current?.abort();
    setLoading(false);
    setQuery(item.displayName);
    setResults([]);
    setSearched(false);
    setOpen(false);
    setActiveIndex(null);
    setError("");
    setPendingClearedFrom(null);
    onChange(item.id);
  }

  function handleClear() {
    clearPendingDebounce();
    requestRef.current?.abort();
    setQuery("");
    setResults([]);
    setSearched(false);
    setOpen(false);
    setActiveIndex(null);
    setError("");
    setLoading(false);
    setPendingClearedFrom(null);
    onChange("");
    inputRef.current?.focus();
  }

  const normalizedQuery = query.trim().toLowerCase();
  const shortcuts = campuses.filter(
    (item) =>
      !normalizedQuery ||
      item.displayName.toLowerCase().includes(normalizedQuery),
  );
  const shortcutIds = new Set(shortcuts.map((item) => item.id));
  const uniqueResults = results.filter((item) => !shortcutIds.has(item.id));
  const allOptions = [...shortcuts, ...uniqueResults];

  const safeActiveIndex =
    activeIndex !== null && activeIndex < allOptions.length
      ? activeIndex
      : null;

  useEffect(() => {
    if (!open || safeActiveIndex === null) return;
    const option = document.getElementById(
      `${listboxId}-opt-${safeActiveIndex}`,
    );
    option?.scrollIntoView?.({ block: "nearest" });
  }, [open, safeActiveIndex, listboxId]);

  function handleInputChange(nextValue: string) {
    clearPendingDebounce();
    requestRef.current?.abort();
    setLoading(false);
    setQuery(nextValue);
    setSearched(false);
    setResults([]);
    setError("");
    setActiveIndex(null);
    setOpen(true);

    if (value) {
      setPendingClearedFrom(value);
      onChange("");
    }

    const trimmed = nextValue.trim();
    if (trimmed.length >= 3 && trimmed !== selected?.displayName) {
      debounceRef.current = window.setTimeout(() => {
        debounceRef.current = null;
        void runSearch(trimmed);
      }, DEBOUNCE_MS);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      if (allOptions.length > 0) {
        event.preventDefault();
        setOpen(true);
        setActiveIndex((current) =>
          current === null ? 0 : (current + 1) % allOptions.length,
        );
      }
      return;
    }

    if (event.key === "ArrowUp") {
      if (allOptions.length > 0) {
        event.preventDefault();
        setOpen(true);
        setActiveIndex((current) =>
          current === null
            ? allOptions.length - 1
            : (current - 1 + allOptions.length) % allOptions.length,
        );
      }
      return;
    }

    if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        event.stopPropagation();
      }
      clearPendingDebounce();
      requestRef.current?.abort();
      setLoading(false);
      setOpen(false);
      setActiveIndex(null);
      return;
    }

    if (event.key === "Enter") {
      if (safeActiveIndex !== null && allOptions[safeActiveIndex]) {
        event.preventDefault();
        choose(allOptions[safeActiveIndex]);
        return;
      }

      const trimmed = query.trim();
      if (trimmed.length === 0 || (selected && trimmed === selected.displayName)) {
        setOpen(false);
        return;
      }

      event.preventDefault();
      if (trimmed.length >= 3) {
        void runSearch(trimmed);
      } else {
        setError("Enter at least 3 characters.");
        setOpen(true);
      }
    }
  }

  return (
    <div
      ref={containerRef}
      className="destination-search"
      onBlur={(event) => {
        if (
          !containerRef.current?.contains(event.relatedTarget as Node | null)
        ) {
          clearPendingDebounce();
          requestRef.current?.abort();
          setLoading(false);
          setOpen(false);
          setActiveIndex(null);
        }
      }}
    >
      <label className="destination-search__label" htmlFor={inputId}>
        {label}
      </label>

      <div className="destination-search__input-wrap">
        <svg
          className="destination-search__icon"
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
          <circle cx="12" cy="12" r="9" />
          <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
        </svg>

        <input
          ref={inputRef}
          id={inputId}
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          aria-activedescendant={
            safeActiveIndex !== null
              ? `${listboxId}-opt-${safeActiveIndex}`
              : undefined
          }
          autoComplete="off"
          value={query}
          placeholder={placeholder}
          className="destination-search__input"
          onFocus={() => setOpen(true)}
          onChange={(event) => handleInputChange(event.target.value)}
          onKeyDown={handleKeyDown}
        />

        {query && (
          <button
            type="button"
            className="destination-search__clear"
            aria-label="Clear destination"
            onClick={handleClear}
          >
            ×
          </button>
        )}
      </div>

      {error && (
        <p className="destination-search__error" role="alert">
          {error}
        </p>
      )}

      {open && (
        <div className="destination-search__dropdown">
          <div
            id={listboxId}
            role="listbox"
            aria-label={label}
            className="destination-search__listbox"
          >
            {shortcuts.length > 0 && (
              <div
                role="group"
                aria-labelledby={shortcutsHeadingId}
                className="destination-search__group"
              >
                <p
                  id={shortcutsHeadingId}
                  className="destination-search__group-label"
                >
                  Campus shortcuts
                </p>
                {shortcuts.map((item, idx) => {
                  const isActive = idx === safeActiveIndex;
                  return (
                    <div
                      key={item.id}
                      id={`${listboxId}-opt-${idx}`}
                      role="option"
                      aria-selected={isActive}
                      className={
                        isActive
                          ? "destination-search__option destination-search__option--active"
                          : "destination-search__option"
                      }
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => choose(item)}
                    >
                      {item.displayName}
                    </div>
                  );
                })}
              </div>
            )}

            {uniqueResults.length > 0 && (
              <div
                role="group"
                aria-labelledby={resultsHeadingId}
                className="destination-search__group"
              >
                <p
                  id={resultsHeadingId}
                  className="destination-search__group-label"
                >
                  Places
                </p>
                {uniqueResults.map((item, idx) => {
                  const optionIndex = shortcuts.length + idx;
                  const isActive = optionIndex === safeActiveIndex;
                  return (
                    <div
                      key={item.id}
                      id={`${listboxId}-opt-${optionIndex}`}
                      role="option"
                      aria-selected={isActive}
                      className={
                        isActive
                          ? "destination-search__option destination-search__option--active"
                          : "destination-search__option"
                      }
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => setActiveIndex(optionIndex)}
                      onClick={() => choose(item)}
                    >
                      {item.displayName}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {loading && (
            <p className="destination-search__status" role="status">
              Searching places…
            </p>
          )}

          {searched && !loading && !error && results.length === 0 && (
            <p className="destination-search__status" role="status">
              No places found. Try a street, city or landmark.
            </p>
          )}

          <small className="destination-search__attrib">
            Place search:{" "}
            <a href="https://photon.komoot.io" target="_blank" rel="noreferrer">
              Photon
            </a>{" "}
            · ©{" "}
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noreferrer"
            >
              OpenStreetMap
            </a>
          </small>
        </div>
      )}
    </div>
  );
}
