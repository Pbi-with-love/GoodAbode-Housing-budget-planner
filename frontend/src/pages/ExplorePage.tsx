import { useEffect, useState, type FormEvent } from "react";
import Navigation from "../components/Navigation";
import "../App.css";

type BudgetSuccess = { amount: number; message: string };

type BudgetStatus = "no_budget" | "within" | "over";

type HousingOption = {
  name: string;
  rent: number;
  utilities: number;
  internet: number;
  total: number;
  status: BudgetStatus;
  remaining?: number;
  over_by?: number;
};

type Status = "idle" | "submitting" | "error" | "success";

function isBudgetSuccess(value: unknown): value is BudgetSuccess {
  return (
    typeof value === "object" &&
    value !== null &&
    "amount" in value &&
    typeof value.amount === "number" &&
    "message" in value &&
    typeof value.message === "string"
  );
}

function isHousingOption(value: unknown): value is HousingOption {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const option = value as Record<string, unknown>;
  return (
    typeof option.name === "string" &&
    typeof option.rent === "number" &&
    typeof option.utilities === "number" &&
    typeof option.internet === "number" &&
    typeof option.total === "number" &&
    (option.status === "no_budget" ||
      option.status === "within" ||
      option.status === "over")
  );
}

/** Reads `{ option: ... }`, treating a missing or malformed option as "none". */
function readOption(value: unknown): HousingOption | null {
  if (typeof value !== "object" || value === null || !("option" in value)) {
    return null;
  }
  const option = (value as { option: unknown }).option;
  return isHousingOption(option) ? option : null;
}

function readBudget(value: unknown): number | null {
  if (typeof value !== "object" || value === null || !("amount" in value)) {
    return null;
  }
  const amount = (value as { amount: unknown }).amount;
  return typeof amount === "number" ? amount : null;
}

function readErrorMessage(value: unknown): string {
  if (
    typeof value === "object" &&
    value !== null &&
    "error" in value &&
    typeof value.error === "string"
  ) {
    return value.error;
  }
  return "That did not work. Please try again.";
}

function money(value: number): string {
  return `${value.toFixed(2)} €`;
}

/**
 * The backend prefixes every validation error with the field it refers to
 * (for example "Rent is required."), so only the offending input is marked
 * invalid instead of all of them.
 */
function invalidOptionField(message: string): string | null {
  for (const label of ["Name", "Rent", "Utilities", "Internet"]) {
    if (message.startsWith(label)) {
      return label.toLowerCase();
    }
  }
  return null;
}

function statusMessage(option: HousingOption): string {
  switch (option.status) {
    case "no_budget":
      return "Set your monthly budget to see whether this option fits.";
    case "within":
      return `Within budget — ${money(option.remaining ?? 0)} left each month.`;
    case "over":
      return option.over_by !== undefined && option.over_by > 0
        ? `Over budget by ${money(option.over_by)} each month.`
        : "At your limit — this option uses the whole budget.";
  }
}

function ExplorePage() {
  const [amount, setAmount] = useState("");
  const [budgetStatus, setBudgetStatus] = useState<Status>("idle");
  const [budgetFeedback, setBudgetFeedback] = useState("");

  const [name, setName] = useState("");
  const [rent, setRent] = useState("");
  const [utilities, setUtilities] = useState("");
  const [internet, setInternet] = useState("");
  const [optionStatus, setOptionStatus] = useState<Status>("idle");
  const [optionFeedback, setOptionFeedback] = useState("");
  const [option, setOption] = useState<HousingOption | null>(null);

  const invalidField =
    optionStatus === "error" ? invalidOptionField(optionFeedback) : null;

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

  return (
    <div className="explore-page">
      <Navigation />
      <main className="explore-layout">
        <section className="map-panel" aria-labelledby="map-title">
          <div className="map-heading">
            <p className="eyebrow">Housing explorer</p>
            <h1 id="map-title">Explore your options</h1>
          </div>
          <div
            className="map-placeholder"
            role="img"
            aria-label="Map placeholder"
          >
            <span>Map</span>
          </div>
        </section>
        <aside className="planner-panel">
          <h2 className="app-title">What does it actually cost?</h2>
          <p className="hint">
            Set your monthly budget, add a housing option, and check whether it
            fits.
          </p>

          <section className="section">
            <h3>Monthly budget</h3>
            <form onSubmit={handleBudgetSubmit}>
              <label htmlFor="amount">Monthly budget (€)</label>
              <input
                id="amount"
                name="amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                placeholder="e.g. 1500.00"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                aria-invalid={budgetStatus === "error"}
              />
              <button type="submit" disabled={budgetStatus === "submitting"}>
                {budgetStatus === "submitting" ? "Setting…" : "Set budget"}
              </button>
            </form>

            <p
              className={`feedback ${budgetStatus}`}
              role="status"
              aria-live="polite"
            >
              {budgetFeedback}
            </p>
          </section>

          <section className="section">
            <h3>Housing option</h3>
            <form onSubmit={handleOptionSubmit}>
              <label htmlFor="name">Name</label>
              <input
                id="name"
                name="name"
                type="text"
                placeholder="e.g. Kaleva studio"
                value={name}
                onChange={(event) => setName(event.target.value)}
                aria-invalid={invalidField === "name"}
              />

              <label htmlFor="rent">Rent (€ / month)</label>
              <input
                id="rent"
                name="rent"
                type="number"
                inputMode="decimal"
                step="0.01"
                placeholder="e.g. 650.00"
                value={rent}
                onChange={(event) => setRent(event.target.value)}
                aria-invalid={invalidField === "rent"}
              />

              <label htmlFor="utilities">Utilities (€ / month, optional)</label>
              <input
                id="utilities"
                name="utilities"
                type="number"
                inputMode="decimal"
                step="0.01"
                placeholder="e.g. 60.00"
                value={utilities}
                onChange={(event) => setUtilities(event.target.value)}
                aria-invalid={invalidField === "utilities"}
              />

              <label htmlFor="internet">Internet (€ / month, optional)</label>
              <input
                id="internet"
                name="internet"
                type="number"
                inputMode="decimal"
                step="0.01"
                placeholder="e.g. 20.00"
                value={internet}
                onChange={(event) => setInternet(event.target.value)}
                aria-invalid={invalidField === "internet"}
              />

              <button type="submit" disabled={optionStatus === "submitting"}>
                {optionStatus === "submitting"
                  ? "Saving…"
                  : option
                    ? "Replace option"
                    : "Add option"}
              </button>
            </form>

            <p
              className={`feedback ${optionStatus}`}
              role="status"
              aria-live="polite"
            >
              {optionFeedback}
            </p>

            {option && (
              <div className={`summary ${option.status}`}>
                <h4>{option.name}</h4>
                <dl>
                  <dt>Rent</dt>
                  <dd>{money(option.rent)}</dd>
                  <dt>Utilities</dt>
                  <dd>{money(option.utilities)}</dd>
                  <dt>Internet</dt>
                  <dd>{money(option.internet)}</dd>
                </dl>
                <p className="total">
                  Total monthly cost: {money(option.total)}
                </p>
                <p className={`status ${option.status}`}>
                  {statusMessage(option)}
                </p>
                <button
                  type="button"
                  className="secondary"
                  onClick={handleOptionRemove}
                  disabled={optionStatus === "submitting"}
                >
                  Remove option
                </button>
              </div>
            )}
          </section>
        </aside>
      </main>
    </div>
  );
}

export default ExplorePage;
