# 03: StorageDriver, LocalDiskStorage and storage-key validation
**Blocked by:** none
**ACs:** AC2, AC3, AC4, AC12
**Files:** create `backend/src/modules/media/media.storage.ts`, `backend/src/modules/media/index.ts`,
`backend/tests/unit/media/media.storage.test.ts`
**Done when:**
- [ ] The tests below pass
- [ ] No fs call happens for an invalid key (validation is the first line of each method)
- [ ] `cd backend && npm run build && npx vitest run` exit 0

**Spec:** `factory/jobs/006-image-storage-pipeline/spec.md`. Grill A10–A14.

**Interfaces:**
- Produces (exported from `media.storage.ts` and re-exported by `index.ts`):
  - `interface StorageDriver { put(key: string, data: Buffer, contentType: string): Promise<void>; delete(key: string): Promise<void>; publicUrl(key: string): string; }`
  - `function isValidStorageKey(key: string): boolean`. Allow-list regex:
    `/^[A-Za-z0-9_-][A-Za-z0-9._-]*(?:\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/`
  - `class LocalDiskStorage implements StorageDriver { constructor(root: string, baseUrl: string) }`.
    `root` goes through `path.resolve`; `baseUrl` has trailing `/` stripped.
  - Invalid key → `throw new Error('Invalid storage key')` (`put`/`delete` reject; `publicUrl` throws synchronously).
- `index.ts`: barrel, `export * from './media.storage.js';`. Ticket 04 adds its line.

### Steps
- [ ] **1. Failing tests** `tests/unit/media/media.storage.test.ts`. In `beforeEach`, set
  `dir = await mkdtemp(join(tmpdir(), 'media-'))` and `root = join(dir, 'root')`. In `afterEach`,
  `rm(dir, { recursive: true, force: true })`. Set `storage = new LocalDiskStorage(root, 'https://x.test/media')`.
  - `it('writes bytes under the root, creating folders')`: `put('listings/a/b-thumb.webp', Buffer.from('hi'), 'image/webp')`
    → `readFile(join(root, 'listings/a/b-thumb.webp'))` equals `Buffer.from('hi')`.
  - `it('deletes a file and ignores a missing one')`: after put + `delete(key)`, `existsSync` is false. Then
    `await expect(storage.delete('listings/nope.webp')).resolves.toBeUndefined()`.
  - `it('builds public URLs with or without a trailing slash')`: both `'https://x.test/media'` and
    `'https://x.test/media/'` bases → `publicUrl('listings/a/b-thumb.webp')` ===
    `'https://x.test/media/listings/a/b-thumb.webp'`.
  - `it('accepts real keys')`: `isValidStorageKey` is true for
    `'listings/123e4567-e89b-12d3-a456-426614174000/0f8fad5b-d9cb-469f-a165-70867728950e-large.webp'` and
    `'avatars/u_1/x.webp'`.
  - `it.each(['', '/etc/passwd', '../x', 'a/../b', 'a/./b', 'a//b', 'a/', '.hidden', 'a\\b', 'C:/x', 'https://evil.test/x.webp', '%2e%2e/x', 'a b'])('rejects %j')`:
    `isValidStorageKey(k)` is false. `put(k, buf, 'image/webp')` and `delete(k)` reject with `'Invalid storage key'`.
    `() => storage.publicUrl(k)` throws `'Invalid storage key'`.
  - `it('never writes outside the root')`: `await expect(storage.put('../outside.txt', buf, 'text/plain')).rejects.toThrow()`.
    Then `existsSync(join(dir, 'outside.txt'))` is false.
- [ ] **2. Run** `npx vitest run tests/unit/media/media.storage.test.ts`. Expected: FAIL (module not found).
- [ ] **3. Implement** `media.storage.ts`:
  - `put`: `mkdir(dirname(full), { recursive: true })`, then `writeFile`.
  - `delete`: `rm(full, { force: true })`.
  - `contentType` is unused by this driver, so name it `_contentType`; Nginx types by extension.
  - Create `index.ts`.
- [ ] **4. Run** `npm run build && npx vitest run`. Expected: all pass.
- [ ] **5. Commit** `feat: add StorageDriver and LocalDiskStorage with key validation`
