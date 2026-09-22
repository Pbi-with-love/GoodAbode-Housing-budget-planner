# Architecture Document

**Team:** GoodCode
**Last Updated:** 2026-09-22  

---

## System Overview

> A brief description of the system — what it does, who uses it, and how it is structured at a high level.

A small web app that helps a user plan a monthly budget: the user sets how much they want to spend in a month, adds a housing option with its recurring costs, and the app shows whether that option fits the budget. The React frontend collects the input; the Rust backend validates it, calculates the monthly cost and decides the budget status. The four Week 1 backlog items — *Set monthly budget*, *Add housing option*, *Calculate monthly cost* and *Show budget status* — are implemented. Both the budget and the option are held in memory because there is no database yet.

---

## Technology Stack

| Layer | Technology | Justification |
|-------|-----------|---------------|
| Frontend | React 19 + Vite + TypeScript | Fast to build a small SPA; the Vite skeleton was already in place |
| Backend | Rust + axum (on tokio) | Rust is the team's backend language; axum is a small, typed HTTP framework |
| Database | None yet (in-memory only) | None of issues #3–#6 requires persistence |
| Authentication | None yet | Not needed for the current feature |
| Deployment | Not deployed yet | Still in the Week 1 foundation stage |
| CI/CD | GitLab CI | The project is hosted on GitLab |

---

## Key Components

> Describe the main building blocks of the system and what each one is responsible for.

### Frontend
React 19 + Vite single-page app. The only page is (`src/App.tsx`) and it holds two forms: the *Set monthly budget* form (one controlled number input and a submit button) and the *Housing option* form (name, rent, utilities, internet). Form state — the entered values, the request status and the feedback message — is held with React `useState`; there is no routing, store or persistence. Submitting the budget calls `PUT /api/budget`; submitting the option calls `POST /api/housing-option`; the *Remove option* button calls `DELETE /api/housing-option`. On load the app reads `GET /api/budget` and `GET /api/housing-option` so a page reload shows the session's state. The app renders the calculated total and the budget status exactly as the backend returns them — the only arithmetic in the frontend is formatting.

### Backend
Rust binary using `axum` on top of `tokio`. It exposes five routes: `GET`/`PUT /api/budget` and `GET`/`POST`/`DELETE /api/housing-option`.

Validation and business rules live in two modules so they can be unit tested without a server: `src/budget.rs` (`parse_and_validate`, and the 1,000,000 cap shared by every money field) and `src/housing.rs` (`parse_option`, `HousingOption::total`, `status_for`, `summarize`). Accepted values are kept in memory for the lifetime of the process: `BudgetState` holds the budget and `HousingState` holds the single housing option, both owned by an `AppState` that is shared with the handlers.

Issue #5's calculation (`total = rent + utilities + internet`) and issue #6's comparison happen here, not in the frontend, and the calculated values are returned with the option. Validation failures return `400 { "error": "..." }` and, for a delete with nothing stored, `404 { "error": "..." }`; a rejected write never changes the stored option. No database or external service is used.

### Database
No database yet. The only state is the monthly budget and the single housing option held in memory by the backend, and both are lost when the process restarts.

### External Services
None.

---

## Data Flow

> Describe how data moves through the system for a typical user interaction.

A typical *Set monthly budget* interaction:

1. The user types an amount into the form on the frontend.
2. The frontend sends the raw value as JSON to `PUT /api/budget` (proxied by the Vite dev server).
3. The backend parses and validates the amount, then stores it in memory.
4. On success it returns `{ amount, message }`; on failure it returns `400 { error }`.
5. The frontend renders the confirmation or the error message in the feedback area.

A typical *Add housing option* → *Calculate monthly cost* → *Show budget status* interaction:

1. The user types the option's name and its recurring costs, then submits the form.
2. The frontend sends the raw input to `POST /api/housing-option` (proxied by the Vite dev server).
3. The backend parses and validates every field and replaces the stored option.
4. It calculates `total = rent + utilities + internet` and compares the total with the stored budget.
5. It returns `201 { option: { …, total, status, remaining | over_by } }`; on failure it returns `400 { error }` and the stored option is left untouched.
6. The frontend renders the total and the status, or the error message.

On load the frontend also calls `GET /api/budget` and `GET /api/housing-option`, so
a page reload shows whatever the backend is holding for the session.

---

## Security Considerations

- [ ] Authentication and authorisation implemented
- [x] Sensitive data (passwords, keys) not stored in the repository
- [ ] Environment variables used for configuration
- [x] Input validation in place
- [ ] [Any other security measures taken]

---

## Deployment

> Where is the system deployed and how?

- **Live URL:** Not deployed yet
- **Environment:** Local development only
- **Deployment process:** Not set up yet; the GitLab CI pipeline currently only verifies that the runner works

---

## Architecture Decision Records (ADRs)

> Document each significant technical decision made during the project. Add a new entry as decisions are made — do not leave this to the end.

---

