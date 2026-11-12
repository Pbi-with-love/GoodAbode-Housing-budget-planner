VERDICT: PASS

## Required
None.

## Optional
None.

Checked (diff `main...HEAD`, 2 commits, 7 files):
- Auth and sessions: no change to `authenticate.ts`, `AuthService`, the Redis session cache or any route. `AppError.forbidden` is added but not used, as the spec says. Nothing reads the user from query or body.
- Data leaks: `code` comes only from server-side string literals (factory defaults or later explicit arguments), never from user input or `err` fields. The 500 path (`backend/src/middleware/error-handler.ts:26-27`) still logs the error to the console and returns a fixed body, so no stack or DB message reaches the client. The invalid-JSON body is fixed and does not echo `err.body`.
- `toJSON()` (`backend/src/shared/errors.ts:35-37`) returns only `message` and `code`. It exposes no `stack`, `name` or `statusCode`. The only consumer is `error-handler.ts:11`, and `location.service.ts:48` just rethrows.
- Validation and SQL: none touched. Uploads, frontend and XSS: not in the diff.
- Secrets and deps: no `.env`, no `package.json`/lockfile change, no credentials in the new tests.

CodeGraph: not used. The diff touches no auth or permission code, so there were no callers to trace. The one `AppError` consumer was found with grep in the worktree.

Skills: none (independent review)
