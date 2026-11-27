# 13 — Drop a "Sources:" line the chat model writes itself

Side: backend. Size: small. Touches only assistant code (`src/modules/assistant/chat/grounding.ts`), no production module.

## Why (real smoke, 2026-11-27, gpt-6-luna)
In a follow-up turn the answer ended with
`Sources: [1] Hervanta Demo Shared Home; [2] K-Citymarket Hervanta; …`. `ChatService` appends `Sources: …` to earlier
assistant messages in the history it sends, and the model copies that format. The `sources` SSE event already lists
the sources, so the UI would show them twice. The history format stays (it tells the model what [n] meant); the
echo is removed in code.

## Task
`GroundedText.check` (`grounding.ts`): a sentence that matches `/^\s*(?:\*\*)?sources?\s*:/i` is dropped **silently**:
it returns `''` and does **not** increase `dropped` (so no "Some details were removed" note). Every other sentence is
checked as today. No change to `chat.service.ts`, the history format, the prompt or the SSE events.

## Tests (write first, commit before the implementation) — `tests/unit/assistant/grounding.test.ts`
- push `'Cheapest is Hervanta. [1]\n\n'` then `'Sources: [1] Hervanta Demo Shared Home; [2] K-Citymarket Hervanta.'`, then
  `end()` (sources table has refs 1 and 2) → output is `'Cheapest is Hervanta. [1]\n\n'`, `dropped === 0`, no NOTE.
- `'**Sources:** [1] A.'` and `'sources: [1] A.'` are dropped the same way.
- A sentence that only contains the word later (`'These sources: are estimates.'` is not at the start → kept;
  `'Open sources say rent is fair.'` → kept).
- Existing grounding tests keep passing unchanged.

## Out of scope
Frontend; the history `Sources:` suffix; the prompt.
