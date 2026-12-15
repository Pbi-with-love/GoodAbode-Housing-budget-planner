# Spec: SQS -> Lambda embedding refresh

Date: 2026-12-15 · Side: backend (plus the build check and the runbook) · Status: ready to build
Replaces the trigger half of `2026-12-15-lambda-embedding-spec.md`. Tasks 1, 2 and 7 of that spec (slim factory, sharp-free keys, build script) stay as they are.

## Why

Today every listing write sends a direct async invoke to the Lambda `sp-hephaestus-embed`. Ten quick edits start ten Lambda runs. A failed run is retried by Lambda's async retries and then dropped silently. With SQS in between:

- the backend only drops a tiny signal on `sp-hephaestus-embed-queue`;
- Lambda reads up to 10 signals per batch (or whatever arrives in 30 s) and runs `EmbeddingService.run()` once for the whole batch;
- at most 2 runs happen at once (maximum concurrency 2);
- a failed batch goes back to the queue and is retried. After 3 receives it lands in `sp-hephaestus-embed-dlq`, where it can be seen.

With `EMBED_QUEUE_URL` unset, the app behaves as it does without AWS: no trigger, in-process 24 h job.

## Scope

- `SqsEmbeddingTrigger` replaces `LambdaEmbeddingTrigger`. The `EmbeddingTrigger` port, `noEmbeddingTrigger` and `HousingService` do not change.
- `config.embedQueue = { url, region }` replaces `config.embedLambda`. It reads `EMBED_QUEUE_URL` and `AWS_REGION`.
- `@aws-sdk/client-sqs` replaces `@aws-sdk/client-lambda`.
- `compose.yaml` passes `EMBED_QUEUE_URL` instead of `EMBED_LAMBDA_NAME`.
- `server.ts` skips the in-process job when the queue is set.
- The handler accepts an SQS event argument and ignores it.
- The runbook `docs/aws-setup.md` is rewritten for SQS, in Vietnamese.

## Out of scope

- An advisory lock or any concurrency guard beyond the trigger's maximum concurrency (human decision: `run()` is idempotent).
- Partial batch responses (`ReportBatchItemFailures`). One run covers the whole batch, so the batch succeeds or fails as a unit.
- Debouncing or deduplicating on the backend side. Batching does that job.
- A FIFO queue, message attributes, or content in the message that the handler reads.
- Alarms on the DLQ, IaC, and uploading anything for the user.
- Logging the batch size in the handler. That would change the existing log line and its test. Skipped.

## Findings from the code (read before building)

1. **Nothing here has reached production.** The direct-invoke commits (`4401708` and the others) are only on `feature/lambda-embedding` and `integrate_backend`, not on `main`. Removing `LambdaEmbeddingTrigger`, `embedLambda` and `EMBED_LAMBDA_NAME` touches no live behaviour, so no task needs human approval.
2. **The zip that is already uploaded works with an SQS trigger as it is.** Checked in `backend/src/lambda/embed.ts`:
   - `handler()` declares no parameters and never reads its arguments. Lambda calls it as `handler(event, context)`, and JavaScript ignores the extra arguments.
   - It runs `service.run()` exactly once per invocation.
   - Errors propagate (`try/finally`, no `catch`). The invocation fails, so SQS makes the batch visible again after the visibility timeout and retries it.
   - It returns `{ embedded, unchanged, deleted }`. With `ReportBatchItemFailures` off, Lambda ignores the return value of an SQS invocation and deletes the batch on success.
   - The bundle imports nothing from `housing/embedding-trigger*`, so the Lambda SDK swap does not change it.

   Task 3 changes only the TypeScript signature. The bundled JavaScript behaves the same. Re-uploading is not needed. It is fine to re-upload to keep the zip in sync with `main`.
