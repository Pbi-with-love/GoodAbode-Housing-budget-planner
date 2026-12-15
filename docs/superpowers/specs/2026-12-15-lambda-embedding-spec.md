# Spec: Lambda embedding refresh

Date: 2026-12-15 · Side: backend (plus a build script and a runbook) · Status: ready to build
Inputs: `2026-12-15-lambda-embedding-handoff.md`, `2026-12-15-aws-s3-lambda-design.md`.

## Why

The assistant finds a new or edited listing only after the in-process embedding job runs. That happens at startup and then every 24 h. With this feature, every successful listing write fires an async invoke of the AWS Lambda `sp-hephaestus-embed` (eu-north-1). The Lambda runs `EmbeddingService.run()` once, so the change can be found within about a minute. It is a demo of AWS doing real work. With `EMBED_LAMBDA_NAME` unset, the app behaves exactly as today.

## Scope

- A slim embedding factory under `assistant/embedding/` that takes the knowledge dir as a parameter. The server, `scripts/embed.ts` and the Lambda all use it.
- An `EmbeddingTrigger` port next to `HousingService`, with a no-op default, a `LambdaEmbeddingTrigger` adapter and a factory. It is wired in `app.ts`.
- `HousingService.createListing`, `patch`, `transition` and `delete` call the trigger, only after the write succeeds.
- When `EMBED_LAMBDA_NAME` is set, `server.ts` skips `startEmbeddingJob`.
- The handler `backend/src/lambda/embed.ts`, plus `npm run build:lambda`, which produces the zip.
- A `compose.yaml` passthrough for `EMBED_LAMBDA_NAME`.
- The runbook `docs/aws-setup.md`, in Vietnamese.

## Out of scope

- An advisory lock or reserved concurrency (decided by the human: demo only, and `run()` is idempotent).
- An EventBridge daily schedule.
- Secrets Manager or SSM.
- A `force` flag in the Lambda event.
- Debouncing invokes.
- IaC, and uploading the zip for the user.
- Triggering on image upload, delete or reorder (see Findings).

## Findings from the code (read before building)

1. **Images are not part of the embedded text.** `buildListingText` (`assistant/embedding/listing-chunks.ts`) uses only these fields: name, type, address, amenities, nearby places, closest campus and description. So `uploadImage`, `deleteImage` and `reorderImages` get no trigger.
2. **Status is not part of the embedded text either.** `listListingSources()` has no status filter, and retrieval filters `status = 'published'` at query time. A draft is therefore embedded when it is created, and a later publish run logs `embedded: 0`. The demo log line with `embedded: 1` appears on **create or edit**, not on publish. Demo script: create a listing (CloudWatch shows `embedded: 1`), add an image and publish it, then ask the assistant. The transition trigger stays, as decided. It is harmless.
3. **A delete run does no listing work.** `assistant_listing_chunks` cascades on listing delete. The trigger stays, as decided.
4. **The bundle would pull in `sharp`.** The chain is `app-docs.ts` → `housing/housing.recommendation.ts` → `housing/housing.model.ts` → `media/index.ts` → `media.image.ts` (`import sharp`) and `media.factory.ts` (`@aws-sdk/client-s3`). Task 2 cuts this chain.
5. **`embedding.service.ts` imports `config.ts`.** So the Lambda needs `DATABASE_URL` set at import time. It is set.
6. **Do not reuse the `sql` singleton in the Lambda.** `infrastructure/database.ts` creates one client per process. After `sql.end()`, a warm Lambda container would reuse a client that is already ended. The handler therefore creates its own client on each invocation.
7. **The Lambda reads `knowledge/` from the zip.** When the backend uses the Lambda, the in-process job is off, so FAQ edits reach the DB only from the copy in the zip. If `knowledge/` changes, rebuild and upload the zip again (say so in the runbook).

## Decisions

Decided by the human:
- Triggers: create, patch, transition and delete, each only after success.
- No lock and no concurrency guard.
- Plain Lambda env vars: `DATABASE_URL`, `GEMINI_API_KEY`, `GEMINI_EMBED_MODEL`, `DATABASE_MAX_CONNECTIONS=1`.
- Port, adapter and factory as described above. Invokes use `InvocationType: 'Event'`. Errors are only logged.
- Config comes from `EMBED_LAMBDA_NAME` and `AWS_REGION`.
- The slim factory. The handler shape.
- esbuild zip plus a Vietnamese runbook. The human uploads the zip.

