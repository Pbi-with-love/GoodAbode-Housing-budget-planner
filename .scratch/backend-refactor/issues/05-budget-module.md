# 05: Budget module (get, upsert, delete)

**What to build:** Authenticated users can set, retrieve, and delete their monthly budget. Each user has at most one budget (one-to-one). Budget amounts are validated, rounded to cents, and capped at 1,000,000.

Endpoints (all require bearer token authentication):
- `GET /api/budget` → 200 with `{ budget: { id, user_id, amount } }` or `{ budget: null }`
- `PUT /api/budget` → 200 with `{ id, user_id, amount }` (creates if none exists, updates if exists)
- `DELETE /api/budget` → 204

Budget module (`src/modules/budget/`):
- `budget.model.ts` — Budget type (id, user_id, amount), BudgetStatus enum (NoBudget, Within, Over), MAX_MONTHLY_BUDGET = 1_000_000
- `budget.schema.ts` — Zod schema: amount (required, number or numeric string, non-negative, max 1,000,000, rounded to cents)
- `budget.repository.ts` — BudgetRepository class: get(userId), upsert(draft), delete(userId). Upsert uses ON CONFLICT on user_id.
- `budget.service.ts` — BudgetService class: get(userId), amountFor(userId) → number | undefined, upsert(userId, body), delete(userId)
- `budget.controller.ts` — BudgetController class
- `budget.routes.ts` — mounts the 3 endpoints, all behind authenticate middleware

The `amountFor(userId)` method is specifically designed for cross-module use — HousingController will call it to get the budget amount for summary enrichment (in ticket #07).

Reference: `backend/src/handlers/budget.rs`, `backend/src/services/budget.rs`, `backend/src/repositories/budget.rs`, `backend/src/validation/budget.rs`, `backend/src/models/budget.rs`.

**Blocked by:** 02-auth-user-module

**Status:** ready-for-agent

- [ ] GET /api/budget returns the user's budget or `{ budget: null }`
- [ ] GET /api/budget without auth returns 401
- [ ] PUT /api/budget creates a new budget if none exists (200)
- [ ] PUT /api/budget updates existing budget if one exists (200, upsert)
- [ ] PUT /api/budget validates: amount required, non-negative, max 1,000,000
- [ ] PUT /api/budget rounds amount to cents (1500.559 → 1500.56)
- [ ] PUT /api/budget accepts both number and numeric string for amount
- [ ] DELETE /api/budget removes the budget and returns 204
- [ ] DELETE /api/budget without auth returns 401
