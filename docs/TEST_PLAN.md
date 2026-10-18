# Test Plan

**Features under test:** Set monthly budget, add/edit a housing option, calculate monthly cost, show budget status
**Related issues:** GitLab issues #3, #4, #5, #6

This document covers the tests for the four Week 1 backlog items and the API
integration added on top of them.

---

## Scope

In scope:

- Backend validation of a submitted monthly budget (#3) and of a submitted
  housing option (#4), including the location and home details now stored.
- Calculation of the recurring monthly cost of an option (#5).
- Comparison of that cost with the monthly budget, per user (#6).
- Frontend request construction, response parsing, form prefill and the
  success/error states of both forms.

Out of scope (not asked for by issues #3–#6): accounts and authentication,
several saved options compared side by side, one-off or deposit costs, live
transit data, and deployment checks.

---

## Automated tests

Backend — `cd backend && cargo test`:

| # | Case | Input | Expected |
|---|------|-------|----------|
| 1 | Valid string amount | `"1500.559"` with a user id | Accepted as `1500.56` |
| 2 | Missing user id | body without `user_id` | `User ID is required.` |
| 3 | Invalid user id | `"not-a-uuid"` | `User ID must be a valid UUID.` |
| 4 | Missing amount | field absent | `Budget is required.` |
| 5 | Non-numeric amount | `"abc"` | `Budget must be a number.` |
| 6 | Negative amount | `-1` | `Budget must not be negative.` |
| 7 | Above the maximum | `2000000` | `Budget must be at most 1000000.` |
| 8 | Zero amount | `0` | Accepted as `0` |
| 9 | Valid option, fields trimmed | name with spaces, costs, location, bedrooms, size | Stored without surrounding whitespace |
| 10 | Optional costs omitted | no `utilities` / `internet` | Both default to 0 |
| 11 | Missing location | no `location` | `Location is required.` |
| 12 | Invalid coordinate | latitude `100` | `Latitude is outside the valid range.` |
| 13 | Invalid home detail | bedrooms `-1` | `Bedrooms must be a non-negative integer.` |
| 14 | Invalid cost | rent `0`, utilities `-1` | `Rent must be greater than 0.`, `Utilities must be greater than 0.` |
| 15 | Monthly total (#5) | rent `10.559`; rent `0.1` + utilities `0.2` + internet `0.3` | `10.56`; `0.60` rather than `0.6000000000000001` |
| 16 | Budget status (#6) | no budget; total below budget; total equal to budget | `no_budget`; `within`; `over` with `over_by: 0` |
| 17 | Update requires an id | draft without `id` sent to `parse_update` | Rejected |

Frontend — `cd frontend && npm run test:run` (Vitest + Testing Library,
`fetch` mocked):

| File | Covers |
|------|--------|
| `src/lib/housing.test.ts` | euro formatting, list splitting, full draft serialisation, form prefill, error-prefix to field mapping, response guards |
| `src/lib/api.test.ts` | session caching, `user_id` on budget reads/writes, options envelope, create/update/delete URLs and bodies, backend error propagation, malformed envelope rejection |
| `src/pages/ExplorePage.test.tsx` | load + prefill, budget save and remove, create vs update, delete by id, validation error marking the field |
| `src/pages/LandingPage.test.tsx` | landing page content and links |

Static checks: `npm run lint` and `npm run build` (`tsc -b && vite build`). CI
runs lint, tests and build for the frontend and `cargo test --locked` for the
backend.

---

## Manual tests

With PostgreSQL available, the backend (`cargo run`) and frontend
(`npm run dev`) running:

1. Open <http://localhost:5173> and choose *Start exploring*.
2. The planner loads without errors; the map shows the three campuses and no
   housing pin yet.
3. Enter `1500` as the monthly budget and submit — the feedback reads
   `Budget set to 1 500,00 €.`
4. Enter `-5` as the budget and submit — `Budget must not be negative.` is shown
   and the input is marked invalid.
5. Enter budget `0` — it is accepted, because zero is a valid ceiling.
6. Fill in the housing form: name, address, postal code, rent `650`, utilities
   `60`, internet `20`, size `35` — the total shows `730,00 €` and the status
   counts against 1500.
7. Set rent to `1500` and submit — the status reports that the option uses the
   whole budget (reaching the budget counts as over).
8. Set rent to `2000` — the status reports `500,00 €` over budget.
9. Reload the page — the budget and the option come back from PostgreSQL, the
   form is prefilled and the map pin sits on the stored coordinates.
10. Change the name and submit — the option is updated (`PUT`), not duplicated;
    the summary shows the new name.
11. Clear the name and submit — `Name is required.` is shown and the field is
    marked invalid; the stored option is unchanged.
12. Press *Remove option* — the summary disappears and the map pin is gone.
13. Press *Remove budget* — the budget clears and the remaining option reports
    `no_budget`.
14. Stop the backend and submit — `Could not reach the backend. Is it running?`
    is shown.
15. The commute panel shows a `Sample data` badge; travel times are illustrative.

The budget is shared by every visitor until real authentication replaces the
demo session user.
