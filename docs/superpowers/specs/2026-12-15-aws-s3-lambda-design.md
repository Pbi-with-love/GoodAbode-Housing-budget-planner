# AWS integration for the demo: S3 images and Lambda embedding

Date: 2026-12-15 · Status: draft, awaiting approval

## Intent

Add a few AWS services to the student-housing app that show what AWS is good at. It must be built and demoed in one night on the AWS free tier. This is not a full migration: Postgres stays on Supabase, the backend stays on the course VM in Docker, and Gemini and Hostinger stay the AI providers.

The demo story has two parts:

1. **S3**: every uploaded image (listings, avatars, posts) lives in S3 instead of on the VM disk.
2. **Lambda**: when a listing is added, changed or deleted, a Lambda function refreshes the AI assistant's embeddings. The assistant then finds a new listing within about a minute instead of up to a day.

## Goals

- Each service does real work in the app, not a toy call.
- Each service is optional. With its environment variables unset, the app behaves exactly as today (local disk, in-process daily embedding job). Tests and local development need no AWS.
- Cut order if the night runs short: S3 first. Lambda second.

## Non-goals

- Moving Postgres, Redis, the backend or the frontend to AWS.
- CloudFront, custom domains, or IaC (Terraform/CDK). Resources are created by hand in the console following `docs/aws-setup.md`.
- **Email/OTP (SES) and SMS (SNS): dropped by the user.** SES and SNS sandbox limits (codes reach only addresses verified in AWS) make them unusable for real sign-ups in one night.
- Presigned URLs. All images are public, as `/media` is today (`express.static`, no auth), and every upload must pass through the backend for validation, EXIF stripping and resizing. Presigned URLs are only needed later for private files or direct browser uploads.
- Moving image resizing to Lambda. `media.image.ts` already makes thumb/medium/large WebP variants synchronously. Doing it in Lambda would make variants appear late.

## Anti-goals (a failure even if it works)

- Existing images break after the switch to S3.
- AWS keys, the DB URL or the Gemini key end up in git, in the frontend bundle or in logs.
- The backend fails to start, or a request fails, because AWS is unreachable or not configured. A failed Lambda invoke must never fail a listing write.

## Constraints and facts from the code

- Storage sits behind `StorageDriver` (`backend/src/modules/media/media.storage.ts`) with `put`, `delete` and `publicUrl`. The DB stores keys only, and URLs come from `publicUrl(key)`. The driver is wired once in `backend/src/app.ts:47`. No CSP blocks images from another host.
- `startMediaSweep` (`backend/src/modules/social/media.sweep.ts`) only walks the local disk.
- The embedding job (`assistant/embedding/embed-job.ts`) runs inside the backend process at startup and every 24 h. `EmbeddingService.run()`:
  - is idempotent (content hash);
  - saves per batch;
  - is built by `createEmbeddingService(sql, gemini)` in `assistant/index.ts`;
  - reads the `backend/knowledge/*.md` FAQ files plus in-code places and destination data.
- Listing chunks cascade on listing delete.
- Listing writes go through `HousingService.createListing`, `patch`, `transition` and `delete`.
- Secrets posted in chat on 2026-12-06 (DB password, Gemini key, Hostinger key) must be rotated before any of them go into AWS.

## Approaches considered

**Lambda job**
- Embedding refresh on listing change (**chosen by the user**).
- Thumbnail on S3 upload (rejected): it duplicates the existing synchronous variants.
- Daily digest email (dropped): it needs SES.
- Rekognition moderation (dropped): it adds a third service, DB writes and admin UI. Too much for one night.

**How the backend triggers the Lambda**
- Direct async invoke from the backend with `InvocationType: 'Event'` (**chosen**).
- EventBridge or SQS in between (rejected for one night): more moving parts for the same demo.

**Serving images**
- Public-read bucket policy (**chosen**).
- CloudFront (rejected): extra setup time and no visible demo gain.
- Presigned GETs (rejected): the images are public anyway.

## Design

### 1. S3 image storage

- New `S3Storage implements StorageDriver` in `media.storage.ts` or a sibling file, using `@aws-sdk/client-s3`.
  - `put`: PutObject with `ContentType` and `CacheControl: public, max-age=31536000, immutable`. Keys are already content-unique.
  - `delete`: DeleteObject.
  - `publicUrl`: `${S3_PUBLIC_BASE_URL}/${key}`.
  - All three keep the same `assertKey` validation.
