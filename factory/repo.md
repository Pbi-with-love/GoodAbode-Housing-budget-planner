# Repo facts (read by every factory agent)

Monorepo for a student-housing budget app in Tampere. Two packages, both TypeScript ESM, Node 22.

## backend/ — Express 5 API
- Stack: Express 5, postgres.js (raw SQL tagged templates), Redis (best-effort cache), Zod, argon2, zod-to-openapi.
- Layout: one folder per feature in `src/modules/<name>/` with
  `<name>.routes.ts → .controller.ts → .service.ts → .repository.ts`, plus `.schema.ts` (Zod),
  `.model.ts` (types + pure helpers), `index.ts` (barrel). Dependencies are wired by hand in `src/app.ts`.
- Errors: throw `AppError.badRequest|unauthorized|notFound|conflict|internal` (`src/shared/errors.ts`);
  Express 5 forwards async throws to `src/middleware/error-handler.ts`. No try/catch in controllers.
- Validation: `Schema.safeParse(body)` in the service; first Zod error message → `AppError.badRequest`.
- Auth: `createAuthMiddleware` (`src/middleware/authenticate.ts`) sets `req.user`; ownership always from `req.user`, never from query/body.
- Redis calls are wrapped in try/catch so a Redis outage falls back to the DB.
- Migrations: `backend/migrations/NNNN_name.sql`, applied by hand with psql. The database is a live Supabase instance: **never run migrations or write SQL against it**.
- Tests: `backend/tests/unit/<module>/*.test.ts` (vitest, repositories mocked), `tests/integration/` (supertest).
- Commands (run inside `backend/`): `npm run build` (tsc) and `npx vitest run`.

## frontend/ — React 19 + Vite
- Stack: React 19, react-router 7, Leaflet, no UI library. Tests: vitest + Testing Library + jsdom.
- Layout: `src/pages/<Name>Page.tsx` with co-located `.css` and `.test.tsx`; shared UI in `src/components/`;
  API helpers and types in `src/lib/`; auth in `src/auth/`.
- Styling: plain CSS with the tokens in `src/index.css` (`--text`, `--bg`, `--panel`, `--border`, `--accent`,
  `--ok`, `--danger`), light and dark via `prefers-color-scheme`. Reuse tokens; don't hard-code colours.
- Commands (run inside `frontend/`): `npm run lint`, `npm run test:run`, `npm run build`.

## Both
- CI (`.gitlab-ci.yml`) runs exactly the commands above; a change is done only when they pass for every package it touches.
- A fresh git worktree has no `node_modules`: run `npm ci` in each package you touch before testing.
- Commits: conventional style — `feat: …`, `fix: …`, `refactor: …`, `test: …`, `docs: …`, `chore: …`.
- Upcoming API work is planned in `docs/API-PLAN-02.md`; the database shape is in `docs/database/schema.md`.
- Never commit `.env` files or secrets. Don't add a dependency for something a few lines can do.

## How every factory agent works (token rules)

**CodeGraph first.** Before Grep/Read on code, call `mcp__codegraph__codegraph_explore` with the symbol or file names
(or a short question). Its output is verbatim, line-numbered source plus callers and blast radius: treat it as already
read and don't re-open those files. Read directly only what it doesn't index: Markdown, CSS, SQL, JSON, config.
- The index is of the **main checkout** (`ROOT`), not your job worktree. Use it to find code, callers and tests. After
  the builder has changed a file, read that file from the **worktree** path (`<worktree>/<same relative path>`), and
  edit only worktree paths.
- If the tool is missing or errors, write `CodeGraph: unavailable` in your output file and fall back to Grep/Read.

**Ponytail-style output.** Short sentences, no preamble, no restating the spec. Every finding names `file:line` and a
concrete case ("this input → this wrong result"); no case, no finding. No scope creep: flag work outside the spec,
don't add it.

**Skills.** Load only the skills your own agent file names, with the Skill tool, at the step that needs them. Start
your output file's footer with a `Skills:` line saying what you loaded, e.g.
`Skills: superpowers:test-driven-development ✅ · ponytail:ponytail ✅`. If a skill fails to load or is not
model-invocable, write `<name> ❌ unavailable (<reason>)` and say what you did instead. Never claim a skill you didn't load:
reading a SKILL.md file is not loading it. Don't load Matt Pocock skills (`mattpocock-skills:*`) in this factory.
When a skill conflicts with the factory, the factory decides file ownership, output paths and format, branches,
review independence and state transitions; the skill's development and verification method stays intact.

## Working on docs/API-PLAN-02.md

Jobs that implement part of the v2 plan cite the section (e.g. "§4 Users and permissions") in the spec. Known
mismatches between the plan and the current code, which the spec must settle and reviewers must check:
- `summarize()` in `housing.model.ts` spreads the option and then sets budget `status`. Once listings get a lifecycle
  `status`, one overwrites the other: rename to `budget_status` in backend, `openapi.ts`, frontend `src/lib/` and tests together.
- `AuthService.authenticate` caches the session user in Redis for 15 min (`session:<hash>`), so role changes, locks and
  "delete all sessions" don't take effect immediately. Any role or session job must handle that cache.
- The current `authenticate` middleware returns 401 without a token; "anonymous allowed" endpoints need a separate
  optional-auth middleware.
- `GET /api/distance?housing_id=` calls `housingService.get()` with no visibility check (it would leak drafts).
- `locations` has no owner column: standalone location writes can't be owner-checked.
- Commute is computed in JS (haversine), so `max_commute_min` / `sort=commute` can't run inside a SQL `LIMIT/OFFSET`.
- Migration `0003` is uncommitted and renames `housing_images.image_url`, which the current repository still selects.
  Never run migrations; a job that needs schema changes ships a new `.sql` file and the approver escalates it.
