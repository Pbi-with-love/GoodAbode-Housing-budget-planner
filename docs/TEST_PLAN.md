# Test Plan

**Features under test:** Set monthly budget, add housing option, calculate monthly cost, show budget status  
**Related issues:** GitLab issues #3, #4, #5, #6

This document covers the tests for the four Week 1 backlog items. Anything the
issues do not ask for is listed as out of scope so the plan can grow as the
backlog does.

---

## Scope

In scope:

- Backend validation of a submitted monthly budget amount (#3) and of a submitted
  housing option (#4).
- Calculation of the recurring monthly cost of an option (#5).
- Comparison of that cost with the monthly budget (#6).
- Frontend form behaviour for both forms: success state, error state, and the
  total and status shown for the stored option.

Out of scope (not asked for by issues #3–#6): persistence of any kind, accounts
and authentication, several saved options or comparing options side by side,
one-off or deposit costs, deployment, and any UI beyond the two forms.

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

Housing option — issues #4, #5 and #6:

| # | Case | Input | Expected |
|---|------|-------|----------|
| 11 | Valid option, name trimmed | `{ "name": "  Kaleva studio  ", "rent": "650", "utilities": 60.5, "internet": "19.99" }` | Stored as `Kaleva studio`, `650`, `60.5`, `19.99` |
| 12 | Optional costs omitted or zero | `{ "name": "Studio", "rent": 650 }`, and the same with `"utilities": 0` | Accepted, with `utilities` and `internet` at `0` |
| 13 | Invalid option | name absent / blank / non-text; rent absent; rent `"abc"`, `"nan"`, `0`, `-5`; `utilities: -1`; rent `2000000` | `Name is required.`, `Name must be text.`, `Rent is required.`, `Rent must be a number.`, `Rent must be greater than 0.`, `Utilities must not be negative.`, `Rent must be at most 1000000.` |
| 14 | Monthly total (#5) | rent `650`, utilities `60.5`, internet `19.99`; rent `10.559`; rent `0.1` with utilities `0.2` and internet `0.3` | `730.49`; `10.56`; `0.60` rather than `0.6000000000000001` |
| 15 | Budget status (#6) | no budget set; budget `700`; budget `650`; budget `500` | `no_budget`; `within`; `over`; `over` |
| 16 | Amounts sent with the option (#6) | budget `700`; budget `500`; no budget | `remaining` is `50.00`; `over_by` is `150.00`; neither field is sent |
| 17 | Stored option (#4) | set, set again, clear | One option is held, a new one replaces it, clear reports whether it removed anything |

Rows 11–17 are the seven unit tests in `backend/src/housing.rs`. Borderline inputs
for the same rule are grouped into one table-driven test, which keeps the suite
small without dropping coverage of a rule.

Frontend — there is no unit test framework in the project yet, and none was added
for these issues. Only the static checks run automatically: `npm run build` (which
runs `tsc -b && vite build`) and `npm run lint` (`eslint .`). The frontend
behaviour is covered by the manual tests below.

---

## Manual tests

With the backend (`cargo run`) and frontend (`npm run dev`) running:

1. Open <http://localhost:5173>.
2. Enter `1500` as the monthly budget and submit — a success message is shown.
3. Enter `0`, `-5` or `abc` as the budget and submit — the matching error message
   is shown in the feedback area and the input is marked invalid.
4. Submit the budget with the field empty — `Budget is required.` is shown.
5. Fill in the housing option: name, rent `650`, utilities `60`, internet `20` —
   the total is shown as `730.00 €`. (issue #5)
6. The status reads `Within budget — 770.00 € left each month`, because 730 is
   below 1500. (issue #6)
7. Submit the option again with rent `1500` and no optional costs — the total is
   `1500.00 €` and the status reads `At your limit — this option uses the whole
   budget`, because reaching the budget exactly counts as over. (issue #6)
8. Submit rent `2000` — the status reads `Over budget by 500.00 € each month`.
   (issue #6)
9. Reload the page — the budget and the option are still shown with the same
   total and status, because both are read back from the backend.
10. Leave the name empty and submit — `Name is required.` is shown and the name
    field is marked invalid.
11. Leave rent empty and submit — `Rent is required.` is shown.
12. Enter rent `0` or `-5` — `Rent must be greater than 0.` is shown.
13. Enter `-1` in utilities — `Utilities must not be negative.` is shown.
14. Confirm that a rejected option does **not** replace the option already shown.
15. Press *Remove option* — the option disappears.
16. Restart the backend (which clears both values) and submit an option before
    setting a budget — the status reads `Set your monthly budget to see whether
    this option fits`.
17. Stop the backend and submit — `Could not reach the backend. Is it running?`
    is shown.
18. Restart the backend — the budget and the option are gone, because neither is
    persisted (documented limitation).