My calls:
- **Lambda handler string: `index.handler`.** The zip root holds `index.mjs` (ESM) and `knowledge/*.md`.
- **Knowledge dir in the Lambda:** `join(import.meta.dirname, 'knowledge')`, relative to the bundled file. There is no extra env var.
- **Build output:** `backend/dist/lambda-embed/` and `backend/dist/embed-lambda.zip`. Both are already gitignored through `dist/`.
- **The build is a small script, `backend/scripts/build-lambda.ts`, run with tsx.** The esbuild banner and the smoke check do not fit in a `package.json` one-liner.
- **ESM bundle with a `createRequire` banner.** Bundled CommonJS dependencies (from `@google/genai`) call `require` on Node built-ins.
- **Cut the `sharp` chain by moving `IMAGE_SIZES`, `ImageSize` and `variantKey` into a new sharp-free `media/media.keys.ts`.** `media.image.ts` re-exports them, so no import elsewhere changes. This does not rely on esbuild tree-shaking external imports.
- **Factory and handler names:** `buildEmbeddingService(sql, gemini, knowledgeDir)` and `createEmbeddingTrigger(settings)`.
- **Config shape:** `config.embedLambda?: { name, region }`. It fails fast without `AWS_REGION`, like `s3Settings()`.

No task changes an endpoint's response, schema, validation, messages or SQL, so none needs human approval. Task 5 adds a side effect after a successful write. The human decided this, and the response is unchanged. With the env var unset, the trigger is a no-op.

## Tasks

### 1. Slim embedding factory (backend)

Files:
- new `backend/src/modules/assistant/embedding/embedding.factory.ts`
- `backend/src/modules/assistant/index.ts`
- `backend/src/server.ts`
- `backend/scripts/embed.ts`

Steps:
- `buildEmbeddingService(sql: postgres.Sql, gemini: { apiKey; embedModel; batchSize }, knowledgeDir: string): EmbeddingService`. The body is today's `createEmbeddingService` with `faqDir = knowledgeDir`.
- Import only these: `EmbeddingRepository`, `EmbeddingService`, `createGoogleGemini`, `loadFaqDir`, `buildAppDocs`, `AssistantPlaces`, `PlacesService` (from `places/places.service.js`), `DestinationService` (from `destination/destination.service.js`), and `AmenitiesRepository` and `AmenitiesService` from their own files. Do not import `amenities/index.js`, which pulls in express routes.
- `createEmbeddingService(sql, gemini)` in `assistant/index.ts` keeps its signature and export, and delegates with `join(import.meta.dirname, '..', '..', '..', 'knowledge')`.
- `server.ts` and `scripts/embed.ts` import `buildEmbeddingService` from the new file and pass `join(import.meta.dirname, '..', 'knowledge')`. This is correct from `src/`, from `dist/`, from `/app` in Docker and from `scripts/`.

Tests:
- No new test: this is wiring only. `npx tsc --noEmit` and `npx vitest run` stay green, and existing `embedding.service.test.ts` and `knowledge.test.ts` cover the behaviour.
- The Task 7 smoke import proves the module graph is slim.

### 2. Sharp-free image key helpers (backend)

Files:
- new `backend/src/modules/media/media.keys.ts`
- `backend/src/modules/media/media.image.ts`
- `backend/src/modules/housing/housing.model.ts`

Steps:
- Move `IMAGE_SIZES`, `type ImageSize` and `variantKey` verbatim into `media.keys.ts`. This is a move, with no behaviour change.
- `media.image.ts` imports them from there and re-exports them (`export { IMAGE_SIZES, variantKey, type ImageSize } from './media.keys.js'`). `media/index.ts` and its importers stay unchanged.
- `housing.model.ts` imports `IMAGE_SIZES`, `variantKey` and `ImageSize` from `../media/media.keys.js`. `StorageDriver` stays a type import from `../media/index.js`, which esbuild erases.

Tests:
- Existing suites stay green unchanged: `tests/unit/media/*` and `tests/unit/housing/*`.
- The Task 7 smoke check runs without `sharp` installed.

### 3. Config and compose passthrough (backend)

Files:
- `backend/src/config.ts`
- `compose.yaml`
- `tests/unit/config.test.ts` (add tests)

Steps:
- Add `embedLambdaSettings()`. If `EMBED_LAMBDA_NAME` is empty or unset, it returns `undefined`. Otherwise it returns `{ name, region: requireEnv('AWS_REGION') }`.
- Add the config key `embedLambda: embedLambdaSettings()`.
- `compose.yaml` backend env: add `EMBED_LAMBDA_NAME: ${EMBED_LAMBDA_NAME:-}`, under the S3 block with a one-line comment.

