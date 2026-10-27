# 07: Housing — budget-aware summary integration

**What to build:** When a `user_id` query parameter is provided on housing endpoints, responses are enriched with budget-aware summary fields: `total`, `status`, `remaining`, `over_by`. This wires the Budget module into the Housing module's controller layer.

Changes:
- `housing.model.ts` — add HousingSummary type that extends HousingOption with: total (number), status (BudgetStatus: "no_budget" | "within" | "over"), remaining (number | undefined), over_by (number | undefined)
- `housing.service.ts` — add `summarize(option: HousingOption, budgetAmount?: number): HousingSummary` pure function. Logic: total = rent + utilities + internet. If no budget → status "no_budget". If total < budget → status "within", remaining = budget - total. If total >= budget → status "over", over_by = total - budget. All amounts rounded to cents.
- `housing.controller.ts` — when `user_id` query param is present: call `budgetService.amountFor(userId)` to get the budget, then pass it to `summarize()` for each housing option. When `user_id` is absent: still return HousingSummary but with status "no_budget" and no remaining/over_by.

The HousingController constructor now receives both HousingService and BudgetService. The wiring happens in `app.ts`.

Response shape changes:
- `total` field always present (computed: rent + utilities + internet)
- `status` field always present
- `remaining` field present only when status is "within"
- `over_by` field present only when status is "over"

These fields are added to every housing response (list, get, create, update). The response wrapper remains `{ options: [...] }`.

Reference: `backend/src/models/housing_summary.rs`, `backend/src/services/housing.rs` (the summarize logic).

**Blocked by:** 05-budget-module, 06-housing-crud

**Status:** ready-for-agent

- [ ] GET /api/housing-option (no user_id) returns options with total and status "no_budget"
- [ ] GET /api/housing-option?user_id=<uuid> returns options with budget-aware status
- [ ] Status is "within" when total < budget, with correct remaining amount
- [ ] Status is "over" when total >= budget, with correct over_by amount
- [ ] Status is "no_budget" when user has no budget set
- [ ] remaining is omitted (not present in JSON) when status is not "within"
- [ ] over_by is omitted (not present in JSON) when status is not "over"
- [ ] total is correctly computed as rent + utilities + internet, rounded to cents
- [ ] POST and PUT housing endpoints also return enriched summary when user_id provided
- [ ] summarize() is a pure function (testable without DB)
