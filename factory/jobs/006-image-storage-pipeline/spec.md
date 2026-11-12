# Image storage driver and sharp pipeline (P4-1)

## Problem
Phase 4 needs listing photos and avatars stored on the VM. API-PLAN-02 §7 calls for a `StorageDriver` with a
`LocalDiskStorage` implementation, an upload pipeline (size check, magic-byte type check, auto-rotate, EXIF strip,
3 WebP sizes) and the `MEDIA_ROOT` / `MEDIA_BASE_URL` config. None of these exist. P4-2 (listing images) and P4-3
(avatar) both build on them.

## Proposed behaviour
This is a self-contained backend module with no routes. Nothing calls it yet. Decisions are in `grill.md`
(Settled / Assumed numbers in brackets).

- **Config (§7 Ops):** `config.mediaRoot` comes from `MEDIA_ROOT` (default `/srv/media`) and `config.mediaBaseUrl`
  from `MEDIA_BASE_URL` (default `/media`). They are added at the end of the config object in `backend/src/config.ts`,
  and both are listed in `backend/.env.example` [A15].
- **`StorageDriver` (§7 "Storage abstraction"):** the interface is exactly `put(key, data, contentType)`,
  `delete(key)`, `publicUrl(key)`.
- **`LocalDiskStorage(root, baseUrl)`:** uses `fs.promises` under `path.resolve(root)`.
  - `put` creates the parent directories and writes the bytes.
  - `delete` removes the file, and resolves if the file is missing.
  - `publicUrl` returns `baseUrl` (trailing `/` trimmed) + `/` + key [A12–A14].
- **Storage keys:** all 3 methods validate the key with the exported `isValidStorageKey` before touching the disk or
  building a URL. An invalid key throws `Error('Invalid storage key')` [A10, A11].
  - Valid: one or more `/`-separated segments of `[A-Za-z0-9._-]`, none empty and none starting with `.`.
  - Rejected: `..`, absolute paths, `//`, backslashes, `:` (URL schemes), `%`, empty keys.
  - Reason: legacy v1 full URLs will be fed in later (security review of migration 0005).
- **`processImage(input: Buffer)` (§7 upload pipeline, steps 1–3):** the checks run in this order.
  1. If `input.length > 10 MiB` → `AppError.payloadTooLarge(…, 'image_too_large')` (413) [A5].
  2. Magic bytes must be JPEG, PNG, WebP or HEIC. Anything else → `AppError.unsupportedMediaType(…, 'unsupported_image_type')`
     (415). sharp never sees other bytes [A2].
  3. sharp metadata: more than 50 000 000 pixels → 413 `image_too_large` [A4].
  4. sharp `.rotate()` (EXIF auto-orient). Each size is resized to width ≤ 320 / 1024 / 1920 with no enlargement and
     encoded to WebP. No metadata is kept, so EXIF and GPS are stripped [A6, A7].
  5. Any sharp error in steps 3–4 → 415 `unsupported_image_type`, never 500 [A3]. This covers corrupt files and HEIC,
     which prebuilt sharp can't decode (grill Open 1).
  - The result is `{ width, height, variants: { thumb, medium, large } }`: three WebP `Buffer`s, plus the `large`
    variant's dimensions [A8].
- **Naming helpers (§1, §7 step 4):** `IMAGE_SIZES = { thumb: 320, medium: 1024, large: 1920 }` and
  `variantKey(storageKey, size)` → `` `${storageKey}-${size}.webp` ``.
- **Errors (§1):** `AppError` gains `payloadTooLarge` (413, default code `payload_too_large`) and
  `unsupportedMediaType` (415, default code `unsupported_media_type`), in the same style as the existing factories [A9].
- **Dependency:** `sharp` only, as a runtime dependency, because it does the decode, rotate, resize and WebP encode.
  No `file-type` [A1].

## Out of scope
- Routes, multer/multipart, OpenAPI entries (P4-2, P4-3).
- §7 steps 4–6: listing paths, the `housing_images` insert, `display_order`, deleting files on DB failure, the
  20-image limit (P4-2).
- Migration 0005 and migrating legacy `storage_key` URLs (P4-2).
- Using the module from housing, auth, user or `app.ts`.
- Real HEIC decoding (grill Open 1). Nginx, disk, backups, orphan cleanup (VM ops).
- Edits to `auth.*`, `middleware/authenticate.ts`, `server.ts`, `housing.*`, `openapi.ts` (parallel jobs 004 / 005).

## Acceptance criteria
- [ ] AC1: With `DATABASE_URL` stubbed and `MEDIA_ROOT` / `MEDIA_BASE_URL` unset, a fresh import of `config` has
  `mediaRoot === '/srv/media'` and `mediaBaseUrl === '/media'`. With them set, it has the set values. `backend/.env.example`
  contains `MEDIA_ROOT=` and `MEDIA_BASE_URL=` lines.
- [ ] AC2: In a temp dir, `new LocalDiskStorage(root, base).put('listings/a/b-thumb.webp', buf, 'image/webp')` creates
  `<root>/listings/a/b-thumb.webp` with exactly `buf`. `delete` of that key removes it. `delete` of a missing key
  resolves.
- [ ] AC3: `publicUrl('listings/a/b-thumb.webp')` returns `https://x.test/media/listings/a/b-thumb.webp` for base
  `https://x.test/media` and for base `https://x.test/media/`.