Tests (`tests/unit/config.test.ts`, same `vi.stubEnv` and `vi.resetModules` pattern as the S3 tests):
- "keeps the embedding Lambda off unless EMBED_LAMBDA_NAME is set": given `DATABASE_URL=postgres://x` and `EMBED_LAMBDA_NAME` unset, expect `config.embedLambda` to be `undefined`.
- "reads the embedding Lambda settings": given `EMBED_LAMBDA_NAME=sp-hephaestus-embed` and `AWS_REGION=eu-north-1`, expect `config.embedLambda` to equal `{ name: 'sp-hephaestus-embed', region: 'eu-north-1' }`.
- "fails fast when EMBED_LAMBDA_NAME is set without AWS_REGION": given `EMBED_LAMBDA_NAME=x` and `AWS_REGION` unset, expect `import('../../src/config.js')` to reject with `/AWS_REGION/`.

### 4. EmbeddingTrigger port, adapter and factory (backend)

Files:
- new `backend/src/modules/housing/embedding-trigger.ts`: `export interface EmbeddingTrigger { requestRefresh(): void }` and `export const noEmbeddingTrigger: EmbeddingTrigger = { requestRefresh() {} }`.
- new `backend/src/modules/housing/embedding-trigger.lambda.ts`: `class LambdaEmbeddingTrigger implements EmbeddingTrigger`.
  - The constructor is `(client: Pick<LambdaClient, 'send'>, functionName: string)`.
  - `requestRefresh()` sends `new InvokeCommand({ FunctionName, InvocationType: 'Event' })`. It never awaits, never throws and never returns a rejected promise.
  - A rejection or a synchronous throw is caught and logged with `console.error('Embedding refresh invoke failed:', err)`.
- new `backend/src/modules/housing/embedding-trigger.factory.ts`: `createEmbeddingTrigger(settings: { embedLambda?: { name: string; region: string } }): EmbeddingTrigger`.
  - Without settings it returns `noEmbeddingTrigger`.
  - Otherwise it returns `new LambdaEmbeddingTrigger(new LambdaClient({ region }), name)`, with credentials from the SDK default chain (one-line comment, as in `media.factory.ts`).
- `backend/src/modules/housing/index.ts`: add exports for the type, `noEmbeddingTrigger`, `LambdaEmbeddingTrigger` and `createEmbeddingTrigger`.
- `backend/package.json` and the lockfile: run `npm i @aws-sdk/client-lambda`, matching the `@aws-sdk/client-s3` major and minor (`^3.1190.0`).
- `@aws-sdk/client-lambda` is imported only in the adapter and the factory.

Tests:
- `tests/unit/housing/embedding-trigger.test.ts` (stubbed `{ send: vi.fn() }`, like `media.s3-storage.test.ts`):
  - "invokes the function asynchronously": given `send` resolving `{}`, call `requestRefresh()`. Expect `send` called once with an `InvokeCommand` whose `input` equals `{ FunctionName: 'sp-hephaestus-embed', InvocationType: 'Event' }`, and `requestRefresh()` to return `undefined`.
  - "logs a failed invoke and does not throw": given `send` rejecting `new Error('denied')`, call `requestRefresh()`. Expect no throw. After `await vi.waitFor(...)`, expect `console.error` (spied) to have been called once with the message `'Embedding refresh invoke failed:'` and that error.
  - "logs a synchronous send error and does not throw": given `send` that throws `new Error('boom')` synchronously, expect `requestRefresh()` not to throw and `console.error` to have been called once.
  - "createEmbeddingTrigger is a no-op without settings": given `{}`, expect the result to be `noEmbeddingTrigger`.
  - "createEmbeddingTrigger picks Lambda when configured": given `{ embedLambda: { name: 'f', region: 'eu-north-1' } }`, expect the result to be an instance of `LambdaEmbeddingTrigger`. No network call happens, because nothing is invoked.

### 5. Trigger calls, wiring and server guard (backend)

Files:
- `backend/src/modules/housing/housing.service.ts`
- `backend/src/app.ts`
- `backend/src/server.ts`

Steps:
- `HousingService` gets a 5th constructor parameter, `private readonly embeddings: EmbeddingTrigger = noEmbeddingTrigger`. Existing 4-argument constructions keep compiling.
- Call `this.embeddings.requestRefresh()`, only after success, at these points:
  - `createListing`: after `repository.create` returns.
  - `patch`: after the not-found check and the Redis delete.
  - `transition`: after the successful transition and the Redis delete. It is not called on the 404 or 409 paths.
  - `delete`: only when `keys !== undefined` (the listing existed), after the variants are deleted and Redis is cleared.
