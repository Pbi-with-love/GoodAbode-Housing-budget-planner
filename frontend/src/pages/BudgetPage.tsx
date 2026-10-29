import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import Navigation from "../components/Navigation";
import type { Budget } from "../lib/budget";
import { money } from "../lib/housing";
import {
  fetchBudget,
  removeBudget,
  saveBudget,
} from "../services/budgetService";
import "./BudgetPage.css";

type FormStatus = "idle" | "submitting" | "error";
type LoadStatus = "loading" | "success" | "error";

function BudgetPage() {
  const { session, user } = useAuth();

  const [budget, setBudget] = useState<Budget | null>(null);
  const [loadStatus, setLoadStatus] = useState<LoadStatus>("loading");
  const [loadError, setLoadError] = useState("");

  const [amount, setAmount] = useState("");
  const [formStatus, setFormStatus] = useState<FormStatus>("idle");
  const [formError, setFormError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    if (!session) {
      return;
    }

    let cancelled = false;

    fetchBudget(session)
      .then((loaded) => {
        if (cancelled) {
          return;
        }

        setBudget(loaded);
        setAmount(loaded ? String(loaded.amount) : "");
        setLoadStatus("success");
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }

        setLoadError(
          error instanceof Error
            ? error.message
            : "Unable to load your budget.",
        );
        setLoadStatus("error");
      });

    return () => {
      cancelled = true;
    };
  }, [session]);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!session) {
      return;
    }

    setFormStatus("submitting");
    setFormError("");
    setSuccessMessage("");

    try {
      const saved = await saveBudget(session, Number(amount));
      setBudget(saved);
      setAmount(String(saved.amount));
      setFormStatus("idle");
      setSuccessMessage("Monthly budget saved.");
    } catch (error) {
      setFormStatus("error");
      setFormError(
        error instanceof Error ? error.message : "Unable to save budget.",
      );
    }
  }

  async function handleDelete() {
    if (!session) {
      return;
    }

    setFormStatus("submitting");
    setFormError("");
    setSuccessMessage("");

    try {
      await removeBudget(session);
      setBudget(null);
      setAmount("");
      setFormStatus("idle");
      setSuccessMessage("Monthly budget removed.");
    } catch (error) {
      setFormStatus("error");
      setFormError(
        error instanceof Error ? error.message : "Unable to remove budget.",
      );
    }
  }

  if (!user) {
    return (
      <div className="budget-page">
        <Navigation />

        <main className="budget-page__main">
          <div className="budget-card">
            <p className="eyebrow">Housing budget</p>
            <h1>Set your monthly housing budget</h1>
            <p className="budget-card__description">
              Log in to set a housing budget and see which housing options fit within
              it.
            </p>
            <Link className="budget-card__link" to="/login" state={{ from: "/budget" }}>
              Log in
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="budget-page">
      <Navigation />

      <main className="budget-page__main">
        <div className="budget-card">
          <p className="eyebrow">Housing budget</p>
          <h1>Your monthly housing budget</h1>
          <p className="budget-card__description">
            Set the amount available for rent, utilities and internet each month.
            Food, transport, deposits and furniture are excluded. Homes that use
            the entire budget have no buffer remaining.
          </p>

          {loadStatus === "loading" && (
            <p className="budget-card__message" role="status">
              Loading your budget…
            </p>
          )}

          {loadStatus === "error" && (
            <p className="budget-card__message" role="alert">
              {loadError || "Unable to load your budget."}
            </p>
          )}

          {loadStatus === "success" && (
            <>
              <p className="budget-card__current">
                {budget
                  ? `Current budget: ${money(budget.amount)} / month`
                  : "No budget set."}
              </p>

              <form
                className="budget-form"
                aria-label="Monthly budget"
                onSubmit={handleSave}
              >
                <div className="budget-form__field">
                  <label htmlFor="budget-amount">Monthly housing budget (€)</label>
                  <input
                    id="budget-amount"
                    name="amount"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    required
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                  />
                </div>

                {formError && (
                  <p className="budget-form__error" role="alert">
                    {formError}
                  </p>
                )}

                {successMessage && (
                  <p className="budget-form__success" role="status">
                    {successMessage}
                  </p>
                )}

                <div className="budget-form__actions">
                  {budget && (
                    <button
                      type="button"
                      className="budget-form__delete"
                      disabled={formStatus === "submitting"}
                      onClick={() => {
                        void handleDelete();
                      }}
                    >
                      Remove budget
                    </button>
                  )}

                  <button
                    type="submit"
                    className="budget-form__submit"
                    disabled={formStatus === "submitting"}
                  >
                    {formStatus === "submitting" ? "Saving…" : "Save budget"}
                  </button>
                </div>
              </form>
              <Link className="budget-card__link" to="/explore">Compare homes with this budget</Link>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

export default BudgetPage;
