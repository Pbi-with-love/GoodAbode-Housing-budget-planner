import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import HomeListingCard from "../components/HomeListingCard";
import Navigation from "../components/Navigation";
import { userRole } from "../lib/auth";
import {
  isHousingOption,
  type HousingOption,
  type HousingType,
} from "../lib/housing";
import {
  BROWSE_SORTS,
  fetchHomes,
  isInvalidCursorError,
  type BrowseSort,
} from "../services/homesService";
import "./HomesPage.css";

const SNAPSHOT_PREFIX = "homes:v1:";
const SNAPSHOT_TTL_MS = 30 * 60 * 1000;
const SNAPSHOT_MAX_ITEMS = 200;
const INITIAL_SKELETON_COUNT = 8;
const LOAD_MORE_SKELETON_COUNT = 4;

type TypeChipDef = {
  type: HousingType;
  slug: string;
  label: string;
};

const TYPE_CHIPS: readonly TypeChipDef[] = [
  { type: "studio", slug: "studio", label: "Studio" },
  { type: "private_apartment", slug: "private", label: "Private apartment" },
  { type: "shared_apartment", slug: "shared", label: "Shared / room" },
  { type: "family_apartment", slug: "family", label: "Family" },
];

const SORT_OPTIONS: readonly { value: BrowseSort; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "size_desc", label: "Largest first" },
];

const SLUG_TO_TYPE = new Map<string, HousingType>([
  ["studio", "studio"],
  ["private", "private_apartment"],
  ["private_apartment", "private_apartment"],
  ["shared", "shared_apartment"],
  ["shared_apartment", "shared_apartment"],
  ["family", "family_apartment"],
  ["family_apartment", "family_apartment"],
]);

const TYPE_TO_SLUG = new Map<HousingType, string>(
  TYPE_CHIPS.map((chip) => [chip.type, chip.slug]),
);

type HomesSnapshot = {
  items: HousingOption[];
  nextCursor: string | null;
  total: number;
  scrollY: number;
  savedAt: number;
  viewerId?: string | null;
};

type ParsedFilters = {
  sort: BrowseSort;
  housingTypes: HousingType[];
  availableNow: boolean;
  withinBudget: boolean;
};

type FocusRequest = {
  index: number;
  token: number;
};

type ListState = {
  queryKey: string;
  items: HousingOption[];
  nextCursor: string | null;
  total: number | null;
  initialLoading: boolean;
  initialError: string | null;
  loadingMore: boolean;
  loadMoreError: string | null;
  focusRequest: FocusRequest | null;
};

function makeQueryKey(search: string, viewerId: string | null, nonce: number): string {
  return `${search}\0${viewerId ?? ""}\0${nonce}`;
}

function localTodayIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isBrowseSort(value: string | null): value is BrowseSort {
  return (
    value !== null &&
    (BROWSE_SORTS as readonly string[]).includes(value)
  );
}

function parseFilters(searchParams: URLSearchParams, isSignedIn: boolean): ParsedFilters {
  const rawSort = searchParams.get("sort");
  const sort: BrowseSort = isBrowseSort(rawSort) ? rawSort : "newest";

  const rawType = searchParams.get("type") ?? "";
  const seenTypes = new Set<HousingType>();
  const housingTypes: HousingType[] = [];
  for (const part of rawType.split(",")) {
    const mapped = SLUG_TO_TYPE.get(part.trim().toLowerCase());
    if (mapped && !seenTypes.has(mapped)) {
      seenTypes.add(mapped);
      housingTypes.push(mapped);
    }
  }

  const availableNow = searchParams.get("available") === "now";
  const withinBudget = isSignedIn && searchParams.get("budget") === "within";

  return { sort, housingTypes, availableNow, withinBudget };
}

function buildSearchParams(filters: ParsedFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.sort !== "newest") {
    params.set("sort", filters.sort);
  }
  if (filters.housingTypes.length > 0) {
    const orderedSlugs = TYPE_CHIPS.filter((chip) =>
      filters.housingTypes.includes(chip.type),
    ).map((chip) => TYPE_TO_SLUG.get(chip.type) ?? chip.slug);
    params.set("type", orderedSlugs.join(","));
  }
  if (filters.availableNow) {
    params.set("available", "now");
  }
  if (filters.withinBudget) {
    params.set("budget", "within");
  }
  return params;
}