3. **`ReportBatchItemFailures` must stay off.** If it were on, Lambda would read the returned counts object as a batch response, and AWS documents that an invalid batch response counts as a full failure. That would make every batch retry until it reaches the DLQ. The runbook says to leave that box unchecked.
4. **`app.ts` needs no edit.** It calls `createEmbeddingTrigger(config)`, and `config` will have `embedQueue` with the shape the factory expects.
5. **The other places that name the Lambda:** `compose.yaml:40-41`, `config.ts:26-29,43`, `server.ts:21-22`, `housing/index.ts:17`, `embedding-trigger.factory.ts`, `embedding-trigger.lambda.ts`, `tests/unit/config.test.ts:95-118`, `tests/unit/housing/embedding-trigger.test.ts`, `package.json:20` and `docs/aws-setup.md`. The older specs under `docs/superpowers/specs/` are history and stay as they are.
6. **Deploy order is safe either way.** Old code with `EMBED_QUEUE_URL` in `~/app.env` ignores the variable. New code with only `EMBED_LAMBDA_NAME` ignores that. In both cases the app falls back to the in-process job, so there is no crash and no lost write.

## Decisions

Decided by the human:
- Replace the direct invoke completely with SQS.
- Adapter `SqsEmbeddingTrigger` (`@aws-sdk/client-sqs`, `SendMessage`, fire-and-forget, errors only logged).
- Factory `createEmbeddingTrigger` picks the adapter from `config.embedQueue = { url, region }`. Env `EMBED_QUEUE_URL`; `AWS_REGION` is then required (fail fast).
- Remove `LambdaEmbeddingTrigger`, `EMBED_LAMBDA_NAME` and `@aws-sdk/client-lambda`. Compose passes `EMBED_QUEUE_URL`.
- `server.ts` skips the in-process job when the queue is set.
- The message body is a tiny signal. The handler ignores it, runs `run()` once per invocation, and lets errors propagate. It accepts an SQS event argument, typed minimally with no new dependency.
- No advisory lock.
- Queue design (see Task 4). The IAM changes: the backend user gets `sqs:SendMessage` and loses `invoke-embed-lambda`; the Lambda role needs Receive, Delete and GetQueueAttributes.

My calls:
- **The message body is exactly `{"reason":"listing-changed"}`**, sent as `JSON.stringify({ reason: 'listing-changed' })`.
- **The log message on a failed send is `'Embedding refresh enqueue failed:'`**, followed by the error. It is the same shape as today.
- **File name `embedding-trigger.sqs.ts`.** It follows `embedding-trigger.lambda.ts`, which is deleted.
- **Handler parameter `_event?: { Records?: unknown[] }`.** It is optional, so the console Test tab and the existing tests can still call it with no argument. It does not use `@types/aws-lambda`.
- **The server log line is `Embedding job runs in Lambda via SQS`, without the URL.** The queue URL contains the AWS account id, so it stays out of the logs.
- **Lambda role in the runbook: an inline policy scoped to the queue ARN**, rather than the managed `AWSLambdaSQSQueueExecutionRole`, which covers every queue. The managed policy is named as the fallback if the user prefers clicks over JSON.
- **The runbook says to create the DLQ first**, because the main queue's redrive setting needs it to exist.
- **Re-uploading the zip is optional** (Finding 2).

## Tasks

### 1. Config and compose passthrough (backend)

Files:
- `backend/src/config.ts`
- `compose.yaml`
- `backend/tests/unit/config.test.ts`

Steps:
- Replace `embedLambdaSettings()` with `embedQueueSettings()`. It reads `url = optionalValue('EMBED_QUEUE_URL')` and returns `url ? { url, region: requireEnv('AWS_REGION') } : undefined`. Update the doc comment: the SQS embedding trigger is on only when `EMBED_QUEUE_URL` is set, and then `AWS_REGION` is required.
- Rename the config key `embedLambda` to `embedQueue: embedQueueSettings()`.
- In `compose.yaml`, replace lines 40-41 with this comment and variable: `# Sends a refresh signal to this SQS queue after listing writes; empty keeps the in-process embedding job.` and `EMBED_QUEUE_URL: ${EMBED_QUEUE_URL:-}`.

