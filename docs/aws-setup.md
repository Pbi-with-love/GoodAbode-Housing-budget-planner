# Thiết lập AWS Lambda `sp-hephaestus-embed`

Mỗi lần tạo, sửa, đổi trạng thái hoặc xóa một listing, backend gọi bất đồng bộ Lambda `sp-hephaestus-embed` (eu-north-1). Lambda chạy `EmbeddingService.run()` một lần để trợ lý tìm được thay đổi trong khoảng một phút. Để trống `EMBED_LAMBDA_NAME` thì app chạy như cũ (job embedding trong tiến trình, 24 giờ một lần).

Không dán giá trị bí mật nào vào chat hoặc git.

## 0. Điều kiện trước

- Đã đổi (rotate) các bí mật bị lộ: mật khẩu DB và `GEMINI_API_KEY`. Chỉ đưa giá trị mới vào AWS.
- Lambda `sp-hephaestus-embed` đã tồn tại ở `eu-north-1`.
- User IAM `sp-hephaestus-backend` đã có quyền `lambda:InvokeFunction` trên Lambda này. Kiểm tra: IAM -> Users -> `sp-hephaestus-backend` -> Permissions.

## 1. Build file zip trên máy bạn

```
cd backend && npm ci && npm run build:lambda
```

Bạn sẽ thấy `dist/embed-lambda.zip (... MB)` và `Handler: index.handler`. File nằm ở `backend/dist/embed-lambda.zip` (nhỏ hơn 50 MB nên tải trực tiếp được).

## 2. Tải zip lên

Console -> Lambda -> `sp-hephaestus-embed` -> tab Code -> Upload from -> .zip file -> chọn file ở bước 1 -> Save.

## 3. Runtime settings

Tab Code -> Runtime settings -> Edit: Runtime `Node.js 22.x`, Handler `index.handler` -> Save.

## 4. Cấu hình chung

Configuration -> General configuration -> Edit: Timeout `5 min 0 sec`, Memory `512 MB` -> Save.

## 5. Biến môi trường

Configuration -> Environment variables -> Edit, thêm:

- `DATABASE_URL`: URL pooler của Supabase, cổng `6543`.
- `GEMINI_API_KEY`
- `GEMINI_EMBED_MODEL`: giống giá trị trên VM, mặc định `gemini-embedding-001`.
- `DATABASE_MAX_CONNECTIONS` = `1`

## 6. Chạy thử

Tab Test -> event `{}` -> Test. Kết quả có dạng `{ embedded, unchanged, deleted }`. Trong CloudWatch, log group `/aws/lambda/sp-hephaestus-embed` có dòng `Embedding run { ... }`.

## 7. Trên VM

- Thêm `EMBED_LAMBDA_NAME=sp-hephaestus-embed` vào `~/app.env`. `AWS_REGION` đã có sẵn.
- Sau khi merge vào `main` và chạy `~/deploy.sh` (mang theo phần `compose.yaml` truyền biến), chạy:

```
cd ~/app && docker compose --env-file ~/app.env up -d --force-recreate backend
```

## 8. Kiểm tra

```
docker exec app-backend-1 printenv EMBED_LAMBDA_NAME
docker logs app-backend-1
```

Lệnh đầu in `sp-hephaestus-embed`. Log có dòng `Embedding job runs in Lambda sp-hephaestus-embed`.

## 9. Demo từ đầu đến cuối

1. Tạo một listing. CloudWatch hiện `embedded: 1` trong khoảng một phút.
2. Thêm ảnh và publish listing.
3. Hỏi trợ lý về listing đó.

Lưu ý: chỉ publish thì log là `embedded: 0`, vì trạng thái và ảnh không nằm trong văn bản được embed (trạng thái được lọc lúc truy vấn). `embedded: 1` xuất hiện khi tạo hoặc sửa.

## 10. Bảo trì

- Build lại và tải lên zip mỗi khi `backend/knowledge/` hoặc code embedding thay đổi (Lambda đọc `knowledge/` từ trong zip).
- Rollback: để trống `EMBED_LAMBDA_NAME` rồi recreate backend. Job 24 giờ trong tiến trình sẽ chạy lại.
