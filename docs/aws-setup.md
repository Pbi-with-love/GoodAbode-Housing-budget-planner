# AWS setup for sp-hephaestus

What is deployed on AWS, how each part is configured, and where it lives in the code. To test each part one by one, see [aws-testing.md](aws-testing.md).

Conventions:
- The region is `eu-north-1` (Stockholm) everywhere, except CloudFront, which is global.
- `<ACCOUNT_ID>` is the 12-digit AWS account ID. `<DISTRIBUTION_ID>` is the CloudFront distribution ID. `<BUCKET>` is the S3 bucket name.
- Variable **names** only. No secret values belong in this file, in chat or in git.

## 1. Architecture

```
Users
  │  listing images                       ┌─────────────────────────────────┐
  ├──────────► CloudFront ───────────────►│ S3 bucket (private)             │
  │                                       │ listings/<id>/<img>-thumb|medium|large.webp
  │                                       └───────────────▲─────────────────┘
  │ API                                                   │ PutObject / DeleteObject
  └──────────► Backend (Docker on the VM) ────────────────┘ (IAM user sp-hephaestus-backend)
                   │
                   │ listing created / edited / status changed / deleted
                   ▼  SendMessage {"reason":"listing-changed"}
            SQS sp-hephaestus-embed-queue ──(3 failed receives)──► SQS sp-hephaestus-embed-dlq
                   │ batches of up to 10 messages or 30 s                 │
                   ▼                                                      ▼
            Lambda sp-hephaestus-embed                    CloudWatch alarm embed-dlq-not-empty
                   │ EmbeddingService.run()                               │
                   ▼                                                      ▼
      Supabase Postgres (vectors) + Gemini API              SNS sp-hephaestus-alerts ──► email
```

Two flows:
- **Images.** The backend validates the upload, converts it to WebP with `sharp`, creates three sizes (thumb 320 px, medium 1024 px, large 1920 px) and writes all three to S3. Users read images through CloudFront. The database stores only the `storage_key`; the URL is built when a listing is returned, from `S3_PUBLIC_BASE_URL`.
- **Embeddings for the assistant.** Every listing write sends a small signal to SQS. Lambda reads a batch of signals and runs the embedding job **once** for the whole batch, so the assistant finds the change within about a minute.

## 2. Resources

| Service | Name | Notes |
|---|---|---|
| S3 bucket | `sp-hephaestus-media-<name>-<ACCOUNT_ID>-eu-north-1-an` | Private, read only through CloudFront |
| CloudFront | `sp-hephaestus-media` (`d18t8forhteq99.cloudfront.net`) | Origin access control, no WAF |
| IAM user | `sp-hephaestus-backend` | Access key used by the backend on the VM |
| IAM inline policies | S3 access, `send-embed-queue` | |
| SQS | `sp-hephaestus-embed-queue` (Standard) | Visibility timeout 30 min, DLQ after 3 receives |
| SQS | `sp-hephaestus-embed-dlq` (Standard) | Dead-letter queue |
| Lambda | `sp-hephaestus-embed` | Node.js 22.x, 512 MB, 5 min timeout |
| SNS topic | `sp-hephaestus-alerts` | Email subscription, status Confirmed |
| CloudWatch alarm | `embed-dlq-not-empty` | Fires when the DLQ holds a message |

## 3. Environment variables

The backend reads them from `backend/.env` (development) or `~/app.env` on the VM (passed to the container by `compose.yaml`). Lambda reads them from its own environment configuration.

| Variable | Where | Meaning |
|---|---|---|
| `AWS_REGION` | backend | `eu-north-1`. Required when S3 or SQS is used |
| `AWS_S3_BUCKET` | backend | Turns on S3 image storage; empty means local disk |
| `S3_PUBLIC_BASE_URL` | backend | The CloudFront address, `https://d18t8forhteq99.cloudfront.net` |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | backend | Access key of `sp-hephaestus-backend` |
| `EMBED_QUEUE_URL` | backend | URL of the SQS queue; empty keeps the in-process embedding job |
| `DATABASE_URL` | Lambda | Supabase pooler connection string (port `6543`) |
| `GEMINI_API_KEY` | Lambda | Gemini key |
| `GEMINI_EMBED_MODEL` | Lambda | Must equal the backend value (`gemini-embedding-001`); a different model makes vectors incomparable |
| `DATABASE_MAX_CONNECTIONS` | Lambda | `1` |

The backend fails at startup if `AWS_S3_BUCKET` is set without `AWS_REGION` or `S3_PUBLIC_BASE_URL`, or if `EMBED_QUEUE_URL` is set without `AWS_REGION`.

## 4. S3 and CloudFront (listing images)

