# 03: Run the expired-session cleanup daily
**Blocked by:** 02
**ACs:** AC6, AC8
**Files:** create `backend/src/modules/auth/session-cleanup.ts` and `backend/tests/unit/auth/session-cleanup.test.ts`;
modify `backend/src/modules/auth/index.ts` and `backend/src/server.ts`
**Done when:**
- [ ] The three tests below pass
- [ ] From the repo root, `rg -n '\bstartSessionCleanup\(authService\)' backend/src/server.ts` prints exactly one line
- [ ] `cd backend && npx vitest run && npm run build` exit 0

**Spec:** `factory/jobs/004-session-lifecycle/spec.md`.

**Global constraints:** No new dependency (no cron library). There's no interval option: the interval is fixed at 24 h.

**Review focus:**
- If the DB is down at startup, the first run rejects. That must be logged, not left as an unhandled rejection, and it
  must not crash the process.
- The timer must not keep the process alive, so tests and shutdown aren't blocked.

**Interfaces:**
- Consumes from 02: `AuthService.cleanupExpiredSessions(): Promise<number>`.
- Produces: `startSessionCleanup(authService: Pick<AuthService, 'cleanupExpiredSessions'>): NodeJS.Timeout`, exported
  from `session-cleanup.ts` and re-exported from `modules/auth/index.ts`.

## Task 1: Scheduler and wiring

- [ ] **Step 1: Write the failing tests** in `session-cleanup.test.ts`. Use `vi.useFakeTimers()` in `beforeEach`, and
  `vi.useRealTimers()` plus `vi.restoreAllMocks()` in `afterEach`. Set `const DAY = 24 * 60 * 60 * 1000`.
  Call `clearInterval(timer)` at the end of each test.
  - `runs once at startup and then every 24 hours`: right after the call, `cleanupExpiredSessions` has been called 1
    time. After `await vi.advanceTimersByTimeAsync(DAY - 1)` it is still 1. After `advanceTimersByTimeAsync(1)` it is 2.
  - `logs a failed run and keeps the schedule`: spy on `console.error` with a no-op implementation. The first call
    rejects with `new Error('db down')` and later calls resolve `0`. After `advanceTimersByTimeAsync(0)`, expect
    `console.error` to have been called with `('Session cleanup failed:', expect.any(Error))`. After
    `advanceTimersByTimeAsync(DAY)`, there have been 2 calls.
  - `does not keep the process alive`: `expect(timer.hasRef()).toBe(false)`.
- [ ] **Step 2: Run and confirm they fail.** Run `cd backend && npx vitest run tests/unit/auth/session-cleanup.test.ts`.
  Expected: FAIL, because the module isn't found.
- [ ] **Step 3: Implement** `startSessionCleanup`. A local `run` calls `cleanupExpiredSessions()` and `.catch`es by
  logging `'Session cleanup failed:'` and the error. Call `run` once, then return `setInterval(run, DAY).unref()`.
  Re-export it from `index.ts`. In `server.ts`, import `authService` from `./app.js` (it is already exported) and
  `startSessionCleanup` from `./modules/auth/index.js`. Call `startSessionCleanup(authService);` right after
  `console.log('PostgreSQL connected')`.
- [ ] **Step 4: Verify.** Run `npx vitest run && npm run build`, then the `rg` from the Done-when list. Expected:
  everything passes and `rg` prints 1 line.
- [ ] **Step 5: Commit.** `git commit -m "feat: delete expired sessions daily"`
