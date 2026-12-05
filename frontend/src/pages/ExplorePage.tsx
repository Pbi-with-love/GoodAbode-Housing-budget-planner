import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import FindHomesPanel, {
  type ActiveFilterChip,
  type ActiveFilterKey,
} from "../components/FindHomesPanel";
import HousingList, {
  type HousingListStatus,
  type HousingSortOption,
} from "../components/HousingList";
import RecommendedHomes from "../components/RecommendedHomes";
import TampereMap from "../components/TampereMap";
import Navigation from "../components/Navigation";
import { destinations, resolveDestination } from "../data/destinations";
import { TAMPERE_PLACES } from "../data/tamperePlaces";
import { hasUsableBudget } from "../lib/budget";
import {
  estimateCommute,
  haversineKm,
  shortDestinationName,
} from "../lib/commute";
import {
  DEFAULT_NEARBY_RADIUS,
  HOUSING_TYPES,
  NEARBY_RADII,
  PLACE_CATEGORIES,
  type HousingOption,
  type PlaceCategory,
  type RecommendedOption,
} from "../lib/housing";
import { fetchRecommendations, listHousingOptions } from "../services/housingService";
import "../App.css";
import { useAuth } from "../auth/AuthContext";
import type { AuthSession } from "../lib/auth";
import { fetchBudget } from "../services/budgetService";
import ExploreBudget, { type BudgetState } from "../components/ExploreBudget";
import HousingComparison from "../components/HousingComparison";
import "./HousingAffordability.css";

type ClientFilters = {
  location: string;
  destinationId: string;
  budget: string;
  housingType: string;
  maximumUtilities: string;
  minimumBedrooms: string;
  maxCommuteMinutes: string;
};

type AppliedFilters = ClientFilters & {
  preferredCategories: PlaceCategory[];
  nearbyRadius: string;
};

type RecommendationState = {
  status: "idle" | "loading" | "success" | "error";
  items: RecommendedOption[];
  total: number;
  error: string;
};

const IDLE_RECOMMENDATIONS: RecommendationState = {
  status: "idle",
  items: [],
  total: 0,
  error: "",
};

function filterHousingOptions<T extends HousingOption>(
  source: T[],
  filters: ClientFilters,
): T[] {
  const query = filters.location.trim().toLowerCase();
  const budgetLimit = Number(filters.budget);
  const utilitiesLimit = Number(filters.maximumUtilities);
  const bedroomMinimum = Number(filters.minimumBedrooms);
  const commuteLimit = Number(filters.maxCommuteMinutes);
  const resolvedDestination = filters.destinationId
    ? resolveDestination(filters.destinationId)
    : undefined;

  return source.filter((option) => {
    const locationText = [
      option.name,
      option.location.address,
      option.location.city,
      option.location.postal_code,
    ]
      .join(" ")
      .toLowerCase();

    const matchesLocation =
      query.length === 0 || locationText.includes(query);

    const matchesBudget =
      filters.budget.trim() === "" ||
      (Number.isFinite(budgetLimit) && option.total <= budgetLimit);

    const matchesBedrooms =
      filters.minimumBedrooms === "" ||
      (Number.isFinite(bedroomMinimum) && option.bedrooms >= bedroomMinimum);

    const matchesHousingType =
      filters.housingType === "" ||
      option.housing_type === filters.housingType;

    const matchesUtilities =
      filters.maximumUtilities.trim() === "" ||
      (Number.isFinite(utilitiesLimit) &&
        option.utilities <= utilitiesLimit);

    const matchesCommute =
      filters.maxCommuteMinutes === "" ||
      !resolvedDestination ||
      (Number.isFinite(commuteLimit) &&
        estimateCommute(option.location, resolvedDestination).transitMinutes <=
          commuteLimit);

    return (
      matchesLocation &&
      matchesBudget &&
      matchesUtilities &&
      matchesBedrooms &&
      matchesHousingType &&
      matchesCommute
    );
  });
}

function housingTypeName(value: string): string {
  return HOUSING_TYPES.find((item) => item.value === value)?.label ?? value;
}

function radiusName(value: string): string {
  return NEARBY_RADII.find((item) => item.value === value)?.label ?? `${value} m`;
}

function categoryName(category: PlaceCategory): string {
  return (
    PLACE_CATEGORIES.find((item) => item.value === category)?.label ?? category
  );
}

