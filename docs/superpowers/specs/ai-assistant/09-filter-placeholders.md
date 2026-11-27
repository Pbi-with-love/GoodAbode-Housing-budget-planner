# 09 — Ignore placeholder filter values from the chat model

Side: backend. Size: small. Touches only assistant code (`src/modules/assistant/chat/`), no production module.

## Why
gpt-6-luna fills every optional `filter_listings` field with a placeholder. Real log (message
ad8361be…, "Studios under 700 € near Hervanta?"):

```json
{"city":"Tampere","near":[],"sort":"price_asc","max_rent":699.99,"min_rent":0,"amenities":[],"max_total":0,
 "destination":"tuni-hervanta","min_size_m2":0,"available_by":"","bedrooms_min":0,"housing_type":["studio"],
 "max_nearby_m":5000,"within_budget":false,"max_commute_min":300}
```

`available_by: ""` fails validation, the model then invents a date; `max_total: 0` becomes "total ≤ 0 €", so the
result is always empty. Fix in two layers: tell the model to omit unused fields (prompt), and ignore placeholder
values in code no matter what the model sends (works for any model, and for quick match, which uses the same mapper).

## Tasks
1. **Prompt.** `chat-tools.ts`: append to the `filter_listings` description:
   `Only include filters the user asked for; omit every other field. Never send 0, empty strings or empty lists as placeholders.`
   `chat.prompt.ts`: add one bullet to `SYSTEM_PROMPT` with the same rule for tool arguments
   (`- In tool calls, include only the filters the user asked for. Omit the rest; never send 0, "" or [] as placeholders.`).
2. **Placeholder hook.** In `chat/listing-search-args.ts`, export `dropPlaceholders(obj)` and call it at the start of
   `mapFilterListingsArgs` (after the object check). It returns a copy without these entries:
   - `null`, a string that is empty after trim, an empty array — any field;
   - `0` (number or `"0"`) on `min_rent`, `max_rent`, `max_total`, `bedrooms_min`, `min_size_m2`;
   - `max_commute_min` equal to 300 and `max_nearby_m` equal to 5000 (the schema maximum = no limit);
   - `within_budget: false` (or `"false"`).
   Removed entries are **not** reported in `dropped` (they are not user filters). Every other value goes through the
   existing mapping unchanged.

## Tests (test-writer)
- `dropPlaceholders`: each rule above removes the field; real values stay (`max_rent: 699.99`, `bedrooms_min: 1`,
  `max_commute_min: 30`, `max_nearby_m: 800`, `within_budget: true`, `near: ['grocery']`, `city: 'Tampere'`).
- `mapFilterListingsArgs` with the exact log args above (destinationIds includes `tuni-hervanta`, hasBudget false):
  `query` is `{ city: 'Tampere', housing_type: 'studio', max_rent: '699.99', destination: 'tuni-hervanta',
  sort: 'price_asc', page: '1', page_size: '10' }` and `dropped` is `[]`.
- `TOOL_DECLARATIONS` `filter_listings` description and `SYSTEM_PROMPT` contain the omit/placeholder rule
  (match `/omit/i` and `/placeholder/i`).

## Out of scope
The `search` tool's `filters` (same mapper core, not reported as broken); quick-match prompt; `mapListingFilters`
semantics (an explicit `max_total: 0` from the eval fixture still means ≤ 0).