function snapshotKey(search: string): string {
  return `${SNAPSHOT_PREFIX}${search}`;
}

function readSnapshot(search: string, viewerId: string | null): HomesSnapshot | null {
  try {
    const raw = window.sessionStorage.getItem(snapshotKey(search));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const rec = parsed as Record<string, unknown>;
    if (
      !Array.isArray(rec.items) ||
      rec.items.length > SNAPSHOT_MAX_ITEMS ||
      !rec.items.every(isHousingOption) ||
      (rec.nextCursor !== null && typeof rec.nextCursor !== "string") ||
      typeof rec.total !== "number" ||
      !Number.isFinite(rec.total) ||
      rec.total < 0 ||
      typeof rec.scrollY !== "number" ||
      !Number.isFinite(rec.scrollY) ||
      typeof rec.savedAt !== "number"
    ) {
      return null;
    }
    if (Date.now() - rec.savedAt >= SNAPSHOT_TTL_MS) {
      window.sessionStorage.removeItem(snapshotKey(search));
      return null;
    }
    if (rec.viewerId !== undefined && rec.viewerId !== viewerId) {
      return null;
    }
    return {
      items: rec.items,
      nextCursor: rec.nextCursor,
      total: rec.total,
      scrollY: rec.scrollY,
      savedAt: rec.savedAt,
      viewerId:
        rec.viewerId === undefined
          ? undefined
          : (rec.viewerId as string | null),
    };
  } catch {
    return null;
  }
}

function removeSnapshot(search: string): void {
  try {
    window.sessionStorage.removeItem(snapshotKey(search));
  } catch {
    // Ignore storage errors.
  }
}

function writeSnapshot(search: string, snapshot: HomesSnapshot): void {
  // Never store a truncated list paired with a cursor past the cap (would skip items).
  if (snapshot.items.length > SNAPSHOT_MAX_ITEMS) {
    removeSnapshot(search);
    return;
  }
  try {
    window.sessionStorage.setItem(snapshotKey(search), JSON.stringify(snapshot));
  } catch {
    // Storage quota or private browsing; safe to skip.
  }
}

function dedupeItems(existing: HousingOption[], incoming: HousingOption[]): HousingOption[] {
  const seen = new Set(existing.map((entry) => entry.id));
  const appended: HousingOption[] = [];
  for (const entry of incoming) {
    if (!seen.has(entry.id)) {
      seen.add(entry.id);
      appended.push(entry);
    }
  }
  return appended;
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  );
}

function homeCountLabel(total: number): string {
  return `${total} ${total === 1 ? "home" : "homes"}`;
}

function SkeletonCard() {
  return (
    <li className="homes-grid__item" aria-hidden="true">
      <div className="homes-skeleton">
        <div className="homes-skeleton__media" />
        <div className="homes-skeleton__body">
          <div className="homes-skeleton__row">
            <span className="homes-skeleton__bar homes-skeleton__bar--chip" />
            <span className="homes-skeleton__bar homes-skeleton__bar--chip-sm" />
          </div>
          <span className="homes-skeleton__bar homes-skeleton__bar--price" />
          <span className="homes-skeleton__bar homes-skeleton__bar--breakdown" />
          <span className="homes-skeleton__bar homes-skeleton__bar--title" />
          <span className="homes-skeleton__bar homes-skeleton__bar--meta" />
          <div className="homes-skeleton__footer">
            <span className="homes-skeleton__bar homes-skeleton__bar--cta" />
            <span className="homes-skeleton__bar homes-skeleton__bar--link" />
          </div>
        </div>
      </div>
    </li>
  );
}