### ADR-001 — Set monthly budget is validated in the Rust backend and held in memory

**Date:** 2026-09-22  
**Authors:** GoodCode team  
**Status:** Accepted

**Context**  
Issue #3 asks the user to set a monthly budget. The project is at the Week 1 foundation stage: the frontend is a React + Vite skeleton and the backend is a Rust binary with no dependencies. There is no database yet and issue #3 does not introduce one.

**Decision**  
- The React frontend renders a form for the monthly budget and sends the raw amount to `PUT /api/budget`.
- The Rust backend owns the validation rules: the amount is required, must be a finite number greater than 0, at most 1,000,000, and is rounded to cents.
- The accepted amount is held in an in-memory `BudgetState` for the lifetime of the process.
- The UI shows an explicit success or error state and states that the budget lasts for the current session only.

**Alternatives Considered**  
- Frontend-only validation with no backend call — rejected because it would spread business rules into the UI and leave the backend unused.
- Persisting the budget in a database — out of scope for issue #3 and explicitly excluded at this stage.
- Adding CORS middleware — not needed: the Vite dev server proxies `/api` to the backend, so the browser talks to a single origin.

**Consequences**  
- The feature is testable now, and adding persistence later only means replacing `BudgetState`.
- The budget is **not** persisted; it resets when the backend restarts. This is shown in the UI and documented rather than hidden.
- Backend dependencies grow to `axum`, `tokio`, `serde` and `serde_json`; the frontend needs none.
- Files changed: `backend/Cargo.toml`, `backend/src/main.rs`, `backend/src/budget.rs` (new), `frontend/src/App.tsx`, `frontend/src/App.css`, `frontend/vite.config.ts`, `.gitignore`, `README.md`, `docs/ARCHITECTURE.md`, `docs/TEST_PLAN.md`.

---

### ADR-002 — Housing costs are calculated and compared with the budget in the backend

**Date:** 2026-09-22  
**Authors:** GoodCode team  
**Status:** Accepted

**Context**  
Issues #4, #5 and #6 add a housing option, calculate its monthly cost and show whether it fits the budget set by issue #3. The issues were not readable from the development environment, so the team agreed an explicit minimal field set and calculation rule up front instead of inventing cost categories the issues do not mention. This ADR records those agreed rules; they are assumptions, not quoted requirements.

**Decision**  
- A housing option has `name` (required text), `rent` (required, greater than 0), `utilities` and `internet` (optional, defaulting to 0). Every money value is rounded to cents and capped at 1,000,000 — the limit already used for the budget.
- The monthly cost is the sum of recurring costs only: `total = rent + utilities + internet`. There are no deposits, one-off fees or other categories.
- The calculation and the comparison are business rules, so they live in the backend: `src/housing.rs` holds `parse_option`, `HousingOption::total`, `status_for` and `summarize` as pure functions that are unit tested without a server.
- An option is `over` as soon as its total reaches the budget; only a total strictly below the budget is `within`. A total equal to the budget is therefore `over` with `over_by: 0`.
- The app keeps one option at a time: `POST` replaces it, `DELETE` removes it, and every response carrying an option also carries `total` and `status`.
- `GET /api/budget` was added so the page can read back the budget of the session; without it a reload would hide the value that the status depends on.

**Alternatives Considered**  
- Calculating the total in the frontend — rejected: the rule from issue #5 would live in the UI and would have to be repeated everywhere a total appears.
- Persisting options in a database, or keeping several saved options — rejected: none of issues #3–#6 asks for persistence, and the agreed flow needs a single option.
- Returning only raw fields and letting the UI derive the status — rejected: the status is a business rule and belongs beside the calculation, where it can be tested.
- Treating a total equal to the budget as `within` — rejected by the team: spending the whole budget leaves nothing, so it counts as `over`.

**Consequences**  
- The cost rule and the status rule are covered by unit tests, and the UI cannot disagree with the API about a total.
- Because one option replaces the previous one, the app cannot compare options side by side; supporting that means storing a list.
- The budget and the option are **not** persisted and reset when the backend restarts. This is shown in the UI and documented rather than hidden.
- Files changed: `backend/src/main.rs`, `backend/src/housing.rs` (new), `backend/src/budget.rs` (added a read accessor for the stored budget), `frontend/src/App.tsx`, `frontend/src/App.css`, `README.md`, `docs/ARCHITECTURE.md`, `docs/TEST_PLAN.md`, `docs/CHARTER.md`, `docs/FINAL_REFLECTION.md`.

---

### ADR-003 — [Decision Title]

**Date:** [Date]  
**Authors:** [Names]  
**Status:** Accepted

**Context**  
[What was the situation or problem that required a decision?]

**Decision**  
[What did the team decide to do?]

**Alternatives Considered**  
- [Option A]
- [Option B]

**Consequences**  
[What are the trade-offs or implications of this decision?]

---

*Add a new ADR entry for each significant decision. Copy the block above.*  
*This document should be updated continuously throughout the project, not just at the end.*
