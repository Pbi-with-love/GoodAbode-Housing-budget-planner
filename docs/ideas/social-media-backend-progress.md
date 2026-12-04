# Social media backend implementation progress

## State at handoff

- Checkout: `/Users/camlynh/Documents/Anh_Tai/Software_Project/sp-hephaestus`, branch `feature/social-media-backend`.
- Starting commit `1efa846`; red-test commit `b7c91d7` adds OpenAPI coverage for all 23 community operations and HTTP tests for listing-only inquiries and error codes.
- No production implementation has been made. The tests are an initial contract subset, not comprehensive coverage of the approved specification.
- The pre-existing modification to `frontend/package-lock.json` is unrelated and must not be staged or committed.

## Verification

From `backend`, `npx vitest run tests/unit/openapi/social.openapi.test.ts tests/unit/messaging/messaging.routes.test.ts` produced 26 expected failures and 17 passes: the 23 community operations are absent from OpenAPI and the three listing-only inquiry scenarios fail. Output was captured in `/tmp/social-red-test.log` during this session. No disposable integration services, realtime tests, build, or full Vitest suite have been run.

## Remaining work and resume instructions

Read `docs/ideas/social-media-backend.md` and section 10 of `docs/API-PLAN-02.md`; use CodeGraph first when locating code. Expand the red tests to exercise the full HTTP contract, concurrent membership/ownership transactions, cursor precision and ties, authorization, deletion, listing ownership races, socket security, fan-out and outage recovery before implementing the feature. Implement all 23 routes and the listing inquiry change with the specified transactional locks, then Socket.IO, Redis adapter, bounded session and resource controls, post-commit invalidations, OpenAPI and nginx/Vite proxy wiring. Only add caching if its lifetime, authorization, invalidation including deletion, and Redis outage fallback are safe and tested. Run the required isolated PostgreSQL and Redis integration/realtime failure checks, proxy upgrade smoke test, build and Vitest, and report commits and evidence for independent Astra review. Do not push, merge, or touch a shared database.
