import { useEffect, useMemo, useState, type SubmitEventHandler } from "react";
import { useSearchParams } from "react-router-dom";
import HousingList, { type HousingListStatus } from "../components/HousingList";
import HousingSearchBar from "../components/HousingSearchBar";
import MapPanel from "../components/MapPanel";
import Navigation from "../components/Navigation";
import { destinations } from "../data/destinations";
import { TAMPERE_PLACES } from "../data/tamperePlaces";
import type { HousingOption } from "../lib/housing";
import { listHousingOptions } from "../services/housingService";
import "../App.css";

type AppliedFilters = {
  location: string;
  destinationId: string;
  budget: string;
  housingType: string;
  maximumUtilities: string;
  minimumBedrooms: string;
};

function ExplorePage() {
  const [searchParams] = useSearchParams();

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

    listHousingOptions()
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
  }, []);

  async function retryHousingLoad() {
    setStatus("loading");
    setErrorMessage("");

    try {
      const loadedOptions = await listHousingOptions();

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

  const filteredOptions = useMemo(() => {
    const query = appliedFilters.location.trim().toLowerCase();
    const budgetLimit = Number(appliedFilters.budget);
    const utilitiesLimit = Number(appliedFilters.maximumUtilities);
    const bedroomMinimum = Number(appliedFilters.minimumBedrooms);

    return options.filter((option) => {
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
  }, [options, appliedFilters]);

  const visibleSelectedHousingId = filteredOptions.some(
    (option) => option.id === selectedHousingId,
  )
    ? selectedHousingId
    : (filteredOptions[0]?.id ?? null);

  const selectedDestinationId = appliedFilters.destinationId || null;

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
            <p className="eyebrow">Housing explorer</p>
            <h1>Compare monthly housing costs</h1>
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
        </header>

        <div className="explore-workspace">
          <section className="explore-map" aria-label="Housing map">
            <MapPanel
              options={filteredOptions}
              destinations={destinations}
              selectedHousingId={visibleSelectedHousingId}
              selectedDestinationId={selectedDestinationId}
              onSelectHousing={setSelectedHousingId}
            />
          </section>

          <HousingList
            options={filteredOptions}
            selectedHousingId={visibleSelectedHousingId}
            status={status}
            errorMessage={errorMessage}
            onSelect={setSelectedHousingId}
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
