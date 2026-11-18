import { Link } from "react-router-dom";
import { BUDGET_SETTINGS_PATH, hasUsableBudget, type Budget } from "../lib/budget";
import { money } from "../lib/housing";

export type BudgetState =
  | { status: "loading" }
  | { status: "success"; budget: Budget | null }
  | { status: "error"; message: string };

function ExploreBudget({ signedIn, state }: { signedIn: boolean; state: BudgetState }) {
  const budget = state.status === "success" ? state.budget : null;
  const usable = hasUsableBudget(budget);
  return (
    <aside className="explore-budget" aria-label="Your housing budget">
      <p className="explore-budget__label">Your housing budget</p>
      {!signedIn ? <p>Sign in to set a budget.</p>
        : state.status === "loading" ? <p role="status">Loading your housing budget…</p>
        : state.status === "error" ? <p role="alert">Your budget could not be loaded. Housing results are still available. {state.message}</p>
        : usable ? <p className="explore-budget__amount"><strong>{money(budget.amount)}</strong><span> / month</span></p>
        : budget ? <p>€0 budget is inactive.</p>
        : <p>No housing budget set yet.</p>}
      <Link to={signedIn ? BUDGET_SETTINGS_PATH : "/login"} state={signedIn ? undefined : { from: BUDGET_SETTINGS_PATH }}>
        {!signedIn ? "Sign in to set a budget" : usable ? "Edit budget" : "Set budget"}
      </Link>
    </aside>
  );
}

export default ExploreBudget;
