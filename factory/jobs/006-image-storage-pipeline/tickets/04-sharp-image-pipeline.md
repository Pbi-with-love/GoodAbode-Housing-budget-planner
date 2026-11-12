# 04: sharp image pipeline (type check, size limits, auto-rotate, EXIF strip, 3 WebP sizes)
**Blocked by:** 02, 03
**ACs:** AC6, AC7, AC8, AC9, AC10, AC11, AC12
**Files:** modify `backend/package.json` + `backend/package-lock.json` (`npm install sharp`), create
`backend/src/modules/media/media.image.ts`, modify `backend/src/modules/media/index.ts`, create
`backend/tests/unit/media/media.image.test.ts`
**Done when:**
- [ ] The tests below pass
- [ ] AC10 and AC11 commands (spec.md) pass: the two `rg` commands print nothing, and the `node -e` lockfile check exits 0
- [ ] `sharp` is the only new entry in `dependencies`
- [ ] `cd backend && npm run build && npx vitest run` exit 0

**Spec:** `factory/jobs/006-image-storage-pipeline/spec.md`. Grill A1–A8.

**Interfaces:**
- Consumes: `AppError.payloadTooLarge(message, code)` and `AppError.unsupportedMediaType(message, code)` (ticket 02).
  Barrel `index.ts` (ticket 03).
- Produces (exported from `media.image.ts`, re-exported by `index.ts` via `export * from './media.image.js';`):
  - `const IMAGE_SIZES = { thumb: 320, medium: 1024, large: 1920 } as const`; `type ImageSize = keyof typeof IMAGE_SIZES`
  - `function variantKey(storageKey: string, size: ImageSize): string` → `` `${storageKey}-${size}.webp` ``
  - `const MAX_IMAGE_BYTES = 10 * 1024 * 1024`; `const MAX_INPUT_PIXELS = 50_000_000`
  - `interface ProcessedImage { width: number; height: number; variants: Record<ImageSize, Buffer> }`. `width`/`height`
    are the `large` variant's.
  - `async function processImage(input: Buffer): Promise<ProcessedImage>`
- Error copy:
  - 413: `AppError.payloadTooLarge('Image is too large.', 'image_too_large')`
  - 415: `AppError.unsupportedMediaType('Unsupported image type. Upload a JPEG, PNG or WebP image.', 'unsupported_image_type')`

### Steps
- [ ] **1. Add the dependency.** Inside `backend/`, run `npm install sharp` (save to `dependencies`). Then run the AC11
  `node -e` check. If it throws, the lock lacks the musl entries. Regenerate with
  `rm -rf node_modules package-lock.json && npm install` and re-check. The diff of `package-lock.json` must not
  change other packages' major versions.
- [ ] **2. Failing tests** `tests/unit/media/media.image.test.ts`.
  - Fixture helper: `img(w, h, fmt: 'jpeg'|'png'|'webp'|'gif', channels: 3|4 = 3)` =
    `sharp({ create: { width: w, height: h, channels, background: { r: 51, g: 102, b: 204, alpha: 0.5 } } })[fmt]().toBuffer()`.
  - Assertion helper: `rejectsWith(buf, status, code)` = `expect(processImage(buf)).rejects.toMatchObject({ statusCode: status, code })`.
  - `it.each(['jpeg','png','webp'])('makes 3 WebP sizes from a wide %s')`: input `img(2400, 1200, fmt)`. For each of
    `thumb/medium/large`, `sharp(variant).metadata()` has `format: 'webp'` and width 320 / 1024 / 1920. The result has
    `width === 1920` and `height === 960`.
  - `it('never enlarges small images')`: 500×300 → widths 320 / 500 / 500. And 100×2000 → widths 100 / 100 / 100.
  - `it('auto-rotates and strips EXIF')`: input =
    `sharp({ create: { width: 40, height: 20, channels: 3, background: '#000' } }).jpeg().withMetadata({ orientation: 6 }).toBuffer()`.
    First, sanity-check that the input metadata `orientation === 6`. Then the result has `width === 20` and
    `height === 40`. For every variant, the metadata `exif` is undefined and `orientation` is undefined.
  - `it('keeps transparency')`: `img(400, 300, 'png', 4)` → `large` metadata `hasAlpha === true`.
  - `it('rejects files over 10 MiB before decoding')`:
    `Buffer.concat([Buffer.from([0xff,0xd8,0xff]), Buffer.alloc(MAX_IMAGE_BYTES + 1 - 3)])` → 413 `image_too_large`.
  - `it('lets exactly 10 MiB through the size check')`: the same construction at exactly `MAX_IMAGE_BYTES` → 415
    `unsupported_image_type`. It passes the size check and fails decoding.
  - `it('rejects images over 50 megapixels', { timeout: 30_000 })`: a solid-colour `img(7100, 7100, 'jpeg')` →
    413 `image_too_large`.
  - `it.each` over named buffers → 415 `unsupported_image_type`:
    - GIF: `img(10, 10, 'gif')`
    - SVG: `Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>')`
    - text: `Buffer.from('hello')`
    - empty: `Buffer.alloc(0)`
    - HEIC header only: `Buffer.concat([Buffer.from([0,0,0,0x18]), Buffer.from('ftypheic'), Buffer.alloc(4), Buffer.from('mif1heic')])`
    - truncated JPEG: `(await img(400, 300, 'jpeg')).subarray(0, 200)`
  - `it('names variant files')`: `variantKey('listings/a/b', 'thumb') === 'listings/a/b-thumb.webp'`.
- [ ] **3. Run** `npx vitest run tests/unit/media/media.image.test.ts`. Expected: FAIL (module not found).
- [ ] **4. Implement** `media.image.ts`, in this order:
  1. `input.length > MAX_IMAGE_BYTES` → 413.
  2. A private magic-byte check → 415 unless the buffer is one of:
     - JPEG `FF D8 FF` at 0
     - PNG `89 50 4E 47 0D 0A 1A 0A` at 0
     - WebP `RIFF` at 0 and `WEBP` at 8
     - HEIC `ftyp` at 4 and a brand at 8–11 in `heic|heix|hevc|hevx|mif1|msf1`
  3. `sharp(input, { limitInputPixels: false }).metadata()` (header only). A throw → 415. `width * height > MAX_INPUT_PIXELS` → 413.
  4. `const base = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).rotate()`. For each size, run
     `base.clone().resize({ width, withoutEnlargement: true }).webp().toBuffer({ resolveWithObject: true })` in
     `Promise.all`. Don't call `withMetadata`/`keepExif`, so all metadata is dropped. A throw → 415.

  Wrap only the sharp calls in `try/catch`, so the 413 from step 3 is not turned into a 415.

  Add `export * from './media.image.js';` to `index.ts`.
- [ ] **5. Run** `npm run build && npx vitest run`, then the AC10 and AC11 commands from the repo root and `backend/`.
  Expected: all pass, and the `rg` commands print nothing.
- [ ] **6. Commit** `feat: add sharp image pipeline with EXIF strip and WebP variants`
