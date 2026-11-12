# 01: MEDIA_ROOT / MEDIA_BASE_URL config
**Blocked by:** none
**ACs:** AC1, AC12
**Files:** modify `backend/src/config.ts` (append 2 keys at the end of the `config` object only), modify
`backend/.env.example`, create `backend/tests/unit/config.test.ts`
**Done when:**
- [ ] `config.mediaRoot` / `config.mediaBaseUrl` exist with defaults `/srv/media` / `/media`
- [ ] `.env.example` has `MEDIA_ROOT=/srv/media` and `MEDIA_BASE_URL=/media`
- [ ] `cd backend && npm run build && npx vitest run` exit 0

**Spec:** `factory/jobs/006-image-storage-pipeline/spec.md`. `config.ts` is shared with parallel jobs, so touch nothing
else in it.

**Interfaces:**
- Produces: `config.mediaRoot: string`, `config.mediaBaseUrl: string`. There are no consumers in this job; P4-2 passes
  them to `new LocalDiskStorage(config.mediaRoot, config.mediaBaseUrl)`.

### Steps
- [ ] **1. Failing test** `tests/unit/config.test.ts`. Use `afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); })`.
  - `it('defaults the media settings')`: `vi.stubEnv('DATABASE_URL', 'postgres://x')`, `vi.stubEnv('MEDIA_ROOT', undefined)`,
    `vi.stubEnv('MEDIA_BASE_URL', undefined)`, then `const { config } = await import('../../src/config.js')`. Expect
    `config.mediaRoot` toBe `'/srv/media'` and `config.mediaBaseUrl` toBe `'/media'`.
  - `it('reads MEDIA_ROOT and MEDIA_BASE_URL')`: stub them as `'/tmp/m'` and `'https://x.test/media'`, then expect those values.
- [ ] **2. Run** `npx vitest run tests/unit/config.test.ts`. Expected: FAIL (`mediaRoot` undefined).
- [ ] **3. Implement.** Append `mediaRoot: optionalEnv('MEDIA_ROOT', '/srv/media'),` and
  `mediaBaseUrl: optionalEnv('MEDIA_BASE_URL', '/media'),` as the last two keys of `config`. Append both lines to
  `.env.example`.
- [ ] **4. Run** `npm run build && npx vitest run`. Expected: all pass.
- [ ] **5. Commit** `feat: add MEDIA_ROOT and MEDIA_BASE_URL config`
