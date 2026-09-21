# Test Plan

**Feature under test:** Set monthly budget
**Related issue:** GitLab issue #3

This document covers the tests for the *Set monthly budget* feature. The other
backlog items are not implemented yet and are listed here as out of scope so
the plan can grow as they are added.

---

## Scope

In scope:

- Backend validation of a submitted monthly budget amount.
- Frontend form behaviour: success state and error state.

Out of scope (not implemented yet): showing the budget status, adding housing
options, and calculating the monthly cost.

---

## Automated tests

Backend — run with `cd backend && cargo test`:

| # | Case | Input | Expected |
|---|------|-------|----------|
| 1 | Valid string amount | `"1500"` | Accepted as `1500.00` |
| 2 | Valid numeric amount | `99.5` | Accepted as `99.5` |
| 3 | Rounded to cents | `"10.559"` | Accepted as `10.56` |
| 4 | Missing amount | field absent | `Budget is required.` |
| 5 | Empty / whitespace string | `""`, `"   "` | `Budget is required.` |
| 6 | Non-numeric string | `"abc"` | `Budget must be a number.` |
| 7 | Non-finite value | `"inf"`, `"-inf"`, `"nan"` | `Budget must be a number.` |
| 8 | Zero or negative | `0`, `"0"`, `-5` | `Budget must be greater than 0.` |
| 9 | Above the maximum | `2000000` | `Budget must be at most 1000000.` |
| 10 | Wrong JSON type | `true`, `null`, `[1]`, object | `Budget must be a number.` |

Frontend — there is no unit test framework in the project yet, so only the build
is checked automatically (`npm run build`, which runs `tsc -b && vite build`).

---

## Manual tests

With the backend (`cargo run`) and frontend (`npm run dev`) running:

1. Open <http://localhost:5173>.
2. Enter `1500` and submit — a success message is shown and the budget is set.
3. Enter `0`, `-5` or `abc` and submit — the matching error message is shown in
   the feedback area and the input is marked invalid.
4. Submit with the field empty — `Budget is required.` is shown.
5. Stop the backend and submit — `Could not reach the backend. Is it running?`
   is shown.
6. Restart the backend and submit again — it accepts the value; the previous
   value was not persisted (documented limitation).
