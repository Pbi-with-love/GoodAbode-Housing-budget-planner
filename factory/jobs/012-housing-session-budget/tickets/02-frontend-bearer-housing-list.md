# 02: Frontend — housing list sends the session token, not user_id
**Blocked by:** 01
**ACs:** AC7 (frontend half), AC8, AC9, AC11 (frontend)
**Files:**
- Modify: `frontend/src/services/housingService.ts` (`listHousingOptions`)
- Modify: `frontend/src/services/housingService.test.ts`
- Modify: `frontend/src/pages/ExplorePage.tsx` (lines ~38, 86, 114, 121)
- Modify: `frontend/src/pages/ExplorePage.test.tsx` (assertions at ~220 and ~295)
**Done when:**
- [ ] AC8/AC9 tests were seen failing, now pass
- [ ] `rg -n "user_id" frontend/src/services/housingService.ts` prints nothing
- [ ] `npm run lint`, `npm run test:run`, `npm run build` pass in `frontend/`

**Interfaces:**
- Consumes: `authenticatedFetch(session: AuthSession, input, init?)` from `frontend/src/services/authService.ts`;
  backend from ticket 01 reads the bearer token on `GET /api/housing-option`.
- Produces: `listHousingOptions(session?: AuthSession | null): Promise<HousingOption[]>`. HomePage/HousingPage keep
  calling it with no argument.

### Task 1: Service
- [ ] **Step 1: Failing tests** in `housingService.test.ts`:
  - `sends the bearer token instead of user_id`: `listHousingOptions({ access_token: 'tok', token_type: 'Bearer', user, expires_at })`
    ⇒ `fetchMock.mock.calls[0][0] === '/api/housing-option'`, `new Headers(fetchMock.mock.calls[0][1].headers).get('Authorization') === 'Bearer tok'`.
  - keep the anonymous test: `listHousingOptions()` ⇒ `fetchMock` called with `'/api/housing-option'` and no
    Authorization header. Delete the old `?user_id=student-id` expectation.
- [ ] **Step 2:** `npx vitest run src/services/housingService.test.ts` → FAIL.
- [ ] **Step 3:** session → `authenticatedFetch(session, HOUSING_API)`, else `fetch(HOUSING_API)`; remove the line-64
  comment.
- [ ] **Step 4:** run → PASS.

### Task 2: ExplorePage
- [ ] **Step 1:** In `ExplorePage.test.tsx` change `toHaveBeenCalledWith("user-1")` to the mocked session object and
  `toHaveBeenLastCalledWith(undefined)` to `null`. Run → FAIL.
- [ ] **Step 2:** Pass `session` in both `listHousingOptions` calls; effect deps `[session]`; drop `userId` if now
  unused.
- [ ] **Step 3:** `npm run lint && npm run test:run && npm run build` → all pass.
- [ ] **Step 4:** `git commit -m "feat: load housing with the session token instead of user_id"`
