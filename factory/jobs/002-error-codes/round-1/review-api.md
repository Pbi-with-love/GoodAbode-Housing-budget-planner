VERDICT: PASS

## Required
None. All AppError responses now return `{ error, code }` with the default codes the spec lists. The two error-handler bodies are coded (`invalid_json`, `internal_error`). `forbidden` is added with 403. The OpenAPI `Error` schema gains a required `code`, and every endpoint already references it. No route writes an error body by hand, so none is left without a code. `error` text is unchanged, so `frontend/src/lib/housing.ts` is not broken. No field is renamed or removed.

## Optional
- The spec's AC6 and AC4 are covered by the new integration tests. I did not run the tests.

Skills: none (independent review)