- [ ] AC4: For each of `''`, `'/etc/passwd'`, `'../x'`, `'a/../b'`, `'a/./b'`, `'a//b'`, `'a/'`, `'.hidden'`, `'a\\b'`,
  `'C:/x'`, `'https://evil.test/x.webp'`, `'%2e%2e/x'`, `'a b'`: `isValidStorageKey` is false. `put`, `delete` and
  `publicUrl` reject or throw `Invalid storage key`. After `put('../outside.txt', …)`, no `outside.txt` exists beside
  the root.
- [ ] AC5: `AppError.payloadTooLarge('m')` has statusCode 413, code `payload_too_large`. `AppError.unsupportedMediaType('m')`
  has 415, `unsupported_media_type`. An explicit second argument overrides the code.
- [ ] AC6: For a 2400×1200 JPEG, PNG and WebP input, `processImage` returns 3 buffers whose sharp metadata is
  `format: 'webp'` with widths 320 / 1024 / 1920. The result's `width`/`height` are 1920/960. For a 500×300 input the
  widths are 320 / 500 / 500.
- [ ] AC7: A 40×20 JPEG with EXIF orientation 6 gives variants that are taller than wide (large = 20×40). None of the
  3 outputs has `exif` or `orientation` in its sharp metadata.
- [ ] AC8: An input of 10 × 1024 × 1024 + 1 bytes (valid JPEG header) rejects with statusCode 413, code `image_too_large`.
  A solid-colour JPEG over 50 MP (e.g. 7100×7100) also rejects with 413, code `image_too_large`.
- [ ] AC9: GIF bytes, an SVG string, plain text and an empty buffer reject with 415 `unsupported_image_type`.
  A buffer with a HEIC `ftyp` header but no image data, and a truncated JPEG (first 200 bytes of a real one), also
  reject with 415 `unsupported_image_type`, not any other error.
- [ ] AC10: Isolation. Both of these, run from the repo root, print nothing:
  - `rg -n '\bmedia/(index|media\.\w+)\.js\b' backend/src -g '!**/modules/media/**'` (no file outside the module
    imports it)
  - `rg -n '\b(multer|file-type)\b' backend/package.json backend/src`
- [ ] AC11: `backend/package.json` `dependencies` gains `sharp` and nothing else. Inside `backend/`,
  `node -e "const p=require('./package-lock.json').packages;for(const n of ['sharp-linuxmusl-x64','sharp-libvips-linuxmusl-x64','sharp-linuxmusl-arm64','sharp-libvips-linuxmusl-arm64'])if(!p['node_modules/@img/'+n])throw n"`
  exits 0, so CI's and the Dockerfile's `npm ci` on `node:22-alpine` can install the musl binaries.
- [ ] AC12: Inside `backend/`, `npm run build` and `npx vitest run` pass.

## Risks
- **New native dependency (approver escalates).** sharp pulls in prebuilt libvips, about 8 MB per platform package.
  - On `node:22-alpine` (CI image and both Dockerfile stages) the `@img/sharp-linuxmusl-*` binaries need musl ≥ 1.2.2.
    Alpine 3.20+ ships 1.2.5, so no compiler is needed and neither Dockerfile nor CI changes.
  - The real risk is a `package-lock.json` made on macOS without the linux-musl optional entries (npm/cli#4828). Then
    `npm ci` on Alpine installs no binary, and sharp throws "Could not load the sharp module" at import. AC11 guards
    this.
  - If the entries are missing, regenerate the lock with `rm -rf node_modules package-lock.json && npm install`, or
    run `npm install --os=linux --libc=musl --cpu=x64 sharp` once.
- **HEIC is listed but rejected** with prebuilt sharp (grill Open 1). Desktop `.heic` uploads get 415 until a
  follow-up adds decoding.
- **Memory.** One 50 MP decode plus three encodes can take a few hundred MB. Concurrency limits belong to P4-2's route
  (multer, one upload at a time per request).
- **Shared file `config.ts`** with parallel jobs: the change is limited to 2 keys appended at the end of the object.
  `errors.ts` is touched by no parallel job.

## Test plan
- New `backend/tests/unit/config.test.ts`: covers AC1. Use `vi.stubEnv` + `vi.resetModules()` and
  `await import('../../src/config.js')`.
- New `backend/tests/unit/media/media.storage.test.ts`: covers AC2–AC4. Use `fs.mkdtemp(os.tmpdir())`, removed in `afterEach`.
- Modify `backend/tests/unit/shared/errors.test.ts` (from job 002, on `main`) for AC5.
- New `backend/tests/unit/media/media.image.test.ts`: covers AC6–AC9. Fixtures are generated in-test with
  `sharp({ create })`. No binary fixtures are committed.
- AC10 / AC11 commands as written.
- Commands inside `backend/` (run `npm ci` first in a fresh worktree): `npm run build` and `npx vitest run`.
- Optional, if Docker is available. This proves the musl binary loads; CI runs the same image anyway. It copies the
  sources so the host `node_modules` is left alone:
  `docker run --rm -v "$PWD/backend":/src:ro node:22-alpine sh -c "mkdir /app && cd /src && cp -r package.json package-lock.json tsconfig.json vitest.config.ts src tests /app && cd /app && npm ci && npx vitest run tests/unit/media"`

Skills: superpowers:brainstorming ✅ · superpowers:writing-plans ✅