Tests (`tests/unit/config.test.ts`): replace the three `EMBED_LAMBDA_NAME` tests. Use the same `vi.stubEnv` pattern.
- "keeps the embedding queue off unless EMBED_QUEUE_URL is set": given `DATABASE_URL=postgres://x` and `EMBED_QUEUE_URL` unset, expect `config.embedQueue` to be `undefined`.
- "reads the embedding queue settings": given `EMBED_QUEUE_URL=https://sqs.eu-north-1.amazonaws.com/123456789012/sp-hephaestus-embed-queue` and `AWS_REGION=eu-north-1`, expect `config.embedQueue` to equal `{ url: <that url>, region: 'eu-north-1' }`.
- "fails fast when EMBED_QUEUE_URL is set without AWS_REGION": given `EMBED_QUEUE_URL=x` and `AWS_REGION` unset, expect `import('../../src/config.js')` to reject with `/AWS_REGION/`.
- "ignores the old EMBED_LAMBDA_NAME": given `EMBED_LAMBDA_NAME=sp-hephaestus-embed`, `AWS_REGION=eu-north-1` and `EMBED_QUEUE_URL` unset, expect `config.embedQueue` to be `undefined` and `config` not to have the property `embedLambda`.

### 2. SQS adapter, factory, exports and dependency (backend)

Files:
- delete `backend/src/modules/housing/embedding-trigger.lambda.ts`
- new `backend/src/modules/housing/embedding-trigger.sqs.ts`
- `backend/src/modules/housing/embedding-trigger.factory.ts`
- `backend/src/modules/housing/index.ts`
- `backend/src/server.ts`
- `backend/package.json` and `backend/package-lock.json`
- `backend/tests/unit/housing/embedding-trigger.test.ts`

Steps:
- `SqsEmbeddingTrigger implements EmbeddingTrigger`:
  - The constructor is `(client: Pick<SQSClient, 'send'>, queueUrl: string)`.
  - `requestRefresh()` sends `new SendMessageCommand({ QueueUrl: queueUrl, MessageBody: JSON.stringify({ reason: 'listing-changed' }) })`.
  - Keep today's body: a `try` around `void Promise.resolve(send(...)).catch(failed)`, with `failed` logging `console.error('Embedding refresh enqueue failed:', err)`. It never awaits, never throws and never returns a rejected promise.
- Factory: `createEmbeddingTrigger(settings: { embedQueue?: { url: string; region: string } }): EmbeddingTrigger`.
  - Without `embedQueue` it returns `noEmbeddingTrigger`.
  - Otherwise it returns `new SqsEmbeddingTrigger(new SQSClient({ region }), url)`. Keep the default-credential-chain comment.
- `housing/index.ts` line 17 becomes `export { SqsEmbeddingTrigger } from './embedding-trigger.sqs.js';`.
- `server.ts`: replace `config.embedLambda` with `config.embedQueue` in the guard. The log line becomes `Embedding job runs in Lambda via SQS`. The rest stays as it is.
- Dependencies: run `cd backend && npm uninstall @aws-sdk/client-lambda && npm i @aws-sdk/client-sqs@^3.1190.0`. That matches the `@aws-sdk/client-s3` range. `@aws-sdk/client-sqs` is imported only in the adapter and the factory.
- `app.ts` does not change (Finding 4).

Tests (`tests/unit/housing/embedding-trigger.test.ts`): rewrite it in place with the same structure, a stubbed `{ send: vi.fn() }` and `import { SendMessageCommand } from '@aws-sdk/client-sqs'`.
- "sends a refresh signal to the queue": given `send` resolving `{}` and the queue URL `https://sqs.eu-north-1.amazonaws.com/123456789012/sp-hephaestus-embed-queue`, call `requestRefresh()`. Expect:
  - it returns `undefined`;
  - `send` is called once with a `SendMessageCommand`;
  - `command.input` equals `{ QueueUrl: <url>, MessageBody: '{"reason":"listing-changed"}' }`.
