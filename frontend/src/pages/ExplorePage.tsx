import { useEffect, useState, type FormEvent } from "react";
import Navigation from "../components/Navigation";
import MapPanel from "../components/MapPanel";
import BudgetForm from "../components/BudgetForm";
import HousingForm, { type HousingField } from "../components/HousingForm";
import HousingSummary from "../components/HousingSummary";
import CommutePanel from "../components/CommutePanel";
import { destinations } from "../data/destinations";
import { mockHousingLocation } from "../mocks/mockHousingLocation";
import {
  isBudgetSuccess,
  readBudget,
  readErrorMessage,
  readOption,
  type FormStatus,
  type HousingOption,
} from "../lib/housing";
import "../App.css";

function ExplorePage() {
  const [amount, setAmount] = useState("");
  const [budget, setBudget] = useState<number | null>(null);
  const [budgetStatus, setBudgetStatus] = useState<FormStatus>("idle");
  const [budgetFeedback, setBudgetFeedback] = useState("");

  const [name, setName] = useState("");
  const [rent, setRent] = useState("");
  const [utilities, setUtilities] = useState("");
  const [internet, setInternet] = useState("");
  const [optionStatus, setOptionStatus] = useState<FormStatus>("idle");
  const [optionFeedback, setOptionFeedback] = useState("");
  const [option, setOption] = useState<HousingOption | null>(null);

  const [selectedDestinationId, setSelectedDestinationId] = useState<
    string | null
  >(null);

  // The budget and the option live in the backend for this session, so read them
  // back on load instead of assuming the page starts empty.
  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const [budgetResponse, optionResponse] = await Promise.all([
          fetch("/api/budget"),
          fetch("/api/housing-option"),
        ]);
        const [budgetPayload, optionPayload] = await Promise.all([
          budgetResponse.json().catch(() => null),
          optionResponse.json().catch(() => null),
        ]);
        if (cancelled) {
          return;
        }
        const stored = readBudget(budgetPayload);
        if (stored !== null) {
          setAmount(String(stored));
          setBudget(stored);
        }
        setOption(readOption(optionPayload));
      } catch {
        // Nothing is set yet; the forms below still work.
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  /** The status depends on the budget, so read the option back after changing it. */
  async function refreshOption() {
    try {
      const response = await fetch("/api/housing-option");
      const payload: unknown = await response.json().catch(() => null);
      setOption(readOption(payload));
    } catch {
      // Keep the option already on screen.
    }
  }

  async function handleBudgetSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBudgetStatus("submitting");
    setBudgetFeedback("");

    try {
      const response = await fetch("/api/budget", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount }),
      });
      const payload: unknown = await response.json().catch(() => null);

      if (response.ok && isBudgetSuccess(payload)) {
        setBudgetStatus("success");
        setBudget(payload.amount);
        setBudgetFeedback(payload.message);
        await refreshOption();
      } else {
        setBudgetStatus("error");
        setBudgetFeedback(readErrorMessage(payload));
      }
    } catch {
      setBudgetStatus("error");
      setBudgetFeedback("Could not reach the backend. Is it running?");
    }
  }

  async function handleOptionSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOptionStatus("submitting");
    setOptionFeedback("");

    try {
      const response = await fetch("/api/housing-option", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, rent, utilities, internet }),
      });
      const payload: unknown = await response.json().catch(() => null);
      const saved = readOption(payload);

      if (response.ok && saved) {
        setOptionStatus("idle");
        setOption(saved);
        setName("");
        setRent("");
        setUtilities("");
        setInternet("");
      } else {
        setOptionStatus("error");
        setOptionFeedback(readErrorMessage(payload));
      }
    } catch {
      setOptionStatus("error");
      setOptionFeedback("Could not reach the backend. Is it running?");
    }
  }

  async function handleOptionRemove() {
    setOptionStatus("submitting");
    setOptionFeedback("");

    try {
      const response = await fetch("/api/housing-option", { method: "DELETE" });

      if (response.ok) {
        setOptionStatus("idle");
        setOption(null);
      } else {
        const payload: unknown = await response.json().catch(() => null);
        setOptionStatus("error");
        setOptionFeedback(readErrorMessage(payload));
      }
    } catch {
      setOptionStatus("error");
      setOptionFeedback("Could not reach the backend. Is it running?");
    }
  }

  function handleFieldChange(field: HousingField, value: string) {
    if (field === "name") {
      setName(value);
    } else if (field === "rent") {
      setRent(value);
    } else if (field === "utilities") {
      setUtilities(value);
    } else {
      setInternet(value);
    }
  }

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
            housingLocation={mockHousingLocation}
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

          <BudgetForm
            amount={amount}
            status={budgetStatus}
            feedback={budgetFeedback}
            onAmountChange={setAmount}
            onSubmit={handleBudgetSubmit}
          />

          <HousingForm
            name={name}
            rent={rent}
            utilities={utilities}
            internet={internet}
            status={optionStatus}
            feedback={optionFeedback}
            hasOption={option !== null}
            onFieldChange={handleFieldChange}
            onSubmit={handleOptionSubmit}
          />

          {option && (
            <HousingSummary
              option={option}
              budget={budget}
              removing={optionStatus === "submitting"}
              onRemove={handleOptionRemove}
            />
          )}

          <CommutePanel
            destinations={destinations}
            housingLocation={mockHousingLocation}
            selectedDestinationId={selectedDestinationId}
            onSelectDestination={setSelectedDestinationId}
          />
        </aside>
      </main>
    </div>
  );
}

export default ExplorePage;
