import { Link } from "react-router-dom";
import type { Budget } from "../lib/budget";
import { money } from "../lib/housing";

export type BudgetState =
  | { status: "loading" }
  | { status: "success"; budget: Budget | null }
  | { status: "error"; message: string };

function ExploreBudget({ signedIn, state }: { signedIn: boolean; state: BudgetState }) {
  return (
    <aside className="explore-budget" aria-label="Your housing budget">
      <div>
        {!signedIn ? <p>Log in to compare homes against your saved housing budget.</p>
          : state.status === "loading" ? <p role="status">Loading your housing budget…</p>
          : state.status === "error" ? <p role="alert">Your housing budget could not be loaded. Housing results are still available. {state.message}</p>
          : <p>{state.budget ? <>Monthly housing budget: <strong>{money(state.budget.amount)}</strong></> : "No housing budget set yet."}</p>}
        <p className="explore-budget__scope">Housing total includes rent, utilities and internet. Food, transport, deposits and furniture are excluded. Maximum housing cost only filters results; it does not change your saved budget.</p>
      </div>
      <Link to={signedIn ? "/budget" : "/login"} state={signedIn ? undefined : { from: "/explore" }}>
        {!signedIn ? "Log in to set budget" : state.status === "success" && state.budget ? "Edit housing budget" : "Set housing budget"}
      </Link>
    </aside>
  );
}

export default ExploreBudget;