function ExplorePage() {
  const { session } = useAuth();
  // Reset account-specific results when signing in, signing out, or changing accounts.
  return <ExploreContent key={session?.access_token ?? "guest"} session={session} />;
}

function ExploreContent({ session }: { session: AuthSession | null }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [budgetState, setBudgetState] = useState<BudgetState>({ status: "loading" });
  const [comparedIds, setComparedIds] = useState<string[]>([]);

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    fetchBudget(session)
      .then((saved) => {
        if (!cancelled) setBudgetState({ status: "success", budget: saved });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setBudgetState({
            status: "error",
            message:
              error instanceof Error
                ? error.message
                : "Please try again from Account settings.",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  const initialLocation = searchParams.get("location") ?? "";
  const requestedDestinationId = searchParams.get("destination") ?? "";
  const initialDestinationId = resolveDestination(requestedDestinationId)
    ? requestedDestinationId
    : "";

  const [options, setOptions] = useState<HousingOption[]>([]);
  const [status, setStatus] = useState<HousingListStatus>("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [selectedHousingId, setSelectedHousingId] = useState<string | null>(
    null,
  );
  const [sortBy, setSortBy] = useState<HousingSortOption>("default");

  const [preferredCategories, setPreferredCategories] = useState<
    PlaceCategory[]
  >([]);
  const [nearbyRadius, setNearbyRadius] = useState(DEFAULT_NEARBY_RADIUS);
  const [recommendations, setRecommendations] =
    useState<RecommendationState>(IDLE_RECOMMENDATIONS);
  const recommendationRequestId = useRef(0);

  const [location, setLocation] = useState(initialLocation);
  const [destinationId, setDestinationId] = useState(initialDestinationId);
  const [budget, setBudget] = useState("");
  const [maximumUtilities, setMaximumUtilities] = useState("");
  const [minimumBedrooms, setMinimumBedrooms] = useState("");
  const [housingType, setHousingType] = useState("");
  const [maxCommuteMinutes, setMaxCommuteMinutes] = useState("");
  const [destinationResetKey, setDestinationResetKey] = useState(0);

  const [appliedFilters, setAppliedFilters] = useState<AppliedFilters>({
    location: initialLocation,
    destinationId: initialDestinationId,
    budget: "",
    housingType: "",
    maximumUtilities: "",
    minimumBedrooms: "",
    maxCommuteMinutes: "",
    preferredCategories: [],
    nearbyRadius: DEFAULT_NEARBY_RADIUS,
  });

  useEffect(() => {
    let cancelled = false;

    listHousingOptions(session)
      .then((loadedOptions) => {
        if (cancelled) {
          return;
        }

        setOptions(loadedOptions);
        setSelectedHousingId(loadedOptions[0]?.id ?? null);
        setStatus("success");
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }

        setOptions([]);
        setSelectedHousingId(null);
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Unable to load housing options.",
        );
        setStatus("error");
      });

    return () => {
      cancelled = true;
    };
  }, [session]);

  async function retryHousingLoad() {
    setStatus("loading");
    setErrorMessage("");

    try {
      const loadedOptions = await listHousingOptions(session);

      setOptions(loadedOptions);
      setSelectedHousingId(loadedOptions[0]?.id ?? null);
      setStatus("success");
    } catch (error) {
      setOptions([]);
      setSelectedHousingId(null);
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to load housing options.",
      );
      setStatus("error");
    }
  }

  // While preferences are applied the list, map, and recommendation cards all
  // pass through the same client filters so they can never disagree.
  const recommendationsApplied = recommendations.status === "success";
  const filteredRecommendations = useMemo(
    () =>
      recommendationsApplied
        ? filterHousingOptions(recommendations.items, appliedFilters)
        : [],
    [recommendationsApplied, recommendations.items, appliedFilters],
  );

  const filteredOptions = useMemo(
    () =>
      recommendationsApplied
        ? filteredRecommendations
        : filterHousingOptions(options, appliedFilters),
    [recommendationsApplied, filteredRecommendations, options, appliedFilters],
  );

  const appliedDestination = useMemo(
    () =>
      appliedFilters.destinationId
        ? resolveDestination(appliedFilters.destinationId)
        : undefined,
    [appliedFilters.destinationId],
  );

  // Keep the applied destination in the URL so a reload or a shared link keeps the commute view.
  useEffect(() => {
    const id = appliedFilters.destinationId;
    if ((searchParams.get("destination") ?? "") === id) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id) next.set("destination", id);
        else next.delete("destination");
        return next;
      },
      { replace: true },
    );
  }, [appliedFilters.destinationId, searchParams, setSearchParams]);

  const effectiveSort: HousingSortOption =
    sortBy === "nearest" && !appliedDestination ? "default" : sortBy;

  const sortedOptions = useMemo(() => {
    if (effectiveSort === "price_asc") {
      return [...filteredOptions].sort((a, b) => a.total - b.total);
    }
    if (effectiveSort === "nearest" && appliedDestination) {
      const destCoords = {
        latitude: appliedDestination.coordinates.lat,
        longitude: appliedDestination.coordinates.lng,
      };
      return [...filteredOptions].sort(
        (a, b) =>
          haversineKm(a.location, destCoords) -
          haversineKm(b.location, destCoords),
      );
    }
    return filteredOptions;
  }, [filteredOptions, effectiveSort, appliedDestination]);

  const liveMatchCount = useMemo(() => {
    if (status !== "success") return null;
    const sameAmenities =
      recommendationsApplied &&
      preferredCategories.length === appliedFilters.preferredCategories.length &&
      preferredCategories.every((cat) =>
        appliedFilters.preferredCategories.includes(cat),
      ) &&
      nearbyRadius === appliedFilters.nearbyRadius;
    if (preferredCategories.length > 0 && !sameAmenities) {
      return null;
    }
    const base = sameAmenities ? recommendations.items : options;
    return filterHousingOptions(base, {
      location,
      destinationId,
      budget,
      housingType,
      maximumUtilities,
      minimumBedrooms,
      maxCommuteMinutes: destinationId ? maxCommuteMinutes : "",
    }).length;
  }, [
    status,
    recommendationsApplied,
    recommendations.items,
    options,
    preferredCategories,
    appliedFilters.preferredCategories,
    appliedFilters.nearbyRadius,
    nearbyRadius,
    location,
    destinationId,
    budget,
    housingType,
    maximumUtilities,
    minimumBedrooms,
    maxCommuteMinutes,
  ]);

  const activeChips = useMemo<ActiveFilterChip[]>(() => {
    const chips: ActiveFilterChip[] = [];

    if (appliedFilters.location.trim()) {
      chips.push({
        key: "location",
        label: `Where: ${appliedFilters.location.trim()}`,
      });
    }
    if (appliedDestination) {
      chips.push({
        key: "destination",
        label: `To: ${shortDestinationName(appliedDestination)}`,
      });
    }
    if (appliedFilters.budget.trim()) {
      chips.push({
        key: "budget",
        label: `Max €${appliedFilters.budget.trim()}/mo`,
      });
    }
    if (appliedFilters.minimumBedrooms) {
      chips.push({
        key: "bedrooms",
        label:
          appliedFilters.minimumBedrooms === "1"
            ? "1+ bedroom"
            : `${appliedFilters.minimumBedrooms}+ bedrooms`,
      });
    }
    if (appliedFilters.housingType) {
      chips.push({
        key: "housingType",
        label: housingTypeName(appliedFilters.housingType),
      });
    }
    if (appliedFilters.maximumUtilities.trim()) {
      chips.push({
        key: "maximumUtilities",
        label: `Utilities ≤ €${appliedFilters.maximumUtilities.trim()}`,
      });
    }
    if (appliedDestination && appliedFilters.maxCommuteMinutes) {
      chips.push({
        key: "maxCommute",
        label: `Transit ≤ ${appliedFilters.maxCommuteMinutes} min`,
      });
    }
    for (const category of appliedFilters.preferredCategories) {
      chips.push({
        key: `amenity:${category}`,
        label: `${categoryName(category)} (${radiusName(appliedFilters.nearbyRadius)})`,
      });
    }

    return chips;
  }, [appliedFilters, appliedDestination]);

  const visibleSelectedHousingId =
    selectedHousingId === ""
      ? null
      : sortedOptions.some((option) => option.id === selectedHousingId)
        ? selectedHousingId
        : (sortedOptions[0]?.id ?? null);

  const comparisonOptions = comparedIds.flatMap((id) => {
    const option = options.find((item) => item.id === id);
    return option ? [option] : [];
  });
  const savedBudget =
    budgetState.status === "success" && hasUsableBudget(budgetState.budget)
      ? budgetState.budget
      : null;

  function toggleComparison(id: string) {
    setComparedIds((current) =>
      current.includes(id)
        ? current.filter((selectedId) => selectedId !== id)
        : current.length < 3
          ? [...current, id]
          : current,
    );
  }

  function handleDestinationChange(nextId: string) {
    setDestinationId(nextId);
    if (!nextId) {
      setMaxCommuteMinutes("");
      if (sortBy === "nearest") setSortBy("default");
    }
    // The destination only adds commute info and the map pin, so it applies at once instead of waiting for Search.
    setAppliedFilters((prev) => ({
      ...prev,
      destinationId: nextId,
      maxCommuteMinutes: nextId ? prev.maxCommuteMinutes : "",
    }));
  }

  function togglePreference(category: PlaceCategory) {
    setPreferredCategories((current) =>
      current.includes(category)
        ? current.filter((item) => item !== category)
        : [...current, category],
    );
  }

  async function loadRecommendations(
    categories: PlaceCategory[],
    radius: string,
  ) {
    const requestId = ++recommendationRequestId.current;
    setRecommendations({ status: "loading", items: [], total: 0, error: "" });

    try {
      const page = await fetchRecommendations(
        { near: categories, maxNearbyM: Number(radius) },
        session,
      );

      if (requestId !== recommendationRequestId.current) return;

      setRecommendations({
        status: "success",
        items: page.items,
        total: page.total,
        error: "",
      });
      setSelectedHousingId(page.items[0]?.id ?? null);
    } catch (error) {
      if (requestId !== recommendationRequestId.current) return;

      setRecommendations({
        status: "error",
        items: [],
        total: 0,
        error:
          error instanceof Error
            ? error.message
            : "Unable to load recommendations.",
      });
    }
  }

  function handleSearch() {
    const effectiveMaxCommute = destinationId ? maxCommuteMinutes : "";

    setAppliedFilters({
      location,
      destinationId,
      budget,
      housingType,
      maximumUtilities,
      minimumBedrooms,
      maxCommuteMinutes: effectiveMaxCommute,
      preferredCategories: [...preferredCategories],
      nearbyRadius,
    });

    if (!destinationId && sortBy === "nearest") {
      setSortBy("default");
    }

    if (preferredCategories.length > 0) {
      void loadRecommendations(preferredCategories, nearbyRadius);
    } else {
      recommendationRequestId.current += 1;
      setRecommendations(IDLE_RECOMMENDATIONS);
    }
  }

  function handleRemoveFilter(key: ActiveFilterKey) {
    if (key === "location") {
      setLocation("");
      setAppliedFilters((prev) => ({ ...prev, location: "" }));
      return;
    }
    if (key === "destination") {
      setDestinationId("");
      setMaxCommuteMinutes("");
      setAppliedFilters((prev) => ({
        ...prev,
        destinationId: "",
        maxCommuteMinutes: "",
      }));
      if (sortBy === "nearest") setSortBy("default");
      return;
    }
    if (key === "budget") {
      setBudget("");
      setAppliedFilters((prev) => ({ ...prev, budget: "" }));
      return;
    }
    if (key === "bedrooms") {
      setMinimumBedrooms("");
      setAppliedFilters((prev) => ({ ...prev, minimumBedrooms: "" }));
      return;
    }
    if (key === "housingType") {
      setHousingType("");
      setAppliedFilters((prev) => ({ ...prev, housingType: "" }));
      return;
    }
    if (key === "maximumUtilities") {
      setMaximumUtilities("");
      setAppliedFilters((prev) => ({ ...prev, maximumUtilities: "" }));
      return;
    }
    if (key === "maxCommute") {
      setMaxCommuteMinutes("");
      setAppliedFilters((prev) => ({ ...prev, maxCommuteMinutes: "" }));
      return;
    }
    if (key.startsWith("amenity:")) {
      const category = key.slice("amenity:".length) as PlaceCategory;
      const nextCategories = appliedFilters.preferredCategories.filter(
        (item) => item !== category,
      );
      setPreferredCategories((prev) => prev.filter((item) => item !== category));
      setAppliedFilters((prev) => ({
        ...prev,
        preferredCategories: nextCategories,
      }));
      if (nextCategories.length > 0) {
        void loadRecommendations(nextCategories, appliedFilters.nearbyRadius);
      } else {
        recommendationRequestId.current += 1;
        setRecommendations(IDLE_RECOMMENDATIONS);
        setSelectedHousingId(options[0]?.id ?? null);
      }
    }
  }

  function handleClearAll() {
    recommendationRequestId.current += 1;
    setLocation("");
    setDestinationId("");
    setDestinationResetKey((current) => current + 1);
    setBudget("");
    setMaximumUtilities("");
    setMinimumBedrooms("");
    setHousingType("");
    setMaxCommuteMinutes("");
    setPreferredCategories([]);
    setNearbyRadius(DEFAULT_NEARBY_RADIUS);
    setSortBy("default");
    setRecommendations(IDLE_RECOMMENDATIONS);
    setSelectedHousingId(options[0]?.id ?? null);

    setAppliedFilters({
      location: "",
      destinationId: "",
      budget: "",
      housingType: "",
      maximumUtilities: "",
      minimumBedrooms: "",
      maxCommuteMinutes: "",
      preferredCategories: [],
      nearbyRadius: DEFAULT_NEARBY_RADIUS,
    });
  }

  return (
    <div className="explore-page">
      <Navigation />

      <main className="explore-page__main">
        <header className="explore-toolbar">
          <div className="explore-toolbar__heading">
            <div className="explore-toolbar__intro">
              <p className="eyebrow">Find your next home</p>
              <h1>Compare monthly housing costs</h1>
              <p>
                See rent, utilities and internet together. Choose homes to
                compare costs side by side.
              </p>
            </div>
            <ExploreBudget signedIn={Boolean(session)} state={budgetState} />
          </div>

          <FindHomesPanel
            location={location}
            destinationId={destinationId}
            budget={budget}
            minimumBedrooms={minimumBedrooms}
            maximumUtilities={maximumUtilities}
            housingType={housingType}
            maxCommuteMinutes={maxCommuteMinutes}
            preferredCategories={preferredCategories}
            nearbyRadius={nearbyRadius}
            destinations={destinations}
            placeSuggestions={TAMPERE_PLACES}
            submitting={recommendations.status === "loading"}
            errorMessage={
              recommendations.status === "error" ? recommendations.error : ""
            }
            liveMatchCount={liveMatchCount}
            activeChips={activeChips}
            destinationResetKey={destinationResetKey}
            onLocationChange={setLocation}
            onDestinationChange={handleDestinationChange}
            onBudgetChange={setBudget}
            onMinimumBedroomsChange={setMinimumBedrooms}
            onMaximumUtilitiesChange={setMaximumUtilities}
            onHousingTypeChange={setHousingType}
            onMaxCommuteChange={setMaxCommuteMinutes}
            onTogglePreference={togglePreference}
            onRadiusChange={setNearbyRadius}
            onRemoveFilter={handleRemoveFilter}
            onClearAll={handleClearAll}
            onSubmit={handleSearch}
          />
        </header>

        {(recommendations.status === "loading" ||
          recommendations.status === "success") && (
          <RecommendedHomes
            items={filteredRecommendations}
            total={filteredRecommendations.length}
            loading={recommendations.status === "loading"}
            errorMessage=""
            onSelect={setSelectedHousingId}
            selectedDestinationId={appliedFilters.destinationId}
          />
        )}

        <p className="comparison-hint">
          Select 2–3 homes to compare monthly costs side by side.
        </p>
        <HousingComparison
          options={comparisonOptions}
          budgetAmount={savedBudget?.amount ?? null}
          onRemove={(id) =>
            setComparedIds((current) => current.filter((item) => item !== id))
          }
          onClear={() => setComparedIds([])}
        />

        <div className="explore-workspace">
          <section className="explore-map" aria-label="Housing map">
            <TampereMap
              options={sortedOptions}
              selectedHousingId={visibleSelectedHousingId}
              selectedDestinationId={appliedFilters.destinationId}
              onSelectHousing={setSelectedHousingId}
            />
          </section>

          <HousingList
            options={sortedOptions}
            selectedHousingId={visibleSelectedHousingId}
            status={status}
            errorMessage={errorMessage}
            onSelect={setSelectedHousingId}
            showAffordability={savedBudget !== null}
            comparedIds={comparisonOptions.map((option) => option.id)}
            onToggleComparison={toggleComparison}
            selectedDestinationId={appliedFilters.destinationId}
            sortBy={effectiveSort}
            onSortChange={setSortBy}
            isRecommended={recommendationsApplied}
            onRetry={() => {
              void retryHousingLoad();
            }}
          />
        </div>
      </main>
    </div>
  );
}

export default ExplorePage;