### 4.1 Bucket
- **Block all public access** is on.
- The bucket policy has one statement, for CloudFront, limited to this distribution:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "AllowCloudFrontServicePrincipal",
    "Effect": "Allow",
    "Principal": { "Service": "cloudfront.amazonaws.com" },
    "Action": "s3:GetObject",
    "Resource": "arn:aws:s3:::<BUCKET>/*",
    "Condition": { "ArnLike": { "AWS:SourceArn": "arn:aws:cloudfront::<ACCOUNT_ID>:distribution/<DISTRIBUTION_ID>" } }
  }]
}
```

The backend writes and deletes images with the IAM user's own permissions, not through the bucket policy, so blocking public access does not affect it.

### 4.2 IAM user `sp-hephaestus-backend`
S3 inline policy:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": "s3:ListBucket", "Resource": "arn:aws:s3:::<BUCKET>" },
    { "Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"], "Resource": "arn:aws:s3:::<BUCKET>/*" }
  ]
}
```

`ListBucket` takes the bucket ARN **without** `/*`.

SQS inline policy `send-embed-queue`:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": "sqs:SendMessage",
    "Resource": "arn:aws:sqs:eu-north-1:<ACCOUNT_ID>:sp-hephaestus-embed-queue"
  }]
}
```

### 4.3 CloudFront distribution `sp-hephaestus-media`
- **Origin:** the S3 bucket's regular address (not the website endpoint). Origin path empty.
- **Allow private S3 bucket access to CloudFront:** on. CloudFront adds the bucket policy statement above.
- **Origin settings** and **Cache settings:** the recommended ones for S3. Image files are named by UUID and never change, so long caching is safe.
- **WAF:** not enabled.
- The console may show a notice about `pricingplanmanager:ListSubscriptions`. It only concerns viewing flat-rate plans and does not block creating the distribution.

### 4.4 Pointing the backend at CloudFront
Set `S3_PUBLIC_BASE_URL` to the CloudFront address in `backend/.env` and `~/app.env`, then recreate the backend. If it still points at S3, image URLs return `403` because the bucket is private.

## 5. SQS

### 5.1 Dead-letter queue
SQS → Create queue: Standard, name `sp-hephaestus-embed-dlq`, defaults.

### 5.2 Main queue
SQS → Create queue: Standard, name `sp-hephaestus-embed-queue`.
- **Visibility timeout:** 30 minutes (at least 6 times the Lambda timeout).
- **Dead-letter queue:** enabled, `sp-hephaestus-embed-dlq`, **Maximum receives** `3`.

### 5.3 Why these settings
- A message is only a "something changed" signal. The data is in the database and the handler always reads the current state, so no update is lost, and losing one message is harmless.
- The 30-second batching window debounces bursts: many edits in a row run the Lambda once or twice.
- Three receives cover transient errors (Gemini 429, a busy database) while a real fault reaches the DLQ quickly.

## 6. Lambda `sp-hephaestus-embed`

### 6.1 Function
Lambda → Create function → Author from scratch: name `sp-hephaestus-embed`, Runtime `Node.js 22.x`, architecture `x86_64`, **Automatic permissions** (the generated role can write CloudWatch Logs only).

### 6.2 Build and upload the zip
```
cd backend && npm ci && npm run build:lambda
```
The output is `backend/dist/embed-lambda.zip` (about 0.3 MB) and the line `Handler: index.handler`. The script also imports the bundle in a folder without `node_modules`, which proves no heavy library such as `sharp` leaked in.

Console: Code tab → Upload from → .zip file → Save. Upload again only when the embedding code or `backend/knowledge/` changes. The console code viewer shows one long bundled `index.mjs`; that is expected, do not edit it there.

### 6.3 Configuration
- **Runtime settings:** Handler `index.handler`.
- **General configuration:** Memory `512 MB`, Timeout `5 min 0 sec`. The defaults (128 MB, 3 s) are too small.
- **Environment variables:** see section 3.

### 6.4 Role permission for SQS
The generated role does not read SQS. Add an inline policy `receive-embed-queue` to the Lambda's role:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes"],
    "Resource": "arn:aws:sqs:eu-north-1:<ACCOUNT_ID>:sp-hephaestus-embed-queue"
  }]
}
```

### 6.5 SQS trigger
Add trigger → SQS → `sp-hephaestus-embed-queue`:
- Batch size `10`, Batch window `30` seconds, Maximum concurrency `2` (the minimum AWS allows).
- **Report batch item failures: off.** The handler returns a count object (`embedded`, `unchanged`, `deleted`), not a per-message failure list, so turning it on can make every batch count as failed.

### 6.6 Behaviour of the handler
`backend/src/lambda/embed.ts` ignores the event contents, opens its own database client (`max` 1), runs `EmbeddingService.run()` once, logs `Embedding run { embedded, unchanged, deleted }`, and closes the client. Errors propagate, so SQS retries the batch. `run()` is idempotent: it hashes each listing's text and embeds only rows that changed.

### 6.7 Reading the logs
Open CloudWatch → Log groups → `/aws/lambda/sp-hephaestus-embed`. A log stream is one Lambda container, not one run, and consecutive invocations reuse a stream (only the first run of a container has an `INIT_START` line). Look for `Embedding run { ... }`.

## 7. CloudWatch alarm and SNS (dead-letter alerts)

