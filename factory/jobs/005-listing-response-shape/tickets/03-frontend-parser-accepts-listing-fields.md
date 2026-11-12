# 03: Frontend parser accepts the new listing fields
**Blocked by:** none
**ACs:** AC6, AC8 (frontend part)
**Files:**
- modify `frontend/src/lib/housing.test.ts` (created by job 003)
**Done when:**
- [ ] `readOptions` returns an option carrying lifecycle `status` + `owner` + the other new keys unchanged
- [ ] no change to `frontend/src/lib/housing.ts` or any other non-test frontend file
- [ ] `npm run lint`, `npm run test:run`, `npm run build` pass in `frontend/`

**Goal:** show that additive §5 fields, in particular a lifecycle `status` next to `budget_status`, don't break the
v1 parser (grill Settled 8).

**Interfaces:**
- Consumes: the wire shape from ticket 01. `readOptions` in `frontend/src/lib/housing.ts` is unchanged.

Run `npm ci` in `frontend/` first if `node_modules` is missing.

- [ ] **Step 1: Add the test**

In `frontend/src/lib/housing.test.ts`, reuse the existing valid `option` fixture (the one with `budget_status: "within"`):
```ts
it("accepts the listing lifecycle and owner fields", () => {
  const listing = {
    ...option,
    status: "published",
    owner: { id: "u1", name: "Aino", avatar_url: null, listing_count: 1 },
    deposit: 650,
    available_from: "2027-01-01",
    published_at: "2026-01-03T00:00:00.000Z",
    created_at: "2026-01-02T03:04:05.000Z",
    updated_at: "2026-01-02T03:04:05.000Z",
  };
  expect(readOptions({ options: [listing] })).toEqual([listing]);
});
```
Keep job 003's "rejects the legacy status field" test as it is.

- [ ] **Step 2: Run it**

Run (in `frontend/`): `npx vitest run src/lib/housing.test.ts`
Expected: PASS without any source change. This is a characterization test. If it fails, the parser rejects the new
keys: stop and report, don't loosen the parser beyond ignoring unknown keys.

- [ ] **Step 3: Full check**

Run (in `frontend/`): `npm run lint && npm run test:run && npm run build` → all exit 0.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/lib/housing.test.ts
git commit -m "test: frontend parser accepts listing lifecycle and owner fields"
```
