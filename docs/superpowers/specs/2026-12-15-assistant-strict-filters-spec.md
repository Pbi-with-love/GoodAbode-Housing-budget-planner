# Spec: strict, grounded filters in the assistant chat

Date: 2026-12-15 · Side: backend · Status: ready to build after human approval (tasks 2 and 3 change live behaviour)

## Why

For "list all house < 600e?" the Hostinger chat model sent `filter_listings`:

```json
{ "max_rent": 600, "max_total": 600, "near": ["transport", "grocery", "hospital", "kindergarten"],
  "destination": "tuni-city-centre", "bedrooms_min": 1, "available_by": "2026-05-22",
  "housing_type": ["studio", "private_apartment", "shared_apartment"] }
```

Filters are ANDed, so 6 of the 7 matching listings were dropped and the assistant said "one listing". In another turn it sent `max_commute_min: 1`. The values change on every turn, so the model invents them. The prompt already forbids this, and the model ignores it. A small code guard has to drop invented values.

## Scope

- **Guard (code, the enforcer).** Before `filter_listings` (its args) or `search` (its `filters`) runs, every filter value must be grounded in the user's own messages of the conversation: the current one plus the user messages in `turn.history`. Assistant messages never count. Ungrounded values are dropped, which means null and no filter. They are reported in `dropped_filters` with the reason `"not in the user's messages"`.
- **Prompt rule (the ask-back).** Use only what the user said. When something the user said is unclear, ask one short question instead of guessing. When a filter was dropped, say so in one sentence.

## Out of scope

- An env flag (the human said no).
- Vague-word lists in code, code-written questions, and "ask once" bookkeeping.
- An `ask_clarification` tool.
- Rent-vs-total logic in code.
- Changes to `mapFilterListingsArgs`, `closestQuery`, `mapListingFilters`, `TOOL_DECLARATIONS`, quick-match and the frontend.

**Known limits (accepted for a demo):**
- The model may still skip a question it should ask.
- A number the user wrote grounds any numeric field.
- Misspelt or Finnish words outside the table, and "1 km" for 1000 m, are dropped, which means no filter.

## Decisions (my calls)

1. **The guard runs in `chat.service.ts`, just before `runner.run`.** It is the only place with both the user's text and the tool args. The runner, quick-match and the closest fallback are unchanged. `closestQuery` then only relaxes filters the user gave.
2. **Grounding rules.** All matching is case-insensitive, on all user texts joined.
   - Numbers (`min_rent`, `max_rent`, `max_total`, `bedrooms_min`, `min_size_m2`, `max_commute_min`, `max_nearby_m`): the value is in `textNumbers(userText)` from `grounding.ts`. That function already reads "<600e", "600€", "600 euro" and "1 200 €".
   - `available_by`: the date itself appears, or the English month name or 3-letter abbreviation does (`jan`…`dec`), or the Finnish month stem does (`tammi`…`joulu`).
   - `city`: the value appears. `amenities`: the key appears, with `_` read as a space. `within_budget`: `budget|afford`.
   - Enum items, matched by a small synonym table. A plural `s` is allowed, and `_`, `-` and spaces are treated as the same:

     | field | value | words |
     |---|---|---|
     | housing_type | studio | studio, yksiö |
     | | private_apartment | private apartment, private flat, own apartment |
     | | shared_apartment | shared, flatshare, room in, soluasunto |
     | | family_apartment | family |
     | near | transport | bus, tram, stop, station, transport |
     | | grocery | grocery, shop, store, supermarket, kauppa |
     | | hospital | hospital, clinic |
     | | kindergarten | kindergarten, daycare, päiväkoti |
     | destination | tuni-city-centre | city centre, city center, keskusta |
     | | tuni-hervanta | hervanta |
     | | tamk-main | tamk main, main campus |
     | | tamk-mediapolis | mediapolis |

   - `sort` is not guarded, because it only orders results. `null` and unknown fields pass through unchanged, and the existing mapper already handles them.
3. **Output.** When nothing is dropped, the args object and the tool reply stay byte-identical to today. The existing test `runs tools and sends results back` relies on this. Otherwise the guard's drops are prepended to `result.dropped_filters` and `log.dropped_filters`, and the log keeps the model's original `args`. `chat.model.ts` is not touched: `ToolCallLog.dropped_filters` already exists.

## Tasks

### 1. Guard module (backend, new files only)

Files: `backend/src/modules/assistant/chat/filter-grounding.ts` (new). Test: `backend/tests/unit/assistant/filter-grounding.test.ts` (new).

Export `UNGROUNDED = "not in the user's messages"` and `groundToolArgs(name: string, args: unknown, userTexts: string[]): { args: unknown; dropped: DroppedFilter[] }`.
- Only `filter_listings` (the args) and `search` (`args.filters`) are grounded; other tools and non-object args are returned as is.
- Per-item drops (`near`, `housing_type`, `amenities`) use one entry per item, with `value` = the item.
- When nothing is dropped, `args` is the same reference that was passed in.

`REAL_ARGS` is the JSON in "Why".

