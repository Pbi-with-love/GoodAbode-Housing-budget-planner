## Features

### Set monthly budget

The user can enter a monthly budget amount. The frontend sends the raw value to
the backend, which validates it and stores it for the lifetime of the process.
Invalid input (missing, non-numeric, zero, negative or unrealistically large) is
rejected and the reason is shown in the form.

> **Limitation:** the budget is kept in memory only. There is no database yet, so
> it is not persisted and resets when the backend restarts.

## Running locally

Start the backend:

```bash
cd backend
cargo run
# Backend listening on http://127.0.0.1:3000
```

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

| Method | Path          | Body                    | Success                             | Failure              |
| ------ | ------------- | ----------------------- | ----------------------------------- | -------------------- |
| `PUT`  | `/api/budget` | `{ "amount": 1500.00 }` | `200 { "amount": 1500.0, "message" }` | `400 { "error" }` |

The `amount` field accepts a number or a string. The frontend sends the raw
input so invalid values such as `"abc"` are rejected by the server rather than
silently ignored by the browser.

## Checks

```bash
cd backend && cargo test
cd frontend && npm install && npm run build
```
