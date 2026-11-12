# Grill — 006 image storage pipeline (P4-1)

CodeGraph: used (indexes `integrate_backend`). `git show main:` was not possible (no shell in this agent). The `main`
shape of `errors.ts` comes from job 002's merged ticket (`factory/jobs/002-error-codes/tickets/01-apperror-codes.md`).

## Settled

1. What is the storage interface? → `put(key, data, contentType): Promise<void>`, `delete(key): Promise<void>`,
   `publicUrl(key): string`, as written. → API-PLAN-02 §7 "Storage abstraction".
2. What does the pipeline do? → Size ≤ 10 MB else 413. Real type from magic bytes (JPEG, PNG, WebP, HEIC) else 415.
   sharp auto-rotate, strip EXIF, WebP at 320 / 1024 / 1920 px wide. → §7 steps 1–3.
3. What are the variant names and file names? → `thumb|medium|large`, file `<storage_key>-<size>.webp`. The URL is
   `MEDIA_BASE_URL + "/" + storage_key + "-{size}.webp"`, built at response time, never stored. → §1 last bullet, §7 step 4.
4. Steps 4–6 (listing paths, DB insert, cleanup on failure), routes, multer, migration 0005, avatars? → Not this job.
   They belong to P4-2 / P4-3. → `factory/backlog.md` P4-2, P4-3; orchestrator scope.
5. Can unit tests import `config`? → No. `config.ts:14` calls `requireEnv('DATABASE_URL')` at import time. So
   `LocalDiskStorage` takes `root` and `baseUrl` in its constructor. A config test must stub the env and import it
   dynamically. → `backend/src/config.ts:1-19`.
6. Does AppError have 413 / 415? → No. On `main` the constructor is private `(message, statusCode, code)`, with
   factories for 400/401/403/404/409/500 that each take an optional `code`. → job 002 ticket 01 "Interfaces".
7. Do the parallel jobs touch `errors.ts`? → No. Job 004 touches auth files and `server.ts`. Job 005 touches housing
   and `openapi.ts`. → `factory/jobs/004-*/tickets/*` Files lines, `factory/jobs/005-*/grill.md:30`.
8. Must storage keys be validated? → Yes. Legacy v1 full URLs will sit in `housing_images.storage_key` after 0005.
   A key like `../../x` or `https://evil/...` must not reach the filesystem or a response URL.
   → `factory/jobs/001-split-migration-0003/round-1/review-security.md:8`, decision.md:12.
9. Does sharp run on `node:22-alpine`? → Yes. sharp ≥ 0.33 ships prebuilt `@img/sharp-linuxmusl-x64` / `-arm64`
   (+ `@img/sharp-libvips-linuxmusl-*`) as optionalDependencies. It needs musl ≥ 1.2.2, and Alpine 3.20+ has 1.2.5.
   No compiler is needed. The Dockerfile builder stage runs `npm ci` and `npm prune --omit=dev` on Alpine and copies
   `node_modules` into an Alpine runtime with the same libc and arch, so neither the Dockerfile nor CI changes.
   → `backend/Dockerfile`, `.gitlab-ci.yml:11`.
10. Can prebuilt sharp decode HEIC? → No. Its libvips has libheif with the AV1 (AVIF) decoder only. HEVC-coded HEIC
    is left out for patent reasons and needs a custom global libvips. A HEIC upload passes the magic-byte check and
    then fails in sharp. → sharp install docs (prebuilt binaries / "HEIF"). See Open 1.
11. Test tooling? → vitest, `tests/**/*.test.ts`, `globals: true`; tsconfig `include: src/**` (tests are not
    type-checked by `npm run build`). → `backend/vitest.config.ts`, `backend/tsconfig.json`.

## Assumed

A1. **Dependencies: `sharp` only.** It does the decode, rotate and WebP encode. No `file-type`: the four signatures
    are about 10 lines of byte checks, and repo.md says not to add a dependency for a few lines.
A2. **Magic bytes run before sharp sees the buffer.** SVG, TIFF, GIF and others never reach libvips, which keeps
    librsvg and similar parsers off the attack surface. Signatures:
    - JPEG `FF D8 FF`
    - PNG `89 50 4E 47 0D 0A 1A 0A`
    - WebP `RIFF????WEBP`
    - HEIC `????ftyp` + brand in `heic|heix|hevc|hevx|mif1|msf1`
A3. **Any sharp failure after the type check → 415** `unsupported_image_type`. This covers corrupt or truncated files
    and HEIC on prebuilt sharp. The message is "Unsupported image type. Upload a JPEG, PNG or WebP image." Never a 500.
A4. **Pixel limit 50 000 000** (fits 48–50 MP phone photos). It is checked from `metadata()` before decoding, and
    over it → 413 `image_too_large`. It guards against decompression bombs: a 10 MB PNG can hold far more pixels.
    Also passed as `limitInputPixels` as a backstop.