Tests: (file · test name · given → expect)
- filter-grounding.test.ts · `regression: keeps only the prices of the real failing turn` · `('filter_listings', REAL_ARGS, ['list all house < 600e?'])` → `args` deep-equals `{ max_rent: 600, max_total: 600 }`. `dropped` has `UNGROUNDED` entries for near ×4, destination, bedrooms_min, available_by and housing_type ×3.
- · `drops max_commute_min the user never gave` · `{ destination: 'tuni-hervanta', max_commute_min: 1 }, ['homes in Hervanta']` → `{ destination: 'tuni-hervanta' }`, with one drop.
- · `keeps grounded args untouched` · `{ housing_type: ['studio'], destination: 'tuni-hervanta', max_rent: 500, amenities: ['sauna'], max_commute_min: 20 }, ['studio in Hervanta, rent under 500, sauna, max 20 min commute']` → the same reference, `dropped` [].
- · `tolerant enum matching` (it.each, each kept as the same reference): housing_type ['private_apartment'] with 'Private apartment > 1000 eur?'; ['shared_apartment'] with 'a shared-flat'; near ['transport'] with 'near a Tram stop'; ['grocery'] with 'close to shops'; destination 'tamk-mediapolis' with 'Mediapolis'.
- · `unknown words mean no filter` · `{ housing_type: ['studio'] }, ['studo']` → `args` `{}`, one drop, and no throw.
- · `dates need the month or the date` · available_by '2027-09-01' with 'from September' and 'syyskuussa' → kept. '2026-05-22' with 'list all house' → dropped.
- · `earlier user messages count, assistant messages do not` · `{ max_rent: 600 }, ['under 600', 'and in Hervanta']` → kept. `groundToolArgs('filter_listings', { max_rent: 700 }, ['cheaper'])` → dropped. (The assistant's "700 €" is never passed in.)
- · `grounds search filters, leaves the query` · `('search', { query: 'cheap studio', filters: { max_rent: 400, housing_type: ['studio'] } }, ['cheap studio'])` → `{ query: 'cheap studio', filters: { housing_type: ['studio'] } }`.
- · `other tools pass through` · `('get_listings', { listing_ids: ['x'] }, ['hi'])` → the same reference.

### 2. Run the guard in the chat loop (backend) — **NEEDS HUMAN APPROVAL**

File (pre-existing): `backend/src/modules/assistant/chat/chat.service.ts` (tool loop, lines 200-203). Test: `backend/tests/unit/assistant/chat.service.test.ts`.

Change:
- Once per turn, collect `userTexts` = the contents of the user messages in `turn.history`, plus `turn.text`.
- Per call, after parsing the args: `const g = groundToolArgs(name, args, userTexts)`.
- Run `runner.run(name, g.args)`.
- If `g.dropped.length`, prepend the drops to `out.result.dropped_filters` and `out.log.dropped_filters`, and set `out.log.args = args`.

Risk: live searches return more listings, because invented filters are gone. That is the fix.

Tests: (existing no-DB helpers `setup`, `fakeRepo`, `fakeChat`, `call`, `done`, `assistant`, `say`; fake runner)
- chat.service.test.ts · `regression: list all house < 600e? runs with the user's price only` · message `'list all house < 600e?'`, round 1 `filter_listings` REAL_ARGS, round 2 `say('ok.')` →
  - the runner is called with `('filter_listings', { max_rent: 600, max_total: 600 })`;
  - the tool reply content parses to an object whose `dropped_filters` fields include near, destination, bedrooms_min, available_by and housing_type;
  - stored `tool_calls[0].args` deep-equals REAL_ARGS.
- · `earlier user messages ground a follow-up` · seeded conversation C1 (U1) with messages `[user 'under 600', assistant 'Rent or total?']`, body `{ conversation_id: C1, message: 'rent' }`, args `{ max_rent: 600, bedrooms_min: 1 }` → the runner gets `{ max_rent: 600 }`.
- · `grounded args reach the tool unchanged` · message `'studio in Hervanta'`, args `{ housing_type: ['studio'], destination: 'tuni-hervanta' }`, results `{ filter_listings: { total: 1, results: [] } }` →
  - the runner gets the same args;
  - the tool reply === `JSON.stringify({ total: 1, results: [] })`;
  - the stored log === `{ name: 'filter_listings', args }`.

### 3. Prompt rule (backend) — **NEEDS HUMAN APPROVAL**

File (pre-existing): `backend/src/modules/assistant/chat/chat.prompt.ts`. Test: `backend/tests/unit/assistant/chat.prompt.test.ts`.

Add these lines after line 4. Keep the other lines as they are:
- `- Use only values the user said in this conversation; never invent a filter value.`
- `- If something the user said is unclear (for example an amount that could be rent or total cost, "cheap", or "near the campus" without which campus), ask one short question instead of calling a tool with a guess.`
- `- If "dropped_filters" lists filters, they were not applied: say so in one sentence and never say a listing matches them.`

Risk: the prompt changes for every live turn. The existing prompt tests still pass.

Tests:
- chat.prompt.test.ts · `forbids invented values` · SYSTEM_PROMPT → contains `never invent a filter value`.
- · `asks one question when unclear` · → contains `ask one short question instead of calling a tool with a guess`.
- · `reports dropped filters` · → contains `"dropped_filters" lists filters, they were not applied`.