- Return values and errors stay unchanged.
- `app.ts`: `new HousingService(housingRepo, destinationService, storage, placesService, createEmbeddingTrigger(config))`.
- `server.ts`: if `config.embedLambda` is set, do not call `startEmbeddingJob`. Log `Embedding job runs in Lambda <name>` and leave `embeddingJob` undefined. Otherwise keep today's behaviour, using `buildEmbeddingService` from Task 1. The shutdown code already handles an undefined value.

Tests (`tests/unit/housing/housing.embedding-trigger.test.ts`):
- Setup: mock Redis like `housing.transitions.test.ts`. Use a repo stub (`create`, `patch`, `transition`, `get`, `delete`), and `trigger = { requestRefresh: vi.fn() }` as the 5th argument.
- "createListing requests a refresh after a valid create": given a valid `ListingInput` body and `repo.create` resolving a row, expect `requestRefresh` called once, after `create` (compare `mock.invocationCallOrder`).
- "createListing does not request a refresh for an invalid body": given `{}`, expect it to reject with status 400, `requestRefresh` not called and `repo.create` not called.
- "patch requests a refresh when the listing exists": given `repo.patch` resolving a row, expect one call.
- "patch does not request a refresh for a missing listing": given `repo.patch` resolving `undefined`, expect 404 and no call.
- "transition requests a refresh after a successful publish": given `repo.transition` resolving a row, `transition(id, 'publish')` makes one call. Use the action name that exists in `LISTING_TRANSITIONS`.
- "transition does not request a refresh on conflict": given `repo.transition` resolving `undefined` and `repo.get` resolving a row in a status that cannot be moved, expect 409 and no call.
- "delete requests a refresh when a listing was deleted": given `repo.delete` resolving `[]`, expect `true` and one call.
- "delete does not request a refresh for a missing listing": given `repo.delete` resolving `undefined`, expect `false` and no call.
- "a service built without a trigger still creates listings": build with 4 args and a valid body. Expect the row to be returned and no throw.

### 6. Lambda handler (backend)

File: new `backend/src/lambda/embed.ts`.

Steps:
- `export async function handler(): Promise<{ embedded: number; unchanged: number; deleted: number }>`.
- If `config.geminiApiKey` or `config.geminiEmbedModel` is missing, throw `Error('GEMINI_API_KEY and GEMINI_EMBED_MODEL must be set')` before connecting.
- Create a client per invocation: `const sql = postgres(config.databaseUrl, { max: config.databaseMaxConnections, prepare: false })`. Add a one-line comment saying why it is not the singleton (Finding 6).
- Build with `buildEmbeddingService(sql, { apiKey, embedModel, batchSize: config.embedBatchSize }, join(import.meta.dirname, 'knowledge'))`.
- `const counts = await service.run()`, then `console.log('Embedding run', counts)`, then `return counts`.
- `finally { await sql.end() }`.
- Errors propagate, so Lambda marks the run as failed. Its async retries are safe because `run()` is idempotent.
- No dotenv import. Never log env values.

Tests (`tests/unit/lambda/embed.handler.test.ts`):
- Setup: `vi.stubEnv` with `DATABASE_URL=postgres://x`, `GEMINI_API_KEY=k`, `GEMINI_EMBED_MODEL=m`. Use `vi.resetModules()`.
- Mock `postgres` (default export returns `{ end: vi.fn().mockResolvedValue(undefined) }`) and `../../../src/modules/assistant/embedding/embedding.factory.js` (`buildEmbeddingService: vi.fn(() => ({ run }))`).
- "runs the embedding once and returns the counts": given `run` resolving `{ embedded: 1, unchanged: 5, deleted: 0 }`, expect the handler to resolve the same object, `run` called once, `sql.end` called once, and `console.log` called with `'Embedding run'` and the counts.
- "passes the knowledge folder next to the handler": expect the 3rd argument of `buildEmbeddingService` to end with `/lambda/knowledge`. In tests `import.meta.dirname` is `src/lambda`. In the bundle it is the zip root.
- "closes the connection when the run fails": given `run` rejecting `new Error('quota')`, expect the handler to reject with `'quota'` and `sql.end` to have been called once.
- "refuses to run without Gemini settings": given `GEMINI_API_KEY` unset, expect it to reject with `/GEMINI_API_KEY/`, and expect `postgres` and `buildEmbeddingService` not to have been called.

### 7. Build script for the zip (backend)