- `app.ts` uses `S3Storage` when `AWS_S3_BUCKET` is set, otherwise `LocalDiskStorage`.
- Config:
  - `AWS_REGION=eu-north-1`
  - `AWS_S3_BUCKET=sp-hephaestus-media-taimai-435517243395-eu-north-1-an`
  - `S3_PUBLIC_BASE_URL=https://<bucket>.s3.eu-north-1.amazonaws.com`
  - Credentials come from the standard `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` through the SDK default chain.
- Bucket: Block Public Access is relaxed only enough for a bucket policy that allows public `s3:GetObject` on `arn:aws:s3:::<bucket>/*`. There is no public list and no public write.
- Existing images: before switching on the VM, run `aws s3 sync <media volume path> s3://<bucket>/` once. Keys stay identical, so no DB change is needed.
- Orphan sweep stays local-only. After the switch, post images that were uploaded but never attached stay in S3. This is accepted for the demo and marked in code with `shortcut: sweep is local-disk only, add StorageDriver.list for S3 when orphans matter`.
- Tests: a unit test for `S3Storage` with a stubbed client (put, delete, URL, key validation). Existing tests keep `LocalDiskStorage`.

### 2. Lambda embedding refresh

**Handler**
- New entry `backend/src/lambda/embed.ts` exports `handler`. It builds the DB client and `createEmbeddingService`, then calls `run()` and logs the counts.
- Bundle it with esbuild into a single file, plus the `knowledge/` folder, as a zip.
- The bundle must not pull in `argon2`, `sharp` or `express`. The handler imports only the embedding wiring. If `createEmbeddingService` drags in heavy modules, split out a smaller factory.

**Function settings**
- Node.js 22 runtime, region `eu-north-1`. Supabase is in eu-central-1; the cross-region DB calls are fine for a batch job.
- Timeout 5 min, memory 512 MB.
- Reserved concurrency **1**, so two runs never embed at once. Extra async events wait and retry, which is safe because `run()` is idempotent.
- Environment: `DATABASE_URL` and the Gemini settings, using the rotated values.

**Trigger from the backend**
- `EmbeddingTrigger` interface:
  - `LambdaTrigger` when `EMBED_LAMBDA_NAME` is set. It calls `Invoke` with `InvocationType: 'Event'`, fire-and-forget, and logs errors.
  - Otherwise a no-op.
- `HousingService` calls it after a successful `createListing`, `patch`, `transition` or `delete`.
  - The user asked for add and delete. Edits and status changes are included because they change what the assistant can find.
- When `EMBED_LAMBDA_NAME` is set, `server.ts` skips the in-process `startEmbeddingJob`, so the two never run at the same time.
- Optional, only if there is time: an EventBridge rule that runs the Lambda once a day as a safety net.

**Demo**
1. Publish a listing.
2. CloudWatch Logs shows the run with `embedded: 1`.
3. Ask the assistant about the listing; it is found.

### AWS setup (manual, written to `docs/aws-setup.md` as a runbook for the user)

0. Rotate the leaked secrets and update the VM env.
1. S3: bucket policy JSON for public read. Upload a test file and open its public URL to confirm the URL format, since the bucket name ends in `-an`.
2. Lambda:
   - Create the function with the settings above.
   - Upload the zip.
   - Set env vars.
   - Test once from the console.
3. IAM user for the backend, access keys in the VM env only:
   - `s3:PutObject` and `s3:DeleteObject` on the bucket;
   - `lambda:InvokeFunction` on the one function.

   Lambda execution role: basic CloudWatch Logs only.
4. VM env additions: `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_S3_BUCKET`, `S3_PUBLIC_BASE_URL`, `EMBED_LAMBDA_NAME`. `compose.yaml` passes them to the backend only.
5. Run `aws s3 sync` of the media volume, then redeploy.

## Decided by the user

- AWS free tier account exists. Region `eu-north-1`; bucket `sp-hephaestus-media-taimai-435517243395-eu-north-1-an`, env name `AWS_S3_BUCKET`.
- Services: S3 for images, Lambda to rerun embedding when listings change.
- SES/OTP dropped.
- The user does all AWS console work and VM env edits. The builder writes code, tests and the runbook.

## Calls I made (check these)

- Public-read bucket instead of CloudFront or presigned URLs.
- Direct async invoke, with reserved concurrency 1.
- Trigger on create, patch, transition and delete.
- Copy old images with `s3 sync` instead of running two storages side by side.

## Left to the builder

- Exact file names inside the existing module layout.
- The Lambda zip/build script.
