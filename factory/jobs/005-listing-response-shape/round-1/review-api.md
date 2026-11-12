VERDICT: PASS

## Required
None.

## Optional
1. `PublicUser.id` and `HousingSummary.id` are `z.string().uuid()`, as in the plan. `HousingRow.published_at/created_at/updated_at` are typed `string` but are `Date` at runtime. They serialize to ISO 8601, so the wire shape is correct and only the type is loose.
2. `available_from` is formatted in SQL as YYYY-MM-DD, `deposit` goes through `pf()`, and the owner `email`, `phone`, `role` and `avatar_key` columns are never selected.

Checked: the new fields match §5 `ListingSchema` and §4 `PublicUserSchema` in names, types and nullability. `budget_status` is kept. `openapi.ts` registers `PublicUser` and the seven fields. The change is additive, and the `frontend/src/lib` parsers read neither `status` nor `owner` on options.

Skills: none (independent review)