Files:
- new `backend/scripts/build-lambda.ts`
- `backend/package.json` (script `"build:lambda": "tsx scripts/build-lambda.ts"`, devDependency `esbuild` at the current version)

Steps:
1. Remove and recreate `dist/lambda-embed/`.
2. Run the esbuild API with these options:
   - `entryPoints: ['src/lambda/embed.ts']`
   - `bundle: true`, `platform: 'node'`, `format: 'esm'`, `target: 'node22'`
   - `outfile: 'dist/lambda-embed/index.mjs'`
   - `banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" }`
   - No externals.
3. Copy `knowledge/` to `dist/lambda-embed/knowledge/` with `fs.cp`, recursive.
4. Smoke check (an assert-based self-check):
   - Copy `index.mjs` to a fresh `mkdtemp(os.tmpdir())` directory, which has no `node_modules` above it.
   - Run `node --input-type=module -e "const m = await import(<path>); if (typeof m.handler !== 'function') process.exit(1)"` with env `DATABASE_URL=postgres://smoke@127.0.0.1/none`.
   - On a non-zero exit, fail the build and print stderr. That error is where a leaked `sharp`, `argon2` or `express` shows up.
5. Zip: `execFileSync('zip', ['-qr', '../embed-lambda.zip', '.'], { cwd: 'dist/lambda-embed' })`, after deleting any old zip.
6. Print the zip path, its size, and `Handler: index.handler`.

Tests:
- The script is its own check. Run `cd backend && npm run build:lambda`. Expect:
  - exit code 0;
  - `unzip -l dist/embed-lambda.zip` lists `index.mjs` and all 14 `knowledge/*.md` files at the zip root;
  - the zip is under 50 MB (the console's direct-upload limit).
- `npx vitest run` and `npx tsc --noEmit` stay green. `src/lambda/embed.ts` is inside `tsconfig` `include`, which is fine.

### 8. Runbook `docs/aws-setup.md` (backend, documentation, Vietnamese)

New file. Write it as numbered steps, each with where to click or what to type, and what you should see:

0. Preconditions:
   - The leaked secrets are rotated (DB password, `GEMINI_API_KEY`). Only the new values go into AWS.
   - The Lambda `sp-hephaestus-embed` already exists in `eu-north-1`.
   - The `sp-hephaestus-backend` user already has `lambda:InvokeFunction` on it. Check this under IAM → user → Permissions.
1. Build the zip on your machine: `cd backend && npm ci && npm run build:lambda`. The file is `backend/dist/embed-lambda.zip`.
2. Console → Lambda → `sp-hephaestus-embed` → Code → Upload from → .zip file.
3. Runtime settings: runtime Node.js 22.x, handler `index.handler`.
4. Configuration → General: timeout 5 min, memory 512 MB.
5. Configuration → Environment variables:
   - `DATABASE_URL`: the Supabase pooler URL on port 6543.
   - `GEMINI_API_KEY`
   - `GEMINI_EMBED_MODEL`: the same value as on the VM, by default `gemini-embedding-001`.
   - `DATABASE_MAX_CONNECTIONS=1`

   Never paste these values into chat or git.
6. Test tab: run the event `{}`. You should see the result `{ embedded, unchanged, deleted }` and, in CloudWatch log group `/aws/lambda/sp-hephaestus-embed`, a line `Embedding run { ... }`.
7. VM:
   - Add `EMBED_LAMBDA_NAME=sp-hephaestus-embed` to `~/app.env`. `AWS_REGION` is already there.
   - After the merge to `main` and the `~/deploy.sh` rebuild (which brings the `compose.yaml` passthrough), run `cd ~/app && docker compose --env-file ~/app.env up -d --force-recreate backend`.
8. Check:
   - `docker exec app-backend-1 printenv EMBED_LAMBDA_NAME`
   - `docker logs app-backend-1` shows `Embedding job runs in Lambda sp-hephaestus-embed`.
9. Demo end to end:
   - Create a listing. CloudWatch shows `embedded: 1` within about a minute.
   - Add an image and publish it.
   - Ask the assistant about it.
   - Note: publishing alone logs `embedded: 0` (Finding 2).
10. Maintenance:
    - Rebuild and upload the zip whenever `backend/knowledge/` or the embedding code changes.
    - Rollback: empty `EMBED_LAMBDA_NAME` and recreate the backend. The in-process 24 h job comes back.

Tests: none. It is documentation, and the human follows it once.

## Build order

1 → 2 → 3 → 4 → 5 → 6 → 7 → 8. Tasks 2 and 3 are independent. Task 7 needs Tasks 1, 2 and 6.
