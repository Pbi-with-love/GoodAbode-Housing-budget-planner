VERDICT: PASS

## Required
None.

## Optional
1. `amenities.service.ts` update: the `key` check only runs when the body has a `key` property. Zod strips other unknown keys silently, which is harmless here.
2. `PATCH` does a read-then-write (`get`, then `update`), so two concurrent patches can overwrite each other's merged fields. This is not a security issue.

## Checked
- POST, PATCH and DELETE sit behind `authenticate` and `requireRole('admin')`. The role comes from `req.user`, which is set by the existing auth middleware and its session lookup. `GET` stays public, and the catalogue holds no personal data.
- Bodies are validated with Zod: `key` is regex-limited, lengths are capped and `category` is an enum. The `id` param is checked as a UUID, and a bad id returns 404.
- All SQL uses postgres.js tagged templates, with no concatenation.
- Delete runs in a transaction with `FOR UPDATE` and an in-use check, so a concurrent link cannot be cascaded away.
- Error messages are generic. Raw DB errors are rethrown to the central error handler, which already exists.
- No new dependencies, secrets or frontend changes.

Skills: none (independent review)
