# 02: OpenAPI Error schema gains `code`
**Blocked by:** 01
**ACs:** AC7, AC8
**Files:**
- modify `backend/src/openapi.ts:165-170`
- create `backend/tests/unit/openapi.test.ts`

**Done when:**
- [ ] The `Error` component schema has a required `code: string` next to `error`.
- [ ] Inside `backend/`: `npm run build` and `npx vitest run` pass.

**Interfaces:**
- Consumes: the wire shape from 01, `{ error: string, code: string }`.
- Produces: nothing new. `ErrorSchema` keeps its name and registration (`'Error'`), so every existing response reference stays valid.

### Steps
- [ ] **1. Failing test**: `tests/unit/openapi.test.ts`
  - Import `openApiDocument` from `../../src/openapi.js`.
  - Read `const schema = openApiDocument.components!.schemas!.Error as { properties: Record<string, { type: string }>; required: string[] }`.
  - `schema.properties.code` toEqual `{ type: 'string' }`; `schema.properties.error` toEqual `{ type: 'string' }`; `schema.required` toEqual `expect.arrayContaining(['error', 'code'])`.
- [ ] **2. Run** `npx vitest run tests/unit/openapi.test.ts`. Expected: FAIL, because `code` is undefined.
- [ ] **3. Implement**: add `code: z.string()` to the `ErrorSchema` object in `openapi.ts`.
- [ ] **4. Run** `npm run build && npx vitest run` in `backend/`. Expected: all pass.
- [ ] **5. Commit**: `docs: document error code in OpenAPI Error schema`
