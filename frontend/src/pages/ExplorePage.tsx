import { useEffect, useMemo, useState, type FormEvent } from "react";
import Navigation from "../components/Navigation";
import MapPanel from "../components/MapPanel";
import BudgetForm from "../components/BudgetForm";
import HousingForm from "../components/HousingForm";
import HousingSummary from "../components/HousingSummary";
import CommutePanel from "../components/CommutePanel";
import { destinations } from "../data/destinations";
import {
  ApiError,
  createHousingOption,
  deleteHousingOption,
  errorMessage,
  fetchBudget,
  fetchHousingOptions,
  getSessionUserId,
  removeBudget,
  saveBudget,
  updateHousingOption,
} from "../lib/api";
import {
  emptyHousingForm,
  formFromOption,
  money,
  toHousingPayload,
  type Budget,
  type FormStatus,
  type HousingField,
  type HousingFormValues,
  type HousingOption,
} from "../lib/housing";
import type { GeoPoint } from "../types/transport";
import "../App.css";

function ExplorePage() {
  const [amount, setAmount] = useState("");
  const [budget, setBudget] = useState<Budget | null>(null);
  const [budgetStatus, setBudgetStatus] = useState<FormStatus>("idle");
  const [budgetFeedback, setBudgetFeedback] = useState("");
  const [removingBudget, setRemovingBudget] = useState(false);

  const [values, setValues] = useState<HousingFormValues>(emptyHousingForm);
  const [optionStatus, setOptionStatus] = useState<FormStatus>("idle");
  const [optionFeedback, setOptionFeedback] = useState("");
  const [option, setOption] = useState<HousingOption | null>(null);
  const [removingOption, setRemovingOption] = useState(false);

  const [selectedDestinationId, setSelectedDestinationId] = useState<
    string | null
  >(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // The backend is the source of truth, so read the stored budget and option
  // on load instead of assuming the page starts empty.
  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setLoadError(null);

      try {
        const userId = await getSessionUserId();
        const [storedBudget, options] = await Promise.all([
          fetchBudget(userId),
          fetchHousingOptions(userId),
        ]);
        if (cancelled) {
          return;
        }

        setBudget(storedBudget);
        setAmount(storedBudget ? String(storedBudget.amount) : "");

        const storedOption = options[0] ?? null;
        setOption(storedOption);
        setValues(storedOption ? formFromOption(storedOption) : emptyHousingForm());
      } catch (error) {
        if (!cancelled) {
          setLoadError(errorMessage(error));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  /** Status depends on the budget, so read the option back after changing it. */
  async function refreshOption(userId: string) {
    const options = await fetchHousingOptions(userId);
    setOption(options[0] ?? null);
  }

  async function handleBudgetSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBudgetStatus("submitting");
    setBudgetFeedback("");

    try {
      const userId = await getSessionUserId();
      const saved = await saveBudget(userId, amount);
      setBudget(saved);
      setBudgetStatus("success");
      setBudgetFeedback(`Budget set to ${money(saved.amount)}.`);
      await refreshOption(userId);
    } catch (error) {
      setBudgetStatus("error");
      setBudgetFeedback(errorMessage(error));
    }
  }

  async function handleBudgetRemove() {
    setRemovingBudget(true);
    setBudgetFeedback("");

    try {
      const userId = await getSessionUserId();
      await removeBudget(userId);
      setBudget(null);
      setAmount("");
      setBudgetStatus("success");
      setBudgetFeedback("Monthly budget removed.");
      await refreshOption(userId);
    } catch (error) {
      setBudgetStatus("error");
      setBudgetFeedback(errorMessage(error));
    } finally {
      setRemovingBudget(false);
    }
  }

  async function handleOptionSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOptionStatus("submitting");
    setOptionFeedback("");

    try {
      const userId = await getSessionUserId();
      const payload = toHousingPayload(values);

      let saved: HousingOption;
      if (option) {
        try {
          saved = await updateHousingOption(userId, option.id, payload);
        } catch (error) {
          // The stored option may have been removed elsewhere; start a new one
          // rather than leaving the form permanently unable to save.
          if (error instanceof ApiError && error.status === 404) {
            saved = await createHousingOption(userId, payload);
          } else {
            throw error;
          }
        }
      } else {
        saved = await createHousingOption(userId, payload);
      }

      setOption(saved);
      setValues(formFromOption(saved));
      setOptionStatus("success");
      setOptionFeedback("Housing option saved.");
    } catch (error) {
      setOptionStatus("error");
      setOptionFeedback(errorMessage(error));
    }
  }

  async function handleOptionRemove() {
    if (!option) {
      return;
    }
    setRemovingOption(true);
    setOptionFeedback("");

    try {
      await deleteHousingOption(option.id);
      setOption(null);
      setValues(emptyHousingForm());
      setOptionStatus("success");
      setOptionFeedback("Housing option removed.");
    } catch (error) {
      setOptionStatus("error");
      setOptionFeedback(errorMessage(error));
    } finally {
      setRemovingOption(false);
    }
  }

  function handleFieldChange(field: HousingField, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  // Stable identity keeps the commute request from firing on every render.
  const housingLocation = useMemo<GeoPoint | null>(
    () =>
      option
        ? {
            lat: option.location.latitude,
            lng: option.location.longitude,
          }
        : null,
    [option],
  );

  return (
    <div className="explore-page">
      <Navigation />
      <main className="explore-layout">
        <section className="map-panel" aria-labelledby="map-title">
          <div className="map-heading">
            <p className="eyebrow">Housing explorer</p>
            <h1 id="map-title">Explore your options</h1>
          </div>
          <MapPanel
            housingLocation={housingLocation}
            housingName={option?.name}
            destinations={destinations}
            selectedDestinationId={selectedDestinationId}
          />
        </section>
        <aside className="planner-panel">
          <h2 className="app-title">What does it actually cost?</h2>
          <p className="hint">
            Set your monthly budget, add a housing option, and check whether it
            fits.
          </p>

          {loading ? (
            <p className="loading-note" role="status">
              Loading your plan…
            </p>
          ) : loadError ? (
            <div className="load-error" role="alert">
              <p>{loadError}</p>
              <button
                type="button"
                className="secondary"
                onClick={() => setReloadKey((key) => key + 1)}
              >
                Try again
              </button>
            </div>
          ) : (
            <>
              <BudgetForm
                amount={amount}
                status={budgetStatus}
                feedback={budgetFeedback}
                hasBudget={budget !== null}
                removing={removingBudget}
                onAmountChange={setAmount}
                onSubmit={handleBudgetSubmit}
                onRemove={handleBudgetRemove}
              />

              <HousingForm
                values={values}
                status={optionStatus}
                feedback={optionFeedback}
                hasOption={option !== null}
                onFieldChange={handleFieldChange}
                onSubmit={handleOptionSubmit}
              />

              {option && (
                <HousingSummary
                  option={option}
                  budget={budget?.amount ?? null}
                  removing={removingOption}
                  onRemove={handleOptionRemove}
                />
              )}

              <CommutePanel
                destinations={destinations}
                housingLocation={housingLocation}
                selectedDestinationId={selectedDestinationId}
                onSelectDestination={setSelectedDestinationId}
              />
            </>
          )}
        </aside>
      </main>
    </div>
  );
}

export default ExplorePage;
