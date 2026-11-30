import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { hasUsableBudget, type Budget } from "../lib/budget";
import { money } from "../lib/housing";
import {
  fetchBudget,
  removeBudget,
  saveBudget,
} from "../services/budgetService";
import "../pages/BudgetPage.css";
import { listHousingOptions } from "../services/housingService";

export default function BudgetSettings() {
  const { session } = useAuth();
  const [budget, setBudget] = useState<Budget | null>(null);
  const [amount, setAmount] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [retry, setRetry] = useState(0);
  const usable = hasUsableBudget(budget);
  const activeAmount = usable ? budget.amount : null;
  const [homesRetry, setHomesRetry] = useState(0);
  const [homes, setHomes] = useState<{ amount: number; fits?: number; total?: number; error?: string } | null>(null);
  useEffect(() => {
    if (!session || activeAmount === null) return;
    let cancelled = false;
    listHousingOptions(session).then(items => {
      if (!cancelled) setHomes({ amount: activeAmount, total: items.length, fits: items.filter(item => Math.round(item.total * 100) <= Math.round(activeAmount * 100)).length });
    }).catch(() => {
      if (!cancelled) setHomes({ amount: activeAmount, error: "Could not check current homes. Your saved budget is unchanged." });
    });
    return () => { cancelled = true; };
  }, [session, activeAmount, homesRetry]);

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    fetchBudget(session)
      .then((saved) => {
        if (cancelled) return;
        setLoadFailed(false);
        setBudget(saved);
        setAmount(hasUsableBudget(saved) ? String(saved.amount) : "");
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadFailed(true);
        setError(
          err instanceof Error ? err.message : "Unable to load your budget.",
        );
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [session, retry]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || busy) return;
    setMessage("");
    const value = Number(amount);
    if (
      !Number.isFinite(value) ||
      Math.round(value * 100) <= 0 ||
      value > 1000000
    ) {
      setError(
        `Enter a monthly amount from €0.01 to €1,000,000. ${usable ? `Your saved budget of ${money(budget.amount)} has not changed.` : "No budget comparisons are active."}`,
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      const saved = await saveBudget(session, value);
      setBudget(saved);
      setHomesRetry(value => value + 1);
      setAmount(String(saved.amount));
      setMessage(`Housing budget saved: ${money(saved.amount)} per month.`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to save your budget. Your saved amount has not changed.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!session || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await removeBudget(session);
      setBudget(null);
      setAmount("");
      setMessage(
        "Budget removed. You can still browse and compare home costs without budget labels.",
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to remove your budget.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (!session) return <p>Sign in to manage your housing budget.</p>;

  return (
    <section
      className="budget-settings"
      id="housing-budget"
      aria-labelledby="housing-budget-title"
      tabIndex={-1}
    >
      <h2 id="housing-budget-title">Monthly housing budget</h2>
      <p className="budget-card__description">
        How much can you spend on housing each month? Save an amount to see
        which homes fit and how much you would have left.
      </p>
      <p className="budget-settings__scope">
        Covers rent, utilities and internet.
      </p>
      {loading ? (
        <p role="status">Loading your budget…</p>
      ) : (
        <>
          <p className="budget-card__current">
            {usable
              ? `Saved budget: ${money(budget.amount)} / month`
              : "No active housing budget."}
          </p>
          {usable && <div className="budget-fit-summary" aria-live="polite">
            {homes?.amount !== activeAmount ? <p>Checking current homes…</p> : homes.error ? <><p>{homes.error}</p><button type="button" className="budget-settings__retry" onClick={() => setHomesRetry(value => value + 1)}>Check homes again</button></> : <>
              <p><strong>{homes.fits} of {homes.total} homes fit your budget.</strong></p>
              <p className="budget-settings__scope">{homes.total === 0 ? "No published homes are listed yet." : "Based on current published homes. Monthly total includes rent, utilities and internet."}</p>
            </>}
          </div>}
          {budget && !usable && (
            <p className="budget-settings__notice">
              Your previous €0 budget is inactive. Save a positive amount or
              remove it. You can keep browsing without budget comparisons.
            </p>
          )}
          <form
            className="budget-form"
            aria-label="Monthly budget"
            onSubmit={submit}
            noValidate
          >
            <div className="budget-form__field">
              <label htmlFor="budget-amount">Monthly amount (€)</label>
              <input
                id="budget-amount"
                name="amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                max="1000000"
                required
                aria-describedby="budget-help"
                aria-invalid={Boolean(error)}
                value={amount}
                disabled={busy}
                onChange={(event) => {
                  setAmount(event.target.value);
                  setMessage("");
                  setError("");
                }}
              />
              <p id="budget-help" className="budget-settings__scope">
                Changes apply when you save. To browse without a budget, choose
                Remove budget instead of entering €0.
              </p>
            </div>
            {error && (
              <p className="budget-form__error" role="alert">
                {error}
              </p>
            )}
            {message && (
              <p className="budget-form__success" role="status">
                {message}
              </p>
            )}
            <div className="budget-form__actions">
              {budget && (
                <button
                  className="budget-form__delete"
                  type="button"
                  disabled={busy}
                  onClick={() => void remove()}
                >
                  Remove budget
                </button>
              )}
              <button
                className="budget-form__submit"
                type="submit"
                disabled={busy}
              >
                {busy ? "Saving…" : "Save housing budget"}
              </button>
            </div>
          </form>
          <Link className="budget-card__link" to="/explore">
            Explore homes
          </Link>
          {loadFailed && (
            <button
              className="budget-settings__retry"
              type="button"
              disabled={busy}
              onClick={() => {
                setLoading(true);
                setError("");
                setRetry((value) => value + 1);
              }}
            >
              Reload saved budget
            </button>
          )}
        </>
      )}
    </section>
  );
}
