# Architecture Document

**Team:** GoodCode
**Last Updated:** 2026-09-22  

---

## System Overview

> A brief description of the system — what it does, who uses it, and how it is structured at a high level.

A small web app that helps a user plan a monthly budget: the user enters how much they want to spend in a month. The React frontend collects the input and the Rust backend validates it. Only *Set monthly budget* is implemented so far, and the amount is held in memory because there is no database yet.

---

## Technology Stack

| Layer | Technology | Justification |
|-------|-----------|---------------|
| Frontend | React 19 + Vite + TypeScript | Fast to build a small SPA; the Vite skeleton was already in place |
| Backend | Rust + axum (on tokio) | Rust is the team's backend language; axum is a small, typed HTTP framework |
| Database | None yet (in-memory only) | Issue #3 does not need persistence |
| Authentication | None yet | Not needed for the current feature |
| Deployment | Not deployed yet | Still in the Week 1 foundation stage |
| CI/CD | GitLab CI | The project is hosted on GitLab |

---

## Key Components

> Describe the main building blocks of the system and what each one is responsible for.

### Frontend
React 19 + Vite single-page app. The only page so far is the *Set monthly budget* form (`src/App.tsx`): a controlled number input and a submit button. Form state (the entered amount, the request status and the feedback message) is held with React `useState` — there is no routing, store or persistence yet. On submit the app calls `PUT /api/budget` and renders either the confirmation returned by the backend or the error message.

### Backend
Rust binary using `axum` on top of `tokio`. The only endpoint so far is `PUT /api/budget`. The validation rules live in `src/budget.rs` (`parse_and_validate`) so they can be unit tested without a server, and an accepted amount is kept in an in-memory `BudgetState` for the lifetime of the process. Validation failures return `400 { "error": "..." }`; success returns `200 { "amount", "message" }`. No database or external service is used.

### Database
No database yet. The only state is the monthly budget held in memory by the backend, and it is lost when the process restarts.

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

### ADR-002 — [Decision Title]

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
