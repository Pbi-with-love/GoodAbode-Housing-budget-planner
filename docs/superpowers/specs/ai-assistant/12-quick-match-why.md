# 12 — Quick match "why": price rank and no "missing data" sentences

Side: backend. Size: tiny. Touches only `src/modules/assistant/quick-match/`.

## Why (smoke after spec 11)
Wish "cheap room" → both `why` = "Shared apartment fits a room search, and no price is supplied to compare affordability."
The rerank input has no price (on purpose: `why` must not contain numbers), so the model talks about missing data.
A prompt rule (spec 11) did not stop it. Give it a number-free price signal, and drop such sentences in code.

## Tasks
1. **`price_rank`** (`quick-match.service.ts`, rerank input only): each listing sent to the rerank call gets
   `price_rank`: 1 for the lowest `total(item)` among the items sent, 2 for the next, … (ties: same order as `items`,
   i.e. the existing sort). Nothing else in the rerank input changes; the response items are unchanged.
2. **Prompt** (`quick-match.prompt.ts`): append to `RERANK_PROMPT`:
   `price_rank 1 is the cheapest listing here; describe cost only as cheapest, cheaper or pricier, never as an amount.`
3. **`cleanWhy`** (`quick-match.model.ts`): also drop any sentence matching
   `/\b(no|not|without)\b[^.!?]*\b(supplied|provided|given|available|listed|mentioned)\b/i`
   (sentences about missing data). If nothing is left, return `null` as today.

## Tests (write first, commit before the implementation)
- `quick-match.model.test.ts`:
  - `cleanWhy('Shared apartment fits a room search, and no price is supplied to compare affordability.')` → `null`.
  - `cleanWhy('Cheapest of these rooms. Size is not provided.')` → `'Cheapest of these rooms.'`.
  - `cleanWhy('Cheapest shared room, right by the campus.')` unchanged; existing digit rule still works.
  - `RERANK_PROMPT` matches `/price_rank 1 is the cheapest/`.
- `quick-match.service.test.ts`: with wishes and three items whose totals are 700, 585 and 670, the rerank call's
  `user` JSON gives the 585 listing `price_rank` 1, the 670 listing 2 and the 700 listing 3 (match by id, not by
  position); the response items have no `price_rank` key.

## Out of scope
Parse prompt; scoring; closest; chat.
