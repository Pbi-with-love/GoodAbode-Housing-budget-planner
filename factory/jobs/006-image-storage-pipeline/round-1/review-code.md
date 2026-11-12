VERDICT: PASS

CodeGraph: unavailable

## Commands
(all in the worktree, inside `backend/`, after `npm ci`)
- `npm ci` → exit 0
- `npm run build` → tsc clean
- `npx vitest run` → 28 files, 245 passed
- AC10 `rg -n '\bmedia/(index|media\.\w+)\.js\b' backend/src -g '!**/modules/media/**'` → no output
- AC10 `rg -n '\b(multer|file-type)\b' backend/package.json backend/src` → no output
- AC11 lockfile musl check (node -e) → exit 0
- `git diff main...HEAD -- backend/package.json` → only `+ "sharp": "^0.35.5"`
- Diff touches only backend files in the spec's allowed list (no housing/auth/openapi/app.ts edits).

## Acceptance criteria
- AC1 ✅ `tests/unit/config.test.ts` defaults + set values; `.env.example` has both lines
- AC2 ✅ `media.storage.test.ts` "writes bytes under the root…", "deletes a file and ignores a missing one"
- AC3 ✅ `media.storage.test.ts` "builds public URLs with or without a trailing slash"
- AC4 ✅ `media.storage.test.ts` `it.each` of all 13 keys (put/delete/publicUrl) + "never writes outside the root"
- AC5 ✅ `tests/unit/shared/errors.test.ts` new table rows + explicit-code test
- AC6 ✅ `media.image.test.ts` "makes 3 WebP sizes from a wide %s" and "never enlarges small images"
- AC7 ✅ "auto-rotates and strips EXIF" (input orientation asserted as 6 first, so the test fails without `.rotate()`)
- AC8 ✅ "rejects files over 10 MiB…" and "rejects images over 50 megapixels" (7100x7100)
- AC9 ✅ the `it.each` of GIF, SVG, text, empty, HEIC header only, truncated JPEG
- AC10 ✅ both rg commands empty
- AC11 ✅ lockfile check exit 0; sharp is the only dependency added
- AC12 ✅ build and vitest pass

## Required
None.

## Optional
- Lean: nothing to cut. The 950-line diff is about 625 lockfile lines, about 115 source lines and about 200 test lines. The source is close to the minimum the spec asks for. Only extras beyond the spec are the exported `MAX_IMAGE_BYTES` / `MAX_INPUT_PIXELS` constants (used by a test) and a "keeps transparency" test; both are harmless.
- `media.image.ts` metadata pass runs with `limitInputPixels: false`, which is safe because it only reads headers. The decode pass keeps the 50 MP limit as a second guard. Correct as is.

## Notes for the approver
- Native dependency (sharp 0.35.5): the approver should escalate it per the spec's Risks.
- The Alpine/Docker run was not done (no Docker daemon on the builder host), and tests ran on Node 24, not 22. The musl load is proven only by the lockfile entries. CI is the first real run.
- Nothing imports the media module outside `modules/media/` (verified by rg). Alias path form `modules/media` without a file name (e.g. `from '../media'`) is not matched by the AC10 regex, but a grep for `modules/media` and `/media/index` in `backend/src` outside the module also finds nothing.

Skills: ponytail:ponytail-review ✅