A5. **10 MB = 10 × 1024 × 1024 bytes.** Over it → 413 `image_too_large`, checked first, before any parsing.
A6. **No enlargement.** `withoutEnlargement: true`, so a 500 px wide source gives thumb 320, medium 500, large 500.
A7. **WebP quality: sharp default (80).** First frame only for animated input (sharp default).
A8. **`width`/`height` returned = the `large` variant's dimensions.** The original is not kept, so these describe the
    biggest image actually served. The aspect ratio is the same either way.
A9. **Errors: add `AppError.payloadTooLarge` (413, default `payload_too_large`) and `AppError.unsupportedMediaType`
    (415, default `unsupported_media_type`) to `errors.ts`.** This uses the repo convention (throw `AppError.*`) and the
    existing error handler renders them as-is. The pipeline passes the specific codes `image_too_large` /
    `unsupported_image_type`. No parallel job touches `errors.ts` (Settled 7).
A10. **Invalid storage key → plain `Error('Invalid storage key')`**, thrown by `put`, `delete` and `publicUrl` before any
     fs call. That is a 500 if it ever reaches the handler, which is right: keys come from server data, not from the
     client. The validator is exported as `isValidStorageKey` so P4-2 can sort legacy URL rows without try/catch.
A11. **Key grammar (allow-list):** one or more `/`-separated segments. Each segment matches
     `[A-Za-z0-9_-][A-Za-z0-9._-]*`, so it can't be empty or start with a dot. That rules out `..`, `.`, a leading `/`,
     `//`, a trailing `/`, `\`, `:` (URL schemes, drive letters), `%`, spaces and NUL. It is one regex. With the
     allow-list, a path-prefix check would be dead code.
A12. **`delete` of a missing file resolves** (`rm(..., { force: true })`). Cleanup paths delete sets of files that may be
     partly written.
A13. **`put` creates parent dirs** (`mkdir -p`) and writes directly, not via temp+rename. The keys are fresh UUIDs, and
     their URL isn't published until the DB insert, so nobody reads a half-written file.
A14. **`publicUrl` trims trailing `/` from the base** → `${base}/${key}`. `contentType` is ignored by LocalDiskStorage,
     because Nginx sets the type from the `.webp` extension.
A15. **Config defaults:** `MEDIA_ROOT` → `/srv/media` and `MEDIA_BASE_URL` → `/media` (same-origin path served by Nginx),
     both via `optionalEnv`. They are not required, because a required key would crash the auto-deployed VM at boot
     before ops add it. The default is not `./media` because in Docker that is `/app/media` inside the container and
     would lose uploads on redeploy. `/srv/media` matches the plan and the Nginx alias. Keys `mediaRoot`, `mediaBaseUrl`
     are added at the end of the config object. `.env.example` gets both lines.
A16. **Module location:** `backend/src/modules/media/` (`media.storage.ts`, `media.image.ts`, `index.ts`), with tests in
     `backend/tests/unit/media/`. It is a module with no routes. Nothing outside it imports it yet.

## Alternatives considered

- `file-type` for detection: one more ESM dependency for 10 lines of byte checks. Rejected (A1).
- Detection via `sharp().metadata().format` only: libvips would parse SVG and TIFF headers first. Rejected (A2).
- A media-local error class with `statusCode`: a second error type the handler doesn't know, which breaks the
  `AppError.*` convention. Rejected (A9).
- Path-resolve + `startsWith(root)` instead of an allow-list: it still lets `https:`-style and `%2e` keys reach
  `publicUrl`. Rejected (A11).
- Required `MEDIA_ROOT`/`MEDIA_BASE_URL`: crashes the current deploy. A `./media` default: silent data loss in Docker.
  Rejected (A15).
- Helpers that write and delete all 3 variants with rollback: these are §7 steps 4–6, and belong to P4-2. Skipped.
  `variantKey()` and `IMAGE_SIZES` keep the naming in one place.
- Atomic temp+rename writes: no reader can see the file before the DB insert. Skipped (A13).
- Decoding HEIC via `heic-convert` (wasm) or a custom libvips build: see Open 1.

## Open

1. **(non-blocking) Should HEIC photos actually be converted, not rejected?** Prebuilt sharp can't decode HEVC-HEIC
   (Settled 10), so in this job a real HEIC upload → 415 "Upload a JPEG, PNG or WebP image." iOS browsers usually
   convert HEIC to JPEG on upload. Desktop users dragging `.heic` files from Finder would be rejected.
   - **Recommended:** accept that for v2. If wanted later, add a backlog item for HEIC decoding.
   - Alternatives: (a) add `heic-convert` (wasm libheif, slow, a large dependency); (b) build sharp against a system
     libvips with `libheif`+`libde265` in the Dockerfile and CI (heavier images, slower CI).
   - Why it doesn't block: this job's acceptance criteria hold under the recommendation. Either alternative is a
     separate follow-up job, not a change to these ACs.
