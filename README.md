## Features

### Set monthly budget

The user can enter a monthly budget amount. The frontend sends the raw value to
the backend, which validates it, rounds it to cents and stores it in PostgreSQL.
Invalid input (missing, non-numeric, negative or above the cap) is rejected and
the reason is shown in the form. A stored budget can also be removed again.

### Add a housing option

A housing option has a name, a location, its recurring monthly costs (`rent`,
`utilities`, `internet`) and optional details: bedrooms, bathrooms, size,
description, amenities and image URLs. Rent and size are required; utilities and
internet are optional and count as 0 when left out. The form is filled from the
stored option, so editing updates that option instead of creating another one.
Missing, non-numeric or out-of-range values are rejected and the offending field
is marked.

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
never adds up costs itself. The map pin uses the option's stored coordinates, and
the summary shows the address, size, cost per square metre and amenities.

### Authentication and sessions

Registration and login accept JSON credentials and return a session containing a
user, a bearer access token, and its expiration time. The frontend stores the
session locally and sends `Authorization: Bearer <access_token>` for protected
requests. The backend validates that token against its session store; budget
ownership is taken from the authenticated user, never from a client-supplied
user ID. Logout revokes the current session.

### Distance to campus

The backend serves a fixed catalogue of Tampere campuses and can estimate the
distance from the user's position, or from a stored housing option, to any of
them. It returns straight-line distance plus walking, cycling and transit time
estimates.

The estimates are heuristics, not timetables: walking 4.8 km/h, cycling 15 km/h,
transit 20 km/h plus five minutes of waiting. `distance_km` is a great-circle
distance, not a route distance. The UI must label both as estimates until a real
transit provider is connected.

The commute panel still uses illustrative travel times from
`frontend/src/mocks/`; it is not wired to these endpoints yet.

## Running locally

Start the backend:

```bash
cd backend
cp .env.example .env
# Set DATABASE_URL and REDIS_URL in .env.
npm ci
npm run dev
# Backend listening on http://127.0.0.1:3000
```

The schema is created outside this repository (the deployed database already has
the tables). Never commit `.env`; use `.env.example` as the configuration
template. `npm run build` compiles to `dist/`, and `npm start` runs it.

In a second terminal, start the frontend:

```bash
cd frontend
npm install
npm run dev
# http://localhost:5173
```

The Vite dev server proxies `/api` requests to the backend, so no CORS setup is
needed in development. The production container does the same through nginx
(`frontend/nginx.conf`).

## API

All budget requests require `Authorization: Bearer <access_token>`. Registration
and login are public; logout and `GET /api/session` also use the bearer header.

| Method | Path | Body | Success | Failure |
| ------ | ---- | ---- | ------- | ------- |
| `POST` | `/api/auth/register` | `{ "name": "…", "email": "…", "password": "…" }` | `201` auth session | `400 { "error" }` |
| `POST` | `/api/auth/login` | `{ "email": "…", "password": "…" }` | `200` auth session | `400 { "error" }` |
| `POST` | `/api/auth/logout` | — | `204` | `400` / `404 { "error" }` |
| `GET` | `/api/session` | — | `200` authenticated user | `400` / `404 { "error" }` |
| `GET` | `/api/health` | — | `200 { "status": "ok", "database": "ok" }` | `503 { "status": "degraded", … }` |
| `GET` | `/api/destinations` | — | `200 { "destinations": [ … ] }` | — |
| `GET` | `/api/distance?latitude=…&longitude=…&destination=…` | — | `200 { "origin", "distances": [ … ] }` | `400` / `404 { "error" }` |
| `GET` | `/api/budget` | — | `200 { "budget": { "id", "user_id", "amount" } }`, or `{ "budget": null }` | `400` / `404 { "error" }` |
| `PUT` | `/api/budget` | `{ "amount": 1500 }` | `200 { "id", "user_id", "amount" }` | `400` / `404 { "error" }` |
| `DELETE` | `/api/budget` | — | `204` | `400` / `404 { "error" }` |
| `GET` | `/api/housing-option?user_id=…&destination=…` | — | `200 { "options": [ … ] }` | `400` / `404 { "error" }` |
| `POST` | `/api/housing-option?user_id=…` | housing draft | `201 { "options": [ … ] }` | `400 { "error" }` |
| `PUT` | `/api/housing-option?user_id=…` | housing draft + `id` | `200 { "options": [ … ] }` | `400` / `404 { "error" }` |
| `DELETE` | `/api/housing-option?id=…` | — | `204` | `400` / `404 { "error" }` |

A housing draft is:

```json
{
  "name": "Kaleva studio",
  "rent": 650,
  "housing_type": "studio",
  "utilities": 60,
  "internet": 20,
  "location": {
    "address": "Kalevantie 1",
    "city": "Tampere",
    "postal_code": "33100",
    "country": "Finland",
    "latitude": 61.4968,
    "longitude": 23.7886
  },
  "bedrooms": 1,
  "bathrooms": 1,
  "size_m2": 35,
  "description": "Bright studio near the tram.",
  "amenities": ["sauna", "balcony"],
  "images": ["https://example.com/home.jpg"]
}
```

`amount`, `rent`, `utilities`, `internet`, `bedrooms`, `bathrooms` and `size_m2`
accept a number or a numeric string. `utilities` and `internet` may be omitted or
empty and count as 0; `amenities` and `images` may be omitted, and repeated
amenities are stored once. Every response that carries an option also carries
its calculated `total`, `cost_per_m2` (total divided by size, rounded to cents)
and `budget_status`, so the frontend never repeats the calculation. The optional
`user_id` query parameter on the housing routes only affects the calculated
budget status; the options themselves are shared. Every option also carries
`owner` (public profile `id`, `name`, `avatar_url`, `listing_count`, or `null`),
the lifecycle `status`, `deposit`, `available_from` (YYYY-MM-DD), `published_at`,
`created_at` and `updated_at`.

Adding `destination=tamk-main` to `GET /api/housing-option` puts the same
`commute` object as `/api/distance` on every returned option. Without the
parameter, responses are unchanged.

### Distance request

`/api/distance` takes exactly one origin: either `latitude` and `longitude`, or
`housing_id` for a stored option. Add `destination=tamk-main` to return one
campus; omit it to return the whole catalogue sorted nearest first. The same
`destination` parameter on `GET /api/housing-option` enriches each housing
summary with its commute to that campus.

```json
{
  "origin": { "latitude": 61.4938, "longitude": 23.7799 },
  "distances": [
    {
      "destination": {
        "id": "tamk-main",
        "institution": "TAMK",
        "campus": "Main Campus",
        "display_name": "TAMK — Main Campus",
        "address": "Kuntokatu 3, 33520 Tampere",
        "latitude": 61.5041278,
        "longitude": 23.8083919
      },
      "distance_km": 1.96,
      "walking_minutes": 25,
      "cycling_minutes": 8,
      "transit_minutes": 11
    }
  ]
}
```

OpenAPI and Swagger UI are served at `/api-doc/openapi.json` and `/swagger-ui`.

## Checks

```bash
cd backend && npm ci && npx tsc --noEmit && npm test -- --run && npm run build
cd frontend && npm install && npm run lint && npm run test:run && npm run build
```
