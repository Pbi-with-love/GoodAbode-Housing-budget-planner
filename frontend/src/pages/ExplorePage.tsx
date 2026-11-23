import { useEffect, useMemo, useState, type SubmitEventHandler } from "react";
import { useSearchParams } from "react-router-dom";
import HousingList, { type HousingListStatus } from "../components/HousingList";
import HousingPreferences from "../components/HousingPreferences";
import HousingSearchBar from "../components/HousingSearchBar";
import RecommendedHomes from "../components/RecommendedHomes";
import TampereMap from "../components/TampereMap";
import Navigation from "../components/Navigation";
import { destinations } from "../data/destinations";
import { TAMPERE_PLACES } from "../data/tamperePlaces";
import { hasUsableBudget } from "../lib/budget";
import {
  DEFAULT_NEARBY_RADIUS,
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

type AppliedFilters = {
  location: string;
  destinationId: string;
  budget: string;
  housingType: string;
  maximumUtilities: string;
  minimumBedrooms: string;
};

type RecommendationState = {
  status: "idle" | "loading" | "success" | "error";
  items: RecommendedOption[];
  total: number;
  error: string;
};

function ExplorePage() {
  const { session } = useAuth();
  // Reset account-specific results when signing in, signing out, or changing accounts.
  return <ExploreContent key={session?.access_token ?? "guest"} session={session} />;
}

function ExploreContent({ session }: { session: AuthSession | null }) {
  const [searchParams] = useSearchParams();
  const [budgetState, setBudgetState] = useState<BudgetState>({ status: "loading" });
  const [comparedIds, setComparedIds] = useState<string[]>([]);

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    fetchBudget(session).then((saved) => {
      if (!cancelled) setBudgetState({ status: "success", budget: saved });
    }).catch((error: unknown) => {
      if (!cancelled) setBudgetState({ status: "error", message: error instanceof Error ? error.message : "Please try again from Account settings." });
    });
    return () => { cancelled = true; };
  }, [session]);

  const initialLocation = searchParams.get("location") ?? "";
  const requestedDestinationId = searchParams.get("destination") ?? "";

  const initialDestinationId = destinations.some(
    (destination) => destination.id === requestedDestinationId,
  )
    ? requestedDestinationId
    : "";

  const [options, setOptions] = useState<HousingOption[]>([]);
  const [status, setStatus] = useState<HousingListStatus>("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [selectedHousingId, setSelectedHousingId] = useState<string | null>(
    null,
  );

  const [preferredCategories, setPreferredCategories] = useState<
    PlaceCategory[]
  >([]);
  const [nearbyRadius, setNearbyRadius] = useState(DEFAULT_NEARBY_RADIUS);
  const [recommendations, setRecommendations] = useState<RecommendationState>({
    status: "idle",
    items: [],
    total: 0,
    error: "",
  });

  const [location, setLocation] = useState(initialLocation);
  const [destinationId, setDestinationId] = useState(initialDestinationId);
  const [budget, setBudget] = useState("");
  const [maximumUtilities, setMaximumUtilities] = useState("");
  const [minimumBedrooms, setMinimumBedrooms] = useState("");
  const [housingType, setHousingType] = useState("");

  const [appliedFilters, setAppliedFilters] = useState<AppliedFilters>({
    location: initialLocation,
    destinationId: initialDestinationId,
    budget: "",
    housingType: "",
    maximumUtilities: "",
    minimumBedrooms: "",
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

  // While preferences are applied the list and the map show the ranked matches,
  // so the filter and the recommendation panel can never disagree.
  const recommendationsApplied = recommendations.status === "success";
  const sourceOptions = recommendationsApplied ? recommendations.items : options;

  const filteredOptions = useMemo(() => {
    const query = appliedFilters.location.trim().toLowerCase();
    const budgetLimit = Number(appliedFilters.budget);
    const utilitiesLimit = Number(appliedFilters.maximumUtilities);
    const bedroomMinimum = Number(appliedFilters.minimumBedrooms);

    return sourceOptions.filter((option) => {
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
        appliedFilters.budget === "" ||
        (Number.isFinite(budgetLimit) && option.total <= budgetLimit);

      const matchesBedrooms =
        appliedFilters.minimumBedrooms === "" ||
        (Number.isFinite(bedroomMinimum) && option.bedrooms >= bedroomMinimum);

      const matchesHousingType =
        appliedFilters.housingType === "" ||
        option.housing_type === appliedFilters.housingType;

      const matchesUtilities =
        appliedFilters.maximumUtilities === "" ||
        (Number.isFinite(utilitiesLimit) &&
          option.utilities <= utilitiesLimit);

      return (
        matchesLocation &&
        matchesBudget &&
        matchesUtilities &&
        matchesBedrooms &&
        matchesHousingType
      );
    });
  }, [sourceOptions, appliedFilters]);

  const visibleSelectedHousingId = selectedHousingId === "" ? null : filteredOptions.some(
    (option) => option.id === selectedHousingId,
  )
    ? selectedHousingId
    : (filteredOptions[0]?.id ?? null);

  const comparisonOptions = comparedIds.flatMap((id) => {
    const option = options.find((item) => item.id === id);
    return option ? [option] : [];
  });
  const savedBudget = budgetState.status === "success" && hasUsableBudget(budgetState.budget) ? budgetState.budget : null;

  function toggleComparison(id: string) {
    setComparedIds((current) => current.includes(id)
      ? current.filter((selectedId) => selectedId !== id)
      : current.length < 3 ? [...current, id] : current);
  }

  const handleSearch: SubmitEventHandler<HTMLFormElement> = (event) => {
    event.preventDefault();

    setAppliedFilters({
      location,
      destinationId,
      budget,
      housingType,
      maximumUtilities,
      minimumBedrooms,
    });
  };

  function togglePreference(category: PlaceCategory) {
    setPreferredCategories((current) =>
      current.includes(category)
        ? current.filter((item) => item !== category)
        : [...current, category],
    );
  }

  async function loadRecommendations() {
    if (preferredCategories.length === 0) {
      setRecommendations({
        status: "error",
        items: [],
        total: 0,
        error:
          "Choose at least one preference: public transport, groceries, hospitals or kindergartens.",
      });
      return;
    }

    setRecommendations({ status: "loading", items: [], total: 0, error: "" });

    try {
      const page = await fetchRecommendations(
        { near: preferredCategories, maxNearbyM: Number(nearbyRadius) },
        session,
      );

      setRecommendations({
        status: "success",
        items: page.items,
        total: page.total,
        error: "",
      });
      setSelectedHousingId(page.items[0]?.id ?? null);
    } catch (error) {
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

  const handlePreferences: SubmitEventHandler<HTMLFormElement> = (event) => {
    event.preventDefault();
    void loadRecommendations();
  };

  function clearPreferences() {
    setPreferredCategories([]);
    setRecommendations({ status: "idle", items: [], total: 0, error: "" });
    setSelectedHousingId(options[0]?.id ?? null);
  }

  function handleClear() {
    setLocation("");
    setDestinationId("");
    setBudget("");
    setMaximumUtilities("");
    setMinimumBedrooms("");
    setHousingType("");

    setAppliedFilters({
      location: "",
      destinationId: "",
      budget: "",
      housingType: "",
      maximumUtilities: "",
      minimumBedrooms: "",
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
              <p>See rent, utilities and internet together. Choose homes to compare costs side by side.</p>
            </div>
            <ExploreBudget signedIn={Boolean(session)} state={budgetState} />
          </div>

          <HousingSearchBar
            location={location}
            destinationId={destinationId}
            budget={budget}
            maximumUtilities={maximumUtilities}
            minimumBedrooms={minimumBedrooms}
            housingType={housingType}
            destinations={destinations}
            placeSuggestions={TAMPERE_PLACES}
            showBudget
            showBedrooms
            showUtilities
            showHousingType
            showClear
            submitLabel="Search"
            onLocationChange={setLocation}
            onDestinationChange={setDestinationId}
            onBudgetChange={setBudget}
            onMaximumUtilitiesChange={setMaximumUtilities}
            onMinimumBedroomsChange={setMinimumBedrooms}
            onHousingTypeChange={setHousingType}
            onClear={handleClear}
            onSubmit={handleSearch}
          />

          <HousingPreferences
            selected={preferredCategories}
            radius={nearbyRadius}
            submitting={recommendations.status === "loading"}
            errorMessage={
              recommendations.status === "error" ? recommendations.error : ""
            }
            onToggle={togglePreference}
            onRadiusChange={setNearbyRadius}
            onClear={clearPreferences}
            onSubmit={handlePreferences}
          />
          <p className="explore-filter-note">Search filters only change these results. Your saved housing budget stays the same.</p>
        </header>

        {recommendations.status !== "idle" && (
          <RecommendedHomes
            items={recommendations.items}
            total={recommendations.total}
            loading={recommendations.status === "loading"}
            errorMessage={
              recommendations.status === "error" ? recommendations.error : ""
            }
            onSelect={setSelectedHousingId}
            selectedDestinationId={appliedFilters.destinationId}
          />
        )}

        <p className="comparison-hint">Select 2–3 homes to compare monthly costs side by side.</p>
        <HousingComparison
          options={comparisonOptions}
          budgetAmount={savedBudget?.amount ?? null}
          onRemove={(id) => setComparedIds((current) => current.filter((item) => item !== id))}
          onClear={() => setComparedIds([])}
        />

        <div className="explore-workspace">
          <section className="explore-map" aria-label="Housing map">
            <TampereMap
              options={filteredOptions}
              selectedHousingId={visibleSelectedHousingId}
              selectedDestinationId={appliedFilters.destinationId}
              onSelectHousing={setSelectedHousingId}
            />
          </section>

          <HousingList
            options={filteredOptions}
            selectedHousingId={visibleSelectedHousingId}
            status={status}
            errorMessage={errorMessage}
            onSelect={setSelectedHousingId}
            showAffordability={savedBudget !== null}
            comparedIds={comparisonOptions.map((option) => option.id)}
            onToggleComparison={toggleComparison}
            selectedDestinationId={appliedFilters.destinationId}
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
