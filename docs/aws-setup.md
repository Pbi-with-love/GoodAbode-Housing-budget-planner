# Thiết lập SQS -> Lambda `sp-hephaestus-embed`

Mỗi lần tạo, sửa, đổi trạng thái hoặc xóa một listing, backend chỉ gửi một tín hiệu nhỏ vào hàng đợi SQS `sp-hephaestus-embed-queue` (eu-north-1). Lambda `sp-hephaestus-embed` đọc tối đa 10 tín hiệu mỗi lô (hoặc những gì đến trong 30 giây) và chạy `EmbeddingService.run()` một lần cho cả lô, tối đa 2 lần chạy cùng lúc. Lô lỗi được trả về hàng đợi để thử lại; sau 3 lần nhận, nó rơi vào `sp-hephaestus-embed-dlq`. Để trống `EMBED_QUEUE_URL` thì app chạy như cũ (job embedding trong tiến trình, 24 giờ một lần).

Không dán giá trị bí mật nào vào chat hoặc git. Region luôn là `eu-north-1`.

## 0. Điều kiện trước

- Lambda `sp-hephaestus-embed` đã tồn tại với file zip, handler `index.handler`, timeout 5 phút, bộ nhớ 512 MB và 4 biến môi trường. Nếu chưa, làm phần "A. Lambda" ở cuối file trước.
- Đã đổi (rotate) các bí mật bị lộ: mật khẩu DB và `GEMINI_API_KEY`.

## 1. File zip đã tải lên

Không cần tải lại. Handler bỏ qua dữ liệu đầu vào, chạy một lần embedding và ném lỗi khi thất bại, đúng điều SQS cần. Chỉ tải lại khi `backend/knowledge/` hoặc code embedding thay đổi, hoặc để đồng bộ với `main`: `cd backend && npm ci && npm run build:lambda`, rồi tải lên như phần A.

## 2. Tạo DLQ

SQS -> Create queue:

- Type: Standard. Name: `sp-hephaestus-embed-dlq`. Giữ nguyên các cài đặt khác.
- Bấm Create, rồi sao chép ARN của hàng đợi.

## 3. Tạo hàng đợi chính

SQS -> Create queue:

- Type: Standard. Name: `sp-hephaestus-embed-queue`.
- Visibility timeout: `30 minutes`. Lý do: ít nhất gấp 6 lần timeout 5 phút của Lambda, để một tin nhắn không bị giao lại khi lần chạy vẫn đang diễn ra.
- Dead-letter queue: Enabled, chọn `sp-hephaestus-embed-dlq`, Maximum receives `3`.
- Bấm Create. Sao chép **URL** (`https://sqs.eu-north-1.amazonaws.com/<account-id>/sp-hephaestus-embed-queue`) và **ARN**.

## 4. Quyền của role Lambda: kiểm tra, thiếu thì thêm

- Lambda -> `sp-hephaestus-embed` -> Configuration -> Permissions -> bấm tên role (mở IAM).
- Trong Permissions policies, mở từng policy và tìm `sqs:ReceiveMessage`, `sqs:DeleteMessage`, `sqs:GetQueueAttributes` trên hàng đợi này (hoặc `*`). Role tạo với "automatic permissions" thường chỉ có CloudWatch Logs, nên nhiều khả năng đang thiếu.
- Nếu thiếu: Add permissions -> Create inline policy -> JSON. Cho phép 3 action trên với `Resource` là ARN của hàng đợi. Đặt tên `receive-embed-queue`.
- Cách khác: Attach policies -> `AWSLambdaSQSQueueExecutionRole`. Policy này cho phép mọi hàng đợi trong tài khoản.
- Tự kiểm tra: bước 5 báo lỗi nhắc đến `ReceiveMessage` nếu thiếu quyền. Khi đó quay lại bước này.

## 5. Thêm trigger

Lambda -> `sp-hephaestus-embed` -> Add trigger -> SQS:

- Queue `sp-hephaestus-embed-queue`. Activate trigger: bật.
- Batch size `10`. Batch window `30` giây. Maximum concurrency `2`.
- **Report batch item failures: để trống (không tick).** Nếu bật, Lambda đọc object đếm trả về như phản hồi lô không hợp lệ và coi cả lô là thất bại, mọi lô sẽ thử lại đến khi vào DLQ.
- Bấm Add. Ở Configuration -> Triggers, trạng thái chuyển thành `Enabled` sau khoảng một phút.

