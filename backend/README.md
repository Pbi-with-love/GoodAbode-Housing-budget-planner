# Backend

This directory contains the Rust Axum HTTP API for the housing budget application.
The backend validates all user input, calculates housing costs and budget status,
and persists the current budget and housing option in PostgreSQL through SQLx.

## Stack

- Rust 2024 edition
- Axum for HTTP routing and handlers
- Tokio for the async runtime
- SQLx with PostgreSQL for persistence and migrations
- Supabase PostgreSQL as the hosted database
- `dotenvy` for local environment configuration

## Start Here

The application starts in `src/main.rs`:

1. Load `.env` with `dotenvy`.
2. Require `DATABASE_URL` and read optional pool/server settings.
3. Create a PostgreSQL connection pool.
4. Run SQLx migrations from `migrations/`.
5. Build `AppState` with repositories and services backed by the pool.
6. Bind the HTTP listener and serve the Axum router.

The server defaults to `http://127.0.0.1:3000`.

## Project Structure

```text
backend/
  migrations/
    0001_initial.sql       Database tables for the current budget and option
  src/
    main.rs                Startup, pool creation, migrations, and server boot
    config.rs              Environment-backed application configuration
    state.rs               Shared AppState passed to Axum handlers
    routes.rs              HTTP method and path registration
    handlers/              HTTP extraction and response formatting
      budget.rs
      housing.rs
    services/              Use cases and business-operation orchestration
      budget.rs
      housing.rs
    repositories/          SQLx queries and database persistence
      budget.rs
      housing.rs
    models/                Domain types, calculations, and summaries
      budget.rs
      location.rs
      housing_draft.rs
      housing_option.rs
      housing_image.rs
      amenity.rs
      housing_summary.rs
    validation/            JSON request parsing and input validation
      budget.rs
      housing.rs
    error.rs               API error type and HTTP error responses
  tests/                   External tests kept separate from production code
    models.rs
    models/
      budget.rs
      housing.rs
  .env.example             Safe configuration template
  Cargo.toml               Rust dependencies and features
  Cargo.lock               Resolved dependency versions
```

## Request Flow

```text
HTTP request
    |
    v
routes -> handlers -> services -> repositories -> PostgreSQL
                         |
                         v
                       models
                 validation and calculations
```

- **Routes** register paths and HTTP methods only.
- **Handlers** extract Axum state and JSON, then format HTTP responses.
- **Services** coordinate validation, persistence, budget lookup, and summaries.
- **Repositories** contain SQLx queries and do not decide HTTP behavior.
- **Models** contain domain values, totals, and budget status rules.
- **Validation** parses JSON request values and applies input rules before services persist data.
- **AppState** holds the services shared by all requests. Every repository uses the same `PgPool`.
- **Tests** exercise models and validation from outside the library crate, keeping production modules focused.

## Configuration

Copy the template before starting the server:

```bash
cp .env.example .env
```

Set a real Supabase PostgreSQL connection string in `.env`:

```dotenv
DATABASE_URL=postgresql://postgres.<project-ref>:<password>@aws-1-<region>.pooler.supabase.com:6543/postgres
# Direct/session connection for migrations (needed when DATABASE_URL uses transaction pooling)
DATABASE_MIGRATION_URL=postgresql://postgres:<password>@db.<project-ref>.supabase.co:5432/postgres
DATABASE_MAX_CONNECTIONS=5
BIND_ADDRESS=127.0.0.1:3000
```

`DATABASE_URL` is required. `DATABASE_MAX_CONNECTIONS` defaults to `5`, and
`BIND_ADDRESS` defaults to `127.0.0.1:3000`. When using Supavisor transaction
pooling, set `DATABASE_MIGRATION_URL` to a direct or session-mode connection:
SQLx migrations require a stable PostgreSQL session for advisory locks and
prepared statements. If omitted, migrations fall back to `DATABASE_URL`, which
works with direct/session connections but not transaction pooling. App queries
disable SQLx's prepared-statement cache for transaction-pooler compatibility.

Never commit `.env` or put a real password in `.env.example`. The repository
ignores local environment files and provides only placeholder values.

## Database