1. **SNS** → Topics → Create topic: Standard, name `sp-hephaestus-alerts`.
2. In the topic, Create subscription: Protocol `Email`, your address. Confirm it from the email; the status must read `Confirmed`.
3. **CloudWatch** → Alarms → Create alarm → Select metric → SQS → Queue Metrics → `sp-hephaestus-embed-dlq` → `ApproximateNumberOfMessagesVisible`:
   - Statistic `Maximum`, Period `1 minute`.
   - Static, `Greater/Equal`, threshold `1`.
   - Missing data: **Treat missing data as good (not breaching)**, because an empty queue may report nothing.
   - Action on `In alarm`: the SNS topic `sp-hephaestus-alerts`.
   - Alarm name `embed-dlq-not-empty`.

## 8. Deployment on the VM

The VM pulls `main` with `~/deploy.sh`, which rebuilds only when `HEAD` changes. Environment variables live in `~/app.env`.

1. Merge the code into `main` through a merge request.
2. Let `~/deploy.sh` rebuild.
3. In `~/app.env`, set `S3_PUBLIC_BASE_URL` to the CloudFront address and `EMBED_QUEUE_URL` to the queue URL.
4. Recreate the backend:
```
cd ~/app && docker compose --env-file ~/app.env up -d --force-recreate backend
```
5. Check:
```
docker exec app-backend-1 printenv EMBED_QUEUE_URL
docker exec app-backend-1 printenv S3_PUBLIC_BASE_URL
docker logs app-backend-1
```
The log contains `Embedding job runs in Lambda via SQS`. With `EMBED_QUEUE_URL` empty, the in-process embedding job runs as before (at start-up and every 24 hours).

## 9. Code map

| What | File |
|---|---|
| Choose image storage (disk or S3) | `backend/src/modules/media/media.factory.ts` |
| Write and delete images on S3 | `backend/src/modules/media/media.s3-storage.ts` |
| Image processing, three sizes | `backend/src/modules/media/media.image.ts` |
| S3 and SQS settings | `backend/src/config.ts` (`s3Settings`, `embedQueueSettings`) |
| `EmbeddingTrigger` port | `backend/src/modules/housing/embedding-trigger.ts` |
| SQS adapter | `backend/src/modules/housing/embedding-trigger.sqs.ts` |
| Adapter factory | `backend/src/modules/housing/embedding-trigger.factory.ts` |
| Trigger calls (create, edit, status change, delete) | `backend/src/modules/housing/housing.service.ts` |
| Skip the in-process job when SQS is on | `backend/src/server.ts` |
| Lambda handler | `backend/src/lambda/embed.ts` |
| Slim embedding wiring shared by server, script and Lambda | `backend/src/modules/assistant/embedding/embedding.factory.ts` |
| Zip build | `backend/scripts/build-lambda.ts` (`npm run build:lambda`) |
| Variables passed to the container | `compose.yaml` |

The trigger is fire-and-forget: a failed send only logs `Embedding refresh enqueue failed:` and never fails the listing write. Image upload, delete and reorder do not call the trigger, because images are not part of the embedded text.

## 10. Verified results

- **Batching.** Creating and publishing 10 listings in about 18 seconds (about 20 messages) produced two Lambda runs: the first embedded the 10 new listings and the second reported `embedded: 0` because the data already existed. Two runs instead of one is because the batch size of 10 splits 20 messages into two batches; raising the trigger's batch size (for example to `100`) gathers them into one.
- **Embedding on create versus publish.** Creating or editing a listing gives `embedded: 1`. Publishing an existing listing gives `embedded: 0`, because status is not part of the embedded text and a draft is embedded when it is created.
- **Images.** The same image returns `200` through CloudFront (second request: `x-cache: Hit from cloudfront`) and `403` directly from S3.

## 11. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| A message is sent but Lambda never runs | Trigger disabled, or the role lacks SQS permissions | Check Configuration → Triggers; add the policy from 6.4 |
| Polling the queue shows nothing | Lambda already took and deleted the message, or it is in flight (hidden for 30 min) | Check `Messages available` and `Messages in flight` |
| A message sits in the DLQ and an alert email arrives | A batch failed 3 times | Read the error in CloudWatch, fix the cause (Gemini key, database URL), then use Start DLQ redrive |
| Backend log `Embedding refresh enqueue failed:` | `AccessDenied` or a wrong `AWS_REGION` | Check the `send-embed-queue` policy and the key on the VM |
| Images are broken in the app | `S3_PUBLIC_BASE_URL` still points at S3 | Set it to the CloudFront address and recreate the backend |
| Lambda: `Missing required environment variable: DATABASE_URL` | Environment variables not saved | Enter them again and Save |
| Log shows `Memory Size: 128 MB` | The memory setting was not saved | Set General configuration to 512 MB |
| Console says "Unable to retrieve source code" | An ad blocker or tracking protection blocks the viewer | Use a private window; running the function is not affected |

## 12. Rollback

- **Embeddings:** empty `EMBED_QUEUE_URL` and recreate the backend; the in-process 24-hour job runs again. The trigger can also be disabled under Lambda → Configuration → Triggers.
- **Images:** keep CloudFront. Going back to direct S3 URLs requires turning off Block public access and re-adding a public-read statement first.
