## Features

### Set monthly budget

The user can enter a monthly budget amount. The frontend sends the raw value to
the backend, which validates it and stores it for the lifetime of the process.
Invalid input (missing, non-numeric, zero, negative or unrealistically large) is
rejected and the reason is shown in the form.

### Add a housing option

The user names a housing option and enters its recurring monthly costs: `rent`,
`utilities` and `internet`. Rent is required; the other two are optional and
count as 0 when left out. There is always at most one option: submitting replaces
the option already stored, and it can be removed again. Missing, non-numeric or
negative values are rejected and the reason is shown in the form.

### Calculate the monthly cost

The backend calculates the total recurring monthly cost of the option:

```
total = rent + utilities + internet
```

Every cost is rounded to cents when it is accepted, and the total is rounded again
after adding, so `0.1 + 0.2 + 0.3` is reported as `0.60` rather than
`0.6000000000000001`. Only recurring monthly costs are included — there are no
deposits, one-off fees or other cost categories.

### Show the budget status

The backend compares the total with the monthly budget and sends the result
alongside the option:

| Status | When | Extra field |
| ------ | ---- | ----------- |
| `within` | the total is **below** the budget | `remaining` = budget − total |
| `over` | the total has **reached or passed** the budget | `over_by` = total − budget |
| `no_budget` | no budget has been set yet | none |

Reaching the budget exactly counts as `over` with `over_by` of 0: spending the
whole budget leaves nothing. Because the status is decided in the backend, the UI
never adds up costs itself. The backend persists the budget and housing option in
PostgreSQL through the SQLx repositories, so a page reload or backend restart
shows the same result.

## Running locally

Start the backend:

```bash
cd backend
cp .env.example .env
# Set DATABASE_URL in .env to your Supabase PostgreSQL connection string.
cargo run
# Backend listening on http://127.0.0.1:3000
```

The backend runs the SQL migrations in `backend/migrations/` at startup. Never
commit `.env`; use `.env.example` as the configuration template.

In a second terminal, start the frontend:

```bash
cd frontend
npm install
npm run dev
# http://localhost:5173
```

The Vite dev server proxies `/api` requests to the backend, so no CORS setup is
needed in development.

## API

| Method | Path | Body | Success | Failure |
| ------ | ---- | ---- | ------- | ------- |
| `PUT` | `/api/budget` | `{ "amount": 1500.00 }` | `200 { "amount": 1500.0, "message" }` | `400 { "error" }` |
| `GET` | `/api/budget` | — | `200 { "amount": 1500.0 }`, or `{ "amount": null }` | — |
| `POST` | `/api/housing-option` | `{ "name": "Kaleva studio", "rent": 650, "utilities": 60, "internet": 20 }` | `201 { "option": { …, "total": 730.0, "status": "within", "remaining": 770.0 } }` | `400 { "error" }` |
| `GET` | `/api/housing-option` | — | `200 { "option": { … } }`, or `{ "option": null }` | — |
| `DELETE` | `/api/housing-option` | — | `204` | `404 { "error" }` |

The `amount`, `rent`, `utilities` and `internet` fields accept a number or a
string. The frontend sends the raw input so invalid values such as `"abc"` are
rejected by the server rather than silently ignored by the browser. `utilities`
and `internet` may be omitted or empty, in which case they count as 0.

`POST /api/housing-option` replaces any option already stored and `DELETE`
removes it. Every response that carries an option also carries its calculated
`total` and `status`, so the frontend never repeats the calculation.

## Checks

```bash
cd backend && cargo fmt -- --check && cargo check && cargo test
cd frontend && npm install && npm run build
```
