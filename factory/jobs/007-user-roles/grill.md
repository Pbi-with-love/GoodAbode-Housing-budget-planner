# Grill — 007-user-roles

## Settled
- Which roles can register? -> `tenant` or `landlord`, default `tenant`; `admin` never. -> API-PLAN-02 §4 lines 59, 95.
- Where does GET /api/session get the role? -> `req.user`, which comes from the DB lookup on every request (no Redis cache). -> job 004 spec/build; API-PLAN-02 §3 line 53.
- Does the DB have the column? -> Yes: main migration `0003_user_roles_listing_lifecycle.sql` adds `users.role` (default `tenant`, CHECK incl. `admin`). No new migration here. -> job brief.
- Error style? -> `AppError.badRequest` with the first Zod message, validation in the service. -> repo.md.

## Assumed
- An invalid `role` (`admin`, `""`, `null`, a number, `"Landlord"`) returns 400 `Role must be tenant or landlord.` It is never silently downgraded to tenant. Missing or `undefined` role means tenant.
- Role is exact lowercase; no trimming or case folding.
- `login` also returns `role` in `user`, so the AuthSession is consistent with GET /api/session.
- `PATCH` name response (`updateName`) also returns `role`, because `User` now has it.
- `phone` and `avatar_url` stay out of `User` until P2-10.
- Frontend types are untouched; the extra JSON field is ignored by the current UI.

## Alternatives considered
- Optional `role` default in the Zod schema (`.default('tenant')`): rejected, an explicit `undefined` check in the schema is the same thing; use `.optional()` and default in the service/insert.
- Let the DB default fill the role when omitted: rejected, an explicit value is easier to assert in a unit test.
- Silently coerce unknown roles to tenant: rejected, hides client bugs and would make `admin` attempts look successful.
- Separate user/role module: rejected, YAGNI.

## Open
None. The §9 question "can a tenant self-upgrade to landlord?" only concerns a later endpoint (P2-11 or an upgrade endpoint). It does not change this job's acceptance criteria, because registering as landlord is already in §4.