- "logs a failed send and does not throw": given `send` rejecting `new Error('denied')`, expect no throw. After `vi.waitFor`, expect `console.error` to have been called once with `('Embedding refresh enqueue failed:', err)`.
- "logs a synchronous send error and does not throw": given `send` that throws `new Error('boom')`, expect no throw and `console.error` called once.
- "createEmbeddingTrigger is a no-op without settings": given `{}`, expect `noEmbeddingTrigger`.
- "createEmbeddingTrigger picks SQS when configured": given `{ embedQueue: { url: 'https://sqs.eu-north-1.amazonaws.com/1/q', region: 'eu-north-1' } }`, expect an instance of `SqsEmbeddingTrigger`. No network call happens.

Done when:
- `grep -rn "client-lambda\|LambdaEmbeddingTrigger\|embedLambda\|EMBED_LAMBDA_NAME" backend/src backend/tests compose.yaml backend/package.json` prints nothing;
- `npx tsc --noEmit` and `npx vitest run` pass. `housing.embedding-trigger.test.ts` stays unchanged and green.

### 3. Handler accepts the SQS event (backend)

Files:
- `backend/src/lambda/embed.ts`
- `backend/tests/unit/lambda/embed.handler.test.ts`

Steps:
- Change the signature to `export async function handler(_event?: { Records?: unknown[] }): Promise<...>`.
- Add one comment: an SQS batch is only a "something changed" signal, so the run covers every message, and a throw sends the whole batch back for retry.
- Nothing else changes.

Tests: add these to the existing file and keep the four existing tests.
- "ignores the SQS batch and runs once": given `run` resolving the counts and the event `{ Records: [{ body: '{"reason":"listing-changed"}' }, { body: 'not json' }, { body: '' }] }`, expect the handler to resolve the counts, `run` to have been called once and `end` once.
- "fails the whole batch when the run fails": given `run` rejecting `new Error('quota')` and an event with 2 records, expect the handler to reject with `'quota'` and `end` to have been called once.

Build check: `npm run build:lambda` still passes its smoke import, and the zip still lists `index.mjs` and `knowledge/*.md`.

### 4. Runbook `docs/aws-setup.md` (documentation, Vietnamese)

Rewrite the file. The title becomes `Thiết lập SQS -> Lambda sp-hephaestus-embed`. Write it as numbered steps. Each step says where to click or what to type and what you should see. Never paste secret values. Region is `eu-north-1` everywhere.

0. **Preconditions.**
   - The Lambda `sp-hephaestus-embed` exists with the zip, `index.handler`, a timeout of 5 min, 512 MB of memory and its 4 env vars. If not, do sections 1-5 of the old runbook first. Keep those as section "A. Lambda" in the new file, with the content unchanged.
   - The secrets have been rotated.
1. **The zip that is already uploaded.**
   - No re-upload is needed. The handler ignores its input, runs one embedding and throws on error, which is exactly what SQS needs (Finding 2).
   - Re-upload only when `backend/knowledge/` or the embedding code changes, or to sync with `main`: `cd backend && npm ci && npm run build:lambda`, then upload as in section A.
2. **Create the DLQ.** SQS -> Create queue:
   - Type: Standard. Name: `sp-hephaestus-embed-dlq`. Leave the other settings at their defaults.
   - Create, then copy its ARN.
3. **Create the main queue.** SQS -> Create queue:
   - Type: Standard. Name: `sp-hephaestus-embed-queue`.
   - Visibility timeout: `30 minutes`. Explain why: at least 6 times the Lambda's 5 min timeout, so a message is not handed out again while a run is still going.
   - Dead-letter queue: Enabled, choose `sp-hephaestus-embed-dlq`, Maximum receives `3`.
   - Create. Copy the **URL** (`https://sqs.eu-north-1.amazonaws.com/<account-id>/sp-hephaestus-embed-queue`) and the **ARN**.
