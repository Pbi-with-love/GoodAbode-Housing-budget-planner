# Build — 006-image-storage-pipeline

## Round 1
- Summary: New self-contained `backend/src/modules/media/` (no routes, nothing imports it). It has `StorageDriver`, `LocalDiskStorage` and an allow-list `isValidStorageKey`, plus `processImage` (10 MiB check → magic bytes → 50 MP check → rotate → 3 WebP sizes with no metadata kept, sharp errors → 415). Also adds `config.mediaRoot` / `config.mediaBaseUrl` (2 keys appended), the `.env.example` lines, `AppError.payloadTooLarge` (413) and `AppError.unsupportedMediaType` (415), and `sharp` as the only new dependency.
- Tickets: 01 ✅ · 02 ✅ · 03 ✅ · 04 ✅
- TDD:
  - AC1 RED `config > defaults the media settings` / `reads MEDIA_ROOT and MEDIA_BASE_URL` failed with "expected undefined to be '/srv/media'" / "expected undefined to be '/tmp/m'" → GREEN.
  - AC5 RED `payloadTooLarge` / `unsupportedMediaType` rows plus `lets an explicit code win on 413/415` failed with "TypeError: AppError[name] is not a function" / "AppError.unsupportedMediaType is not a function" → GREEN.
  - AC2–AC4 RED `media.storage.test.ts` (18 tests) failed with "Cannot find module '../../../src/modules/media/index.js'" → GREEN.
  - AC6–AC9 RED `media.image.test.ts` (16 tests) failed with "TypeError: (0 , processImage) is not a function" (the barrel already existed) → GREEN. All 16 passed on the first implementation. The HEIC-header-only and truncated-JPEG cases give 415 through the sharp `catch`s.
- Verification (verification-before-completion), inside `backend/`:
  - `npm run build` → `build exit 0`
  - `npx vitest run` → `Tests  245 passed (245)` (28 files)
  - AC11 `node -e "…linuxmusl…"` → `AC11 exit 0`
  - AC10 run from the repo root: both `rg` commands printed nothing (exit 1, no matches).
- Lockfile (sharp 0.35.5, engines `node >=20.9.0`): `package-lock.json` has `@img/sharp-linuxmusl-x64`, `@img/sharp-linuxmusl-arm64` (0.35.5, `libc: ["musl"]`, optional) and `@img/sharp-libvips-linuxmusl-x64`, `@img/sharp-libvips-linuxmusl-arm64` (1.3.4). The linux-glibc, darwin, win32 and wasm entries are also there. A plain `npm install sharp` produced them, so no regeneration was needed. The lock diff is +624/−1. The only removed line is `"dev": true` on `semver` 7.8.5, which sharp now uses at runtime. No other package versions changed.
- Commits:
  - `f220167 feat: add MEDIA_ROOT and MEDIA_BASE_URL config`
  - `4de0b20 feat: add 413 and 415 AppError factories`
  - `ed14ed8 feat: add StorageDriver and LocalDiskStorage with key validation`
  - `0d9abd1 feat: add sharp image pipeline with EXIF strip and WebP variants`
- Skipped / risks:
  - The real `errors.ts` and `errors.test.ts` on main matched the ticket's assumptions (private `(message, statusCode, code)` constructor, `it.each` table), so nothing differed from the spec.
  - The optional Docker/Alpine run was not done: the Docker daemon isn't running on this host. The musl binary loading on `node:22-alpine` is proven only by the lockfile entries; CI will be the first real run.
  - Tests ran locally on Node v24.22.2, not the repo's Node 22. sharp's engine range covers both.
  - HEIC passes the magic-byte check but gets 415 from prebuilt sharp, as the spec expects.
  - Native dependency: the approver escalates it.
  - No files outside `backend/{src/config.ts,.env.example,src/shared/errors.ts,src/modules/media/,tests/unit/{config.test.ts,shared/errors.test.ts,media/},package.json,package-lock.json}` were touched. No SQL was run.

Skills: superpowers:test-driven-development ✅ · ponytail:ponytail ✅ · superpowers:verification-before-completion ✅ · superpowers:systematic-debugging not needed (no unexpected failures)