function CheckIcon() {
  return (
    <svg
      className="homes-chip__check"
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M3.5 8.5L6.5 11.5L12.5 4.5"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MapPinIcon() {
  return (
    <svg
      className="homes-hero__map-icon"
      width="16"
      height="16"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M10 18s6-5.2 6-10a6 6 0 1 0-12 0c0 4.8 6 10 6 10Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <circle cx="10" cy="8" r="2.2" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

function HomeOutlineIcon() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1v-9.5Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function HomesPage() {
  const { user, session } = useAuth();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const viewerId = session?.user.id ?? null;
  const isSignedIn = Boolean(session);
  const role = userRole(user);
  const canListHome = user !== null && (role === "landlord" || role === "admin");

  const filters = useMemo(
    () => parseFilters(searchParams, isSignedIn),
    [searchParams, isSignedIn],
  );
  const hasActiveChips =
    filters.housingTypes.length > 0 ||
    filters.availableNow ||
    filters.withinBudget;

  const [reloadNonce, setReloadNonce] = useState(0);
  const currentQueryKey = makeQueryKey(location.search, viewerId, reloadNonce);

  const [initialRestore] = useState<{
    snapshot: HomesSnapshot | null;
    queryKey: string | null;
  }>(() => {
    const snap = readSnapshot(location.search, viewerId);
    return {
      snapshot: snap,
      queryKey: snap ? makeQueryKey(location.search, viewerId, 0) : null,
    };
  });

  const [listState, setListState] = useState<ListState>(() =>
    initialRestore.snapshot && initialRestore.queryKey !== null
      ? {
          queryKey: initialRestore.queryKey,
          items: initialRestore.snapshot.items,
          nextCursor: initialRestore.snapshot.nextCursor,
          total: initialRestore.snapshot.total,
          initialLoading: false,
          initialError: null,
          loadingMore: false,
          loadMoreError: null,
          focusRequest: null,
        }
      : {
          queryKey: currentQueryKey,
          items: [],
          nextCursor: null,
          total: null,
          initialLoading: true,
          initialError: null,
          loadingMore: false,
          loadMoreError: null,
          focusRequest: null,
        },
  );

  const firstNewCardLinkRef = useRef<HTMLAnchorElement | null>(null);
  const lastFocusedTokenRef = useRef<number>(0);
  const focusTokenSeqRef = useRef<number>(0);
  const requestGenRef = useRef<number>(0);
  const abortRef = useRef<AbortController | null>(null);
  const staleCursorRetriedRef = useRef(false);

  const isQueryStale = listState.queryKey !== currentQueryKey;

  // Keep latest state in a ref (synced in an effect) for clean unmount snapshot persistence.
  const latestRef = useRef({
    items: listState.items,
    nextCursor: listState.nextCursor,
    total: listState.total,
    initialLoading: listState.initialLoading || isQueryStale,
    initialError: listState.initialError,
    search: location.search,
    viewerId,
  });

  useEffect(() => {
    latestRef.current = {
      items: listState.items,
      nextCursor: listState.nextCursor,
      total: listState.total,
      initialLoading: listState.initialLoading || isQueryStale,
      initialError: listState.initialError,
      search: location.search,
      viewerId,
    };
  }, [
    listState.items,
    listState.nextCursor,
    listState.total,
    listState.initialLoading,
    listState.initialError,
    isQueryStale,
    location.search,
    viewerId,
  ]);

  // Restore scroll position after cards render when coming back from a listing detail page.
  useEffect(() => {
    const restoredScrollY = initialRestore.snapshot?.scrollY;
    if (restoredScrollY === undefined) return;
    let rafId = 0;
    rafId = window.requestAnimationFrame(() => {
      window.scrollTo({ top: restoredScrollY, behavior: "instant" });
      rafId = 0;
    });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [initialRestore]);

  // Save snapshot on unmount so browser Back returns to the exact list and scroll position.
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      const latest = latestRef.current;
      if (
        !latest.initialLoading &&
        latest.initialError === null &&
        latest.total !== null
      ) {
        writeSnapshot(latest.search, {
          items: latest.items,
          nextCursor: latest.nextCursor,
          total: latest.total,
          scrollY: window.scrollY,
          savedAt: Date.now(),
          viewerId: latest.viewerId,
        });
      }
    };
  }, []);

  // Move keyboard focus to the first newly appended card after "Show more homes".
  useEffect(() => {
    const req = listState.focusRequest;
    if (isQueryStale || !req || req.token === lastFocusedTokenRef.current) {
      return;
    }
    if (firstNewCardLinkRef.current) {
      firstNewCardLinkRef.current.focus();
      lastFocusedTokenRef.current = req.token;
    }
  }, [isQueryStale, listState.focusRequest, listState.items.length]);

  const queryParams = useMemo(
    () => ({
      sort: filters.sort,
      housingTypes: filters.housingTypes,
      availableBy: filters.availableNow ? localTodayIso() : undefined,
      withinBudget: filters.withinBudget ? true : undefined,
    }),
    [filters],
  );

  // Initial / filter-change / auth-change fetch.
  // Checking initialRestore.queryKey (immutable) instead of a mutable ref makes this safe under StrictMode.
  useEffect(() => {
    if (
      initialRestore.queryKey !== null &&
      currentQueryKey === initialRestore.queryKey
    ) {
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const gen = ++requestGenRef.current;
    staleCursorRetriedRef.current = false;

    fetchHomes(queryParams, {
      session,
      signal: controller.signal,
    })
      .then((page) => {
        if (controller.signal.aborted || gen !== requestGenRef.current) return;
        setListState({
          queryKey: currentQueryKey,
          items: dedupeItems([], page.items),
          nextCursor: page.next_cursor,
          total: page.total,
          initialLoading: false,
          initialError: null,
          loadingMore: false,
          loadMoreError: null,
          focusRequest: null,
        });
      })
      .catch((error: unknown) => {
        if (
          controller.signal.aborted ||
          gen !== requestGenRef.current ||
          isAbortError(error)
        ) {
          return;
        }
        setListState({
          queryKey: currentQueryKey,
          items: [],
          nextCursor: null,
          total: null,
          initialLoading: false,
          initialError:
            error instanceof Error
              ? error.message
              : "Could not load homes right now. Please try again.",
          loadingMore: false,
          loadMoreError: null,
          focusRequest: null,
        });
      });

    return () => {
      controller.abort();
    };
  }, [currentQueryKey, initialRestore.queryKey, queryParams, session]);

  const updateFilters = useCallback(
    (next: ParsedFilters) => {
      removeSnapshot(location.search);
      abortRef.current?.abort();
      setSearchParams(buildSearchParams(next), { replace: true });
    },
    [location.search, setSearchParams],
  );

  function handleToggleType(type: HousingType) {
    const exists = filters.housingTypes.includes(type);
    const housingTypes = exists
      ? filters.housingTypes.filter((t) => t !== type)
      : [...filters.housingTypes, type];
    updateFilters({ ...filters, housingTypes });
  }

  function handleToggleAvailableNow() {
    updateFilters({ ...filters, availableNow: !filters.availableNow });
  }

  function handleToggleWithinBudget() {
    updateFilters({ ...filters, withinBudget: !filters.withinBudget });
  }

  function handleClearFilters() {
    updateFilters({
      ...filters,
      housingTypes: [],
      availableNow: false,
      withinBudget: false,
    });
  }

  function handleSortChange(nextSort: BrowseSort) {
    if (nextSort === filters.sort) return;
    updateFilters({ ...filters, sort: nextSort });
  }

  function handleRetryInitial() {
    setReloadNonce((n) => n + 1);
  }

  async function handleLoadMore() {
    if (isQueryStale || !listState.nextCursor || listState.loadingMore) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const gen = ++requestGenRef.current;
    const loadQueryKey = currentQueryKey;

    setListState((prev) =>
      prev.queryKey !== loadQueryKey
        ? prev
        : {
            ...prev,
            loadingMore: true,
            loadMoreError: null,
          },
    );

    try {
      const page = await fetchHomes(queryParams, {
        cursor: listState.nextCursor,
        session,
        signal: controller.signal,
      });
      if (controller.signal.aborted || gen !== requestGenRef.current) return;

      staleCursorRetriedRef.current = false;
      const nextToken = ++focusTokenSeqRef.current;
      setListState((prev) => {
        if (prev.queryKey !== loadQueryKey) return prev;
        const appended = dedupeItems(prev.items, page.items);
        return {
          ...prev,
          items: appended.length > 0 ? [...prev.items, ...appended] : prev.items,
          nextCursor: page.next_cursor,
          total: page.total,
          loadingMore: false,
          loadMoreError: null,
          focusRequest:
            appended.length > 0
              ? { index: prev.items.length, token: nextToken }
              : prev.focusRequest,
        };
      });
    } catch (error: unknown) {
      if (
        controller.signal.aborted ||
        gen !== requestGenRef.current ||
        isAbortError(error)
      ) {
        return;
      }

      // Stale cursor on load more: restart once from the first batch silently.
      if (isInvalidCursorError(error) && !staleCursorRetriedRef.current) {
        staleCursorRetriedRef.current = true;
        try {
          const fresh = await fetchHomes(queryParams, {
            session,
            signal: controller.signal,
          });
          if (controller.signal.aborted || gen !== requestGenRef.current) return;
          setListState((prev) =>
            prev.queryKey !== loadQueryKey
              ? prev
              : {
                  ...prev,
                  items: dedupeItems([], fresh.items),
                  nextCursor: fresh.next_cursor,
                  total: fresh.total,
                  loadingMore: false,
                  loadMoreError: null,
                  focusRequest: null,
                },
          );
          return;
        } catch (retryError: unknown) {
          if (
            controller.signal.aborted ||
            gen !== requestGenRef.current ||
            isAbortError(retryError)
          ) {
            return;
          }
          setListState((prev) =>
            prev.queryKey !== loadQueryKey
              ? prev
              : {
                  ...prev,
                  loadingMore: false,
                  loadMoreError:
                    retryError instanceof Error
                      ? retryError.message
                      : "Could not load more homes. Please try again.",
                },
          );
          return;
        }
      }

      setListState((prev) =>
        prev.queryKey !== loadQueryKey
          ? prev
          : {
              ...prev,
              loadingMore: false,
              loadMoreError:
                error instanceof Error
                  ? error.message
                  : "Could not load more homes. Please try again.",
            },
      );
    }
  }

  // Derive active view state: when URL or auth changes externally, immediately show loading skeletons
  // so stale cards and stale cursors are never interactive while the new initial fetch runs.
  const initialLoading = isQueryStale || listState.initialLoading;
  const initialError = isQueryStale ? null : listState.initialError;
  const items = isQueryStale ? [] : listState.items;
  const nextCursor = isQueryStale ? null : listState.nextCursor;
  const total = isQueryStale ? null : listState.total;
  const loadingMore = isQueryStale ? false : listState.loadingMore;
  const loadMoreError = isQueryStale ? null : listState.loadMoreError;
  const focusRequest = isQueryStale ? null : listState.focusRequest;

  const currentReturnTo = `${location.pathname}${location.search}`;
  const isEmpty = !initialLoading && !initialError && items.length === 0;

  return (
    <div className="homes-page">
      <Navigation />

      <main className="homes-main">
        <header className="homes-hero">
          <div className="homes-hero__inner">
            <div className="homes-hero__copy">
              <h1 className="homes-hero__title">All homes</h1>
              <p className="homes-hero__subtitle">
                Every home open for rent on GoodAbode.
              </p>
            </div>

            <div className="homes-hero__meta">
              <span
                className="homes-count-pill"
                aria-live="polite"
                aria-atomic="true"
              >
                {total !== null ? homeCountLabel(total) : "Loading…"}
              </span>
              <Link className="homes-hero__map-link" to="/explore">
                <MapPinIcon />
                <span>View on map →</span>
              </Link>
            </div>
          </div>
        </header>

        <div className="homes-content">
          <section
            className="homes-toolbar"
            aria-label="Filter and sort homes"
          >
            <div
              className="homes-chips"
              role="group"
              aria-label="Quick filters"
            >
              {TYPE_CHIPS.map((chip) => {
                const active = filters.housingTypes.includes(chip.type);
                return (
                  <button
                    key={chip.type}
                    type="button"
                    className="homes-chip"
                    aria-pressed={active}
                    onClick={() => handleToggleType(chip.type)}
                  >
                    {active ? (
                      <CheckIcon />
                    ) : (
                      <span
                        className={`homes-chip__dot homes-chip__dot--${chip.type}`}
                        aria-hidden="true"
                      />
                    )}
                    <span>{chip.label}</span>
                  </button>
                );
              })}

              <button
                type="button"
                className="homes-chip"
                aria-pressed={filters.availableNow}
                onClick={handleToggleAvailableNow}
              >
                {filters.availableNow ? (
                  <CheckIcon />
                ) : (
                  <span
                    className="homes-chip__dot homes-chip__dot--available"
                    aria-hidden="true"
                  />
                )}
                <span>Available now</span>
              </button>

              {isSignedIn && (
                <button
                  type="button"
                  className="homes-chip"
                  aria-pressed={filters.withinBudget}
                  onClick={handleToggleWithinBudget}
                >
                  {filters.withinBudget ? (
                    <CheckIcon />
                  ) : (
                    <span
                      className="homes-chip__dot homes-chip__dot--budget"
                      aria-hidden="true"
                    />
                  )}
                  <span>Within my budget</span>
                </button>
              )}

              {hasActiveChips && (
                <button
                  type="button"
                  className="homes-chips__clear"
                  onClick={handleClearFilters}
                >
                  Clear
                </button>
              )}
            </div>

            <div className="homes-sort">
              <label className="homes-sort__label" htmlFor="homes-sort-select">
                Sort
              </label>
              <select
                id="homes-sort-select"
                className="homes-sort__select"
                value={filters.sort}
                onChange={(event) =>
                  handleSortChange(event.target.value as BrowseSort)
                }
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </section>

          <section aria-labelledby="homes-results-heading">
            <h2 id="homes-results-heading" className="visually-hidden">
              Results
            </h2>

            {initialLoading && (
              <>
                <p className="visually-hidden" role="status">
                  Loading homes…
                </p>
                <ul className="homes-grid">
                  {Array.from({ length: INITIAL_SKELETON_COUNT }, (_, idx) => (
                    <SkeletonCard key={`init-skeleton-${idx}`} />
                  ))}
                </ul>
              </>
            )}

            {initialError && (
              <div className="homes-state homes-state--error" role="alert">
                <div className="homes-state__icon" aria-hidden="true">
                  <HomeOutlineIcon />
                </div>
                <p className="homes-state__message">{initialError}</p>
                <div className="homes-state__actions">
                  <button
                    type="button"
                    className="homes-state__btn"
                    onClick={handleRetryInitial}
                  >
                    Retry
                  </button>
                </div>
              </div>
            )}

            {isEmpty && (
              <div className="homes-state">
                <div className="homes-state__icon" aria-hidden="true">
                  <HomeOutlineIcon />
                </div>
                {hasActiveChips ? (
                  <>
                    <p className="homes-state__message">
                      No homes match these filters.
                    </p>
                    <div className="homes-state__actions">
                      <button
                        type="button"
                        className="homes-state__btn"
                        onClick={handleClearFilters}
                      >
                        Clear filters
                      </button>
                      {filters.withinBudget && (
                        <Link className="homes-state__link" to="/budget">
                          Set a budget
                        </Link>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <p className="homes-state__message">
                      No homes are listed right now.
                    </p>
                    {canListHome && (
                      <div className="homes-state__actions">
                        <Link className="homes-state__link" to="/housing">
                          List a home
                        </Link>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {!initialLoading && !initialError && items.length > 0 && (
              <>
                <ul className="homes-grid">
                  {items.map((option, index) => (
                    <li key={option.id} className="homes-grid__item">
                      <HomeListingCard
                        option={option}
                        priority={
                          index === 0
                            ? "high"
                            : index < 4
                              ? "eager"
                              : "lazy"
                        }
                        titleLinkRef={
                          focusRequest !== null && index === focusRequest.index
                            ? firstNewCardLinkRef
                            : undefined
                        }
                        returnTo={currentReturnTo}
                      />
                    </li>
                  ))}
                  {loadingMore &&
                    Array.from({ length: LOAD_MORE_SKELETON_COUNT }, (_, idx) => (
                      <SkeletonCard key={`more-skeleton-${idx}`} />
                    ))}
                </ul>

                {loadMoreError && (
                  <div className="homes-load-error" role="alert">
                    <span>{loadMoreError}</span>
                    <button
                      type="button"
                      className="homes-load-error__btn"
                      onClick={() => void handleLoadMore()}
                    >
                      Retry
                    </button>
                  </div>
                )}

                <div className="homes-pagination">
                  {nextCursor !== null ? (
                    <>
                      {total !== null && (
                        <p className="homes-pagination__status">
                          Showing {items.length} of {total}
                        </p>
                      )}
                      <button
                        type="button"
                        className="homes-pagination__btn"
                        disabled={loadingMore}
                        onClick={() => void handleLoadMore()}
                      >
                        {loadingMore ? "Loading…" : "Show more homes"}
                      </button>
                    </>
                  ) : (
                    total !== null && (
                      <div className="homes-pagination__end">
                        <span>
                          You&apos;ve seen all {homeCountLabel(total)}.
                        </span>
                        <Link
                          className="homes-pagination__map-link"
                          to="/explore"
                        >
                          View on map
                        </Link>
                      </div>
                    )
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