## 6. User backend

IAM -> Users -> `sp-hephaestus-backend` -> Permissions:

- Add permissions -> Create inline policy -> JSON. Cho phép `sqs:SendMessage` trên `Resource` là ARN hàng đợi. Đặt tên `send-embed-queue`.
- **Xóa inline policy cũ `invoke-embed-lambda`.** Backend không còn gọi trực tiếp Lambda.
- Giữ nguyên policy S3.

## 7. Trên VM

Sửa `~/app.env`:

- **Xóa dòng `EMBED_LAMBDA_NAME=...`.**
- Thêm `EMBED_QUEUE_URL=<URL ở bước 3>`. `AWS_REGION=eu-north-1` đã có sẵn và phải trùng region của hàng đợi.
- Sau khi merge vào `main` và chạy `~/deploy.sh`, chạy:

```
cd ~/app && docker compose --env-file ~/app.env up -d --force-recreate backend
```

Lưu ý: thứ tự deploy không quan trọng. Code cũ bỏ qua `EMBED_QUEUE_URL` và vẫn chạy job trong tiến trình.

## 8. Kiểm tra

```
docker exec app-backend-1 printenv EMBED_QUEUE_URL
docker exec app-backend-1 printenv EMBED_LAMBDA_NAME
docker logs app-backend-1
```

Lệnh đầu in URL hàng đợi, lệnh thứ hai không in gì. Log có dòng `Embedding job runs in Lambda via SQS`.

## 9. Demo

- Sửa nhanh 2 hoặc 3 listing. SQS -> hàng đợi -> Monitoring cho thấy số tin nhắn đã gửi.
- Khoảng 30 giây sau, CloudWatch `/aws/lambda/sp-hephaestus-embed` có **một** dòng `Embedding run { embedded: N, ... }` cho cả lô.
- Sau đó hỏi trợ lý. Chỉ publish thì log là `embedded: 0` như trước.
- Tùy chọn: SQS -> Send and receive messages -> gửi tay `{"reason":"listing-changed"}` rồi xem CloudWatch.

## 10. Khi có lỗi

- Tin nhắn trong `sp-hephaestus-embed-dlq` nghĩa là một lô đã thất bại 3 lần. Đọc lỗi trong CloudWatch, sửa nguyên nhân (khóa Gemini, URL DB), rồi vào DLQ -> Start DLQ redrive, trả về hàng đợi nguồn.
- Log backend `Embedding refresh enqueue failed:` thường là `AccessDenied`: kiểm tra bước 6 và `AWS_REGION`.

## 11. Rollback

Để trống `EMBED_QUEUE_URL` rồi recreate backend. Job 24 giờ trong tiến trình chạy lại. Có thể tắt trigger ở Lambda -> Configuration -> Triggers.

---

## A. Lambda

### A1. Build file zip trên máy bạn

```
cd backend && npm ci && npm run build:lambda
```

Bạn sẽ thấy `dist/embed-lambda.zip (... MB)` và `Handler: index.handler`. File nằm ở `backend/dist/embed-lambda.zip` (nhỏ hơn 50 MB nên tải trực tiếp được).

### A2. Tải zip lên

Console -> Lambda -> `sp-hephaestus-embed` -> tab Code -> Upload from -> .zip file -> chọn file ở bước 1 -> Save.

### A3. Runtime settings

Tab Code -> Runtime settings -> Edit: Runtime `Node.js 22.x`, Handler `index.handler` -> Save.

### A4. Cấu hình chung

Configuration -> General configuration -> Edit: Timeout `5 min 0 sec`, Memory `512 MB` -> Save.

### A5. Biến môi trường

Configuration -> Environment variables -> Edit, thêm:

- `DATABASE_URL`: URL pooler của Supabase, cổng `6543`.
- `GEMINI_API_KEY`
- `GEMINI_EMBED_MODEL`: giống giá trị trên VM, mặc định `gemini-embedding-001`.
- `DATABASE_MAX_CONNECTIONS` = `1`

### A6. Chạy thử

Tab Test -> event `{}` -> Test. Kết quả có dạng `{ embedded, unchanged, deleted }`. Trong CloudWatch, log group `/aws/lambda/sp-hephaestus-embed` có dòng `Embedding run { ... }`.