`src/main.rs` runs `sqlx::migrate!("./migrations")` before the server starts.
The initial migration creates users, user-scoped monthly budgets, real-estate
locations and housing options, plus housing images, saved housings, amenities,
and the housing-to-amenity join table. Housing options are independent records
identified by UUID; they are no longer stored as a singleton row.

For Supabase, use a connection string from the project database settings. A
Supavisor pooler connection can also be used when the deployment requires a
pooler rather than a direct database connection.

## API

### Budget

Create or update a user's monthly budget with the existing `PUT` path:

```http
PUT /api/budget
Content-Type: application/json

{"user_id": "11111111-1111-1111-1111-111111111111", "amount": 1500.00}
```

Success response:

```json
{"id": "budget-uuid", "user_id": "11111111-1111-1111-1111-111111111111", "amount": 1500.0}
```

Read the current budget:

```http
GET /api/budget?user_id=11111111-1111-1111-1111-111111111111
```

Response when set:

```json
{"budget": {"id": "budget-uuid", "user_id": "11111111-1111-1111-1111-111111111111", "amount": 1500.0}}
```

Response before a budget is set:

```json
{"budget": null}
```

Delete a user's budget with the existing path and the user ID in the body:

```http
DELETE /api/budget
Content-Type: application/json

{"user_id": "11111111-1111-1111-1111-111111111111"}
```

The `user_id` must be a UUID. The `amount` accepts a JSON number or numeric
string, must be between `0` and `1,000,000`, and is rounded to cents.

### Housing option

Create a housing option:

```http
POST /api/housing-option
Content-Type: application/json

{
  "name": "Kaleva apartment",
  "location": {
    "address": "Kalevantie 1",
    "city": "Tampere",
    "postal_code": "33100",
    "country": "Finland",
    "latitude": 61.4978,
    "longitude": 23.761
  },
  "rent": 850,
  "housing_type": "private_apartment",
  "utilities": 60.5,
  "internet": 19.99,
  "bedrooms": 2,
  "bathrooms": 1,
  "size_m2": 54.5,
  "description": "Bright apartment near the city centre.",
  "images": ["https://example.com/home.jpg"],
  "amenities": ["sauna", "balcony"]
}
```

Success response status is `201 Created`:

```json
{"options": [{"id": "housing-uuid", "name": "Kaleva apartment", "bedrooms": 2, "bathrooms": 1, "size_m2": 54.5, "total": 930.49, "status": "no_budget"}]}

Update an existing option with `PUT /api/housing-option` and include its `id`
in the JSON body. Delete one with `DELETE /api/housing-option?id=housing-uuid`.
```

Read all housing options:

```http
GET /api/housing-option

Read one option, optionally including budget status for a user:

GET /api/housing-option?id=housing-uuid&user_id=11111111-1111-1111-1111-111111111111
```

Delete it:

```http
DELETE /api/housing-option?id=housing-uuid
```

Deletion returns `204 No Content` when an option existed, or `404` when there
was no option to remove.

`name`, the complete `location`, `rent`, `bedrooms`, `bathrooms`, and `size_m2`
are required. Utilities and internet default to zero. Images and amenities are
stored in their related tables in the same transaction as the housing option.
Coordinates are range-checked, bedroom and bathroom counts must be
non-negative integers, and size must be positive.

The backend calculates:

```text
total = rent + utilities + internet
```

All accepted costs and totals are rounded to cents. Budget status is:

- `within`: total is strictly below the budget; includes `remaining`
- `over`: total reaches or exceeds the budget; includes `over_by`
- `no_budget`: no budget has been saved; includes neither extra field

### Errors

Validation errors return `400`:

```json
{"error": "Rent must be greater than 0."}
```

Missing housing options return `404`. Database failures return `500` with an
error response.

## Development Commands

Run these commands from `backend/`:

```bash
cargo fmt
cargo check
cargo test
```

Before committing, the concise verification command is:

```bash
cargo fmt -- --check && cargo check && cargo test
```

The tests cover UUID budget validation, complete real-estate payloads, create
versus update input, coordinate and numeric validation, cost calculation, and
budget status behavior. Starting the server requires a reachable PostgreSQL
`DATABASE_URL` because migrations and the connection pool are initialized at
startup.
