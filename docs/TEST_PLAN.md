# GoodAbode test plan

GoodCode · 16 December 2026 · Application revision `de41e49`

## 1. Objectives

Can a student tell which homes fit a monthly budget and why? Can tenants browse without changing somebody else’s listing? Can two people exchange messages without exposing them to a third account? These are the first questions we check before a demo.

## 2. Scope

We cover authentication, account settings, affordability, search, maps, collections, listing management, messaging, community and the assistant. The tests do not establish that a home is vacant, a provider is always available or an estimated trip matches live traffic. We have no production load-test result.

## 3. Strategy and release criteria

Test calculations and permissions in isolation first. Exercise HTTP routes and database operations next. Finally check the running application through nginx with separate accounts. Stop release if a user can see private data belonging to another account, change another landlord’s listing, lose saved data or get an incorrect monthly total. Record the affected revision and repeat the original steps after a fix.

## 4. Environment and commands

Use Node.js 22 and npm. From the repository root, run the same checks as [GitLab CI](../.gitlab-ci.yml), with Vitest in single-run mode.

```sh
(cd backend && npm ci && npm run build && npm test -- --run)
(cd frontend && npm ci && npm run lint && npm run test:run && npm run build)
```

For browser checks, follow [local setup](../README.md#run-locally-with-docker-compose). Use a test tenant, a second tenant, a landlord and an authorised admin account. Create a disposable listing and group. Leave shared sample homes unchanged.

## 5. Tools and interpreting failures

| Check | What to inspect first |
| --- | --- |
| ESLint or TypeScript build | Read the first reported file and line. Compare API types with the current response. |
| Vitest unit assertion | Compare input, expected and received values. Check euro rounding and boundary conditions before changing a fixture. |
| React Testing Library and jsdom | Check the accessible name, mocked session and loading state. Use a real browser for layout and map rendering. |
| Supertest route | Check the response status and body. A 401 usually indicates a missing session, a 403 insufficient access. |
| PostgreSQL integration | Check the specific test URL, schema privileges and migration error. Skipped tests give no result for that feature. |
| Browser receives a 502 | Check Compose service status, then backend logs and the nginx upstream. Check `/api/health` separately. |

## 6. Unit and component tests

- [Housing model](../backend/tests/unit/housing/housing.model.test.ts) checks totals and budget status. [Budget schema](../backend/tests/unit/budget/budget.schema.test.ts) checks valid amounts and rejection rules.
- [Budget page](../frontend/src/pages/BudgetPage.test.tsx) covers the peer request. With totals of €585, €780, €800, €801, €955 and €1,485, saving €800 should show **3 of 6**. The suite also distinguishes a failed request from zero matches.
- [Explore](../frontend/src/pages/ExplorePage.test.tsx), [Messages](../frontend/src/pages/MessagesPage.test.tsx) and [Assistant](../frontend/src/pages/AssistantPage.test.tsx) exercise user actions with controlled responses.

To isolate a failure, run `npx vitest run src/pages/BudgetPage.test.tsx` in `frontend/` or `npx vitest run tests/unit/housing/housing.model.test.ts` in `backend/`.

## 7. Integration tests

[Destination routes](../backend/tests/integration/destination.routes.test.ts) exercise Express and its handlers through Supertest without a live database. [Private messaging](../backend/tests/integration/private-messaging.test.ts) exercises migrations, repository and service against PostgreSQL.

For the database suites, set `TEST_DB` in your shell to a **disposable** PostgreSQL database URL with permission to create schemas. Never point these tests at the course database. From `backend/` run:

```sh
export MESSAGING_TEST_DATABASE_URL="${TEST_DB:?Set TEST_DB first}"
export SOCIAL_TEST_DATABASE_URL="$TEST_DB"
export LISTINGS_BROWSE_TEST_DATABASE_URL="$TEST_DB"
export LISTING_STATS_TEST_DATABASE_URL="$TEST_DB"
npm test -- --run
```

Install `redis-server` on PATH for the real Redis tests. The [social release check](ideas/social-release-checks.md) has its own command for a two-server test with PostgreSQL 17, Redis and nginx. It checks cross-process delivery, reconnects and access restrictions. Run that separately with `SOCIAL_RELEASE_TEST=1`. A default CI run does not cover every integration scenario.

## 8. Manual checks

| ID | Steps | Expected result |
| --- | --- | --- |
| M1 | Register, log in, change password, sign out and try the old and new passwords. | Only the new password works. Another user does not inherit the previous session. |
| M2 | Save €800, refresh, submit zero, then try a temporary €600 filter. | Zero is rejected. Settings still shows €800. A €780 home leaves €20. The filter changes only the results. |
| M3 | Compare two homes, add a third, change the filter and close with Escape. Repeat at 390 px. | Selections survive filtering. The three totals remain reachable. Closing returns to browsing. |
| M4 | Save a home to a collection, reload and sign in as another user. | The original collection persists privately. |
| M5 | Create a landlord draft. Try publishing before and after adding a photo. Inspect as a tenant, mark rented as owner, then archive. | A photo is required. Only the published home appears in public search. The tenant cannot manage it. |
| M6 | Search for a destination and nearby transport. Select a different home. | The selected marker and destination remain visible. Distances and the route reflect the new start or show an unavailable state. |
| M7 | Send a message between accounts, check unread state, reply and cancel removal before confirming. | The badge clears on reading. Cancelling preserves history. Removal affects only the caller’s inbox. |
| M8 | Create a community group and post, comment from a second account and react. Reload. | Membership rules apply and the post, comment and reaction persist. |
| M9 | Ask for homes under €600, inspect cited listings and reopen the conversation. | Returned matches respect the strict limit. Sources open. If chat is disabled, verify the status response. |

## 9. Regression results

On 16 December we used a clean copy of `de41e49` with Node 22.22.2, locked dependencies and no team environment files.

| Local check | Result |
| --- | --- |
| Frontend | 542 tests passed in 59 files. Lint and production build passed. Vite warned about large chunks, including MapLibre. |
| Backend | 1,433 passed and 99 skipped. TypeScript build passed. |
| Skips | 94 database-dependent tests, 3 release tests and 2 tests requiring a real Redis server. |

These results cover the local run only. Repeat M2 and M3 after changes to price calculations, M5 after permission changes and M7–M8 after socket or proxy changes.

## 10. Defect tracking

Use the [GitLab issue list](https://gitlab.tamk.cloud/courses/software-project-5g00ft06/3006/sp-hephaestus/-/issues) for ownership and closure. The links below search by topic where individual issue numbers were unavailable. For each new finding attach the steps, environment, expected and actual behaviour, and a labelled screenshot. Apply the `bug` label and record the retest before closing.

| Finding | Evidence and follow-up |
| --- | --- |
| [Zero accepted as a budget](https://gitlab.tamk.cloud/courses/software-project-5g00ft06/3006/sp-hephaestus/-/issues?search=budget) | A peer saved €0 and saw all homes over budget. Current schema and UI reject zero. Repeat M2 on the VM. |
| [Shared housing and location controls](https://gitlab.tamk.cloud/courses/software-project-5g00ft06/3006/sp-hephaestus/-/issues?search=permission) | A tenant saw actions the server refused. Retest navigation and direct access with a tenant. Test personal listing creation separately if the team adds it. |
| [Mobile comparison](https://gitlab.tamk.cloud/courses/software-project-5g00ft06/3006/sp-hephaestus/-/issues?search=comparison) | At 320 and 390 px the second total needed a sideways swipe and selected names were shortened. Repeat M3 with long names. |
| Exact budget match | [Settings](../frontend/src/components/BudgetSettings.tsx) counts €800 against €800 as fitting. [Backend summary](../backend/src/modules/housing/housing.model.ts) uses a strict less-than check. Agree on one rule and exercise both paths with the same fixture. |

## 11. Manual test execution log

The sprint review dates below come from the Scrum deliverables. A review alone does not establish a deployed test result. Where a separate test record exists, the date and environment are listed explicitly.

| Sprint | Review | Test evidence available |
| --- | --- | --- |
| 1 | 4 Oct | Review covered budget entry and totals. No separate VM result recorded. |
| 2 | 26 Oct | Review covered persistence and Docker. No separate VM result recorded. |
| 3 | 8 Nov | 3 Nov, separate VM instance on port 8081. Health, distances and temporary housing CRUD passed after correcting a UUID array cast. [Verification notes](CODE_REVIEW_BACKEND.md) |
| 4 | 22 Nov | 15 Nov, automated Chrome check on the course VM. Hervanta returned two homes. Both totals were visible on desktop. Phone widths required horizontal scrolling. |
| 5 | 6 Dec | Peer feedback informed the budget preview. No separate deployed demo result recorded. |
| 6 | 16 Dec | Review marked integrated testing and demonstration complete. A separate check on 16 Dec returned HTTP 200 for both the homepage and `/api/health` on `http://172.16.7.124:8080`. This checks reachability only. |

For a new run, record the date, tester, deployed URL and revision, check IDs, observed result and issue links. Keep individual exploratory reports and screenshots with the Moodle submissions.