4. **Lambda role permissions: check, then add if needed.**
   - Lambda -> `sp-hephaestus-embed` -> Configuration -> Permissions -> click the role name, which opens IAM.
   - In Permissions policies, expand each policy. You are looking for `sqs:ReceiveMessage`, `sqs:DeleteMessage` and `sqs:GetQueueAttributes` on this queue (or on `*`). The role was created with "automatic permissions", which normally only grants CloudWatch Logs, so expect them to be missing.
   - If they are missing: Add permissions -> Create inline policy -> JSON. Allow those 3 actions on `Resource: <queue ARN>`. Name it `receive-embed-queue`.
   - Alternative: Attach policies -> `AWSLambdaSQSQueueExecutionRole`. It allows every queue in the account.
   - Self-check: step 5 fails with an error mentioning `ReceiveMessage` when the permission is missing. If you see it, come back to this step.
5. **Add the trigger.** Lambda -> `sp-hephaestus-embed` -> Add trigger -> SQS:
   - Queue `sp-hephaestus-embed-queue`. Activate trigger: on.
   - Batch size `10`. Batch window `30` seconds. Maximum concurrency `2`.
   - **Report batch item failures: leave it unchecked** (Finding 3).
   - Add. Under Configuration -> Triggers, the state shows `Enabled` after about a minute.
6. **Backend user.** IAM -> Users -> `sp-hephaestus-backend` -> Permissions:
   - Add permissions -> Create inline policy -> JSON. Allow `sqs:SendMessage` on `Resource: <queue ARN>`. Name it `send-embed-queue`.
   - **Delete the old inline policy `invoke-embed-lambda`.** The backend no longer invokes the Lambda directly.
   - Leave the S3 policy alone.
7. **VM.** Edit `~/app.env`:
   - **Delete the line `EMBED_LAMBDA_NAME=...`.**
   - Add `EMBED_QUEUE_URL=<URL from step 3>`. `AWS_REGION=eu-north-1` is already there and must match the queue's region.
   - After the merge to `main` and `~/deploy.sh`, run `cd ~/app && docker compose --env-file ~/app.env up -d --force-recreate backend`.
   - Note: deploy order does not matter. If the old code is still running, it ignores `EMBED_QUEUE_URL` and runs the in-process job.
8. **Check.**
   - `docker exec app-backend-1 printenv EMBED_QUEUE_URL` prints the URL.
   - `docker exec app-backend-1 printenv EMBED_LAMBDA_NAME` prints nothing.
   - `docker logs app-backend-1` shows `Embedding job runs in Lambda via SQS`.
9. **Demo.**
   - Edit 2 or 3 listings quickly. SQS -> the queue -> Monitoring shows messages sent.
   - About 30 s later, CloudWatch `/aws/lambda/sp-hephaestus-embed` shows **one** `Embedding run { embedded: N, ... }` line for the whole batch.
   - Then ask the assistant. Publishing alone logs `embedded: 0`, as before.
   - Optional: SQS -> Send and receive messages -> send `{"reason":"listing-changed"}` by hand, then watch CloudWatch.
10. **When something fails.**
    - Messages in `sp-hephaestus-embed-dlq` mean a batch failed 3 times. Read the error in CloudWatch, fix the cause (Gemini key, DB URL), then go to the DLQ -> Start DLQ redrive, back to the source queue.
    - The backend log `Embedding refresh enqueue failed:` usually means `AccessDenied`: check step 6 and `AWS_REGION`.
11. **Rollback.** Empty `EMBED_QUEUE_URL` and recreate the backend. The in-process 24 h job comes back. Optionally disable the trigger in Lambda -> Configuration -> Triggers.

Tests: none. This is documentation. The human follows it once.

## Build order

1 -> 2 -> 3 -> 4. Task 2 needs Task 1, because `server.ts` reads `config.embedQueue`. Task 3 is independent of 1 and 2. Run `npx tsc --noEmit`, `npx vitest run` and `npm run build:lambda` at the end.
