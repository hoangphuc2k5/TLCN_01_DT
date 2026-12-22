# Đề xuất cấu hình triển khai (Deployment Recommendations)

Tài liệu này tổng hợp các đề xuất hạ tầng, runtime, cơ sở dữ liệu và vận hành cho **EduMoet** dựa trên kết quả kiểm toán của Agent 1, Agent 4, Agent 5, Agent 6 và Agent 9. **Không có cấu hình Production nào bị tự ý thay đổi.**

---

## 1. Kiến trúc triển khai khuyến nghị: Docker/VPS vs Vercel Serverless

Hệ thống hiện sử dụng các thành phần **stateful/dài hạn**: WebSocket (`/v1/ws/messages`), SSE (`/v1/api/notifications/stream`), background worker (`scripts/job-worker.js`), upload mặc định tối đa `10 MiB` (`FILE_MAX_BYTES=10485760`), và `EventBus`/`role-permission-cache` trong bộ nhớ tiến trình.

| Tiêu chí | VPS / Docker Compose (Khuyến nghị) | Vercel Serverless (`ExpressJS/vercel.json`) |
| :--- | :--- | :--- |
| WebSocket `/v1/ws/messages` | Hoạt động đầy đủ (`src/server.js`) | Không hỗ trợ (`api/index.js` bỏ qua `attachMessageGateway`) |
| SSE `/v1/api/notifications/stream` | Hoạt động ổn định qua Nginx unbuffered | Bị ngắt sau `maxDuration: 60s`, không đồng bộ giữa lambda |
| `job-worker.js` (email, purge file) | Chạy service `worker` riêng chia sẻ volume | Không chạy được trong Function; cần worker/cron ngoài |
| Upload file `10 MiB` | Hoạt động bình thường (`client_max_body_size 12m`) | Vượt giới hạn `4.5 MB` của Vercel Function → HTTP 413 |
| Region / Độ trễ VN ↔ DB | Đặt VPS ở Singapore / gần Atlas `ap-southeast-1` | Hiện chưa pin `regions` (mặc định `iad1` — Mỹ Đông!) |

### Nếu tiếp tục dùng Vercel (phương án phụ)
1. Bổ sung `"regions": ["sin1"]` trong [ExpressJS/vercel.json](file:///d:/KHOA_LUAN/code/TLCN_01_DT/ExpressJS/vercel.json) để khớp region MongoDB Atlas Singapore (`ap-southeast-1`).
2. Chuyển upload file sang **S3 presigned URLs** (tránh giới hạn `4.5 MB`).
3. Triển khai `scripts/job-worker.js` trên một container/VM nhỏ bên ngoài hoặc dùng dịch vụ queue/cron.
4. Chuyển WebSocket/SSE sang dịch vụ realtime quản lý hoặc tách `src/server.js` ra container riêng.

### Nếu triển khai Docker / VPS / Coolify (khuyến nghị)
- Deploy đồng bộ `backend`, `worker` và `frontend` từ cùng một tag `sha-<commit>` (không dùng floating `latest` khi rollback).
- Dùng **MongoDB Atlas replica set** (hoặc `mongo:7.0` nội bộ có auth + keyfile) đặt cùng khu vực mạng với backend.
- Đặt reverse proxy hỗ trợ **TLS + HTTP/2 + Brotli** (Caddy, Traefik hoặc Cloudflare) trước Nginx để tránh giới hạn **6 kết nối HTTP/1.1/origin** của trình duyệt khi mở nhiều tab SSE (`NET-03`).

---

## 2. Đánh giá khách quan về Redis

**Kết luận hiện tại: CHƯA cần thêm Redis** cho mô hình triển khai 1 node Docker/VPS hiện nay.

Các cơ chế hiện có đã an toàn và đủ nhẹ mà không cần thêm dịch vụ:
- `AuthThrottleService` dùng MongoDB `AuthAttempt` với TTL index (đã chia sẻ được giữa nhiều instance).
- `JobWorkerService` dùng MongoDB lease/heartbeat queue.
- `MessageRealtimeService` dùng JWT ticket stateless (không cần session store).
- `RolePermissionCacheService` là `Map` nhỏ trong RAM với single-flight atomic reload.
- `tenant.middleware.js` có `subdomainCache` TTL 60s / tối đa 500 entry.

Redis **không** giải quyết được các nút thắt chính đã phát hiện (lỗi WS 50s, thiếu gzip, HTTP/1.1 SSE slot exhaustion, unbounded query, N+1, thiếu index) nhưng lại thêm chi phí vận hành, backup và rủi ro cache invalidation.

**Các ngưỡng cụ thể để cân nhắc bổ sung Redis sau này:**
1. Mở rộng ngang lên **≥ 2 replica API stateful** (hoặc duy trì Vercel serverless): cần Pub/Sub cho WS/SSE (`notification.created`, `message.created`) và broadcast invalidate `role-permission-cache` / `subdomainCache`. *(Phương án không cần thêm hạ tầng ở quy mô vừa: **MongoDB Change Streams**, do hệ thống đã bật replica set `rs0`.)*
2. Lưu lượng bền vững **> 1.000 req/s** khi MongoDB CPU/IOPS bị bão hòa bởi `auth-throttle`, `findAuthUser` hoặc tổng hợp dashboard.
3. Bổ sung tính năng realtime phân tán (online presence, typing indicator, bộ đếm unread dùng chung).

---

## 3. Các bước bắt buộc khi triển khai bản tối ưu

### 3.1. Đồng bộ MongoDB Indexes (`sync-indexes.js`)
Vì production đặt `MONGO_AUTO_INDEX=false` mặc định và 3 index (`users.googleId_1`, `users.ssoSubject_1`, `notifications.emailState_1_createdAt_1`) đã chuyển sang `partialFilterExpression`, **bắt buộc chạy script migration an toàn** trước/khi rollout:

```bash
# Chế độ mặc định (an toàn): drop 3 legacy non-partial index cũ nếu tồn tại, rồi tạo toàn bộ index mới (KHÔNG tự drop custom index khác)
cd ExpressJS
npm run sync-indexes

# Chỉ thêm --prune khi đã kiểm tra danh sách index trên DB đích và muốn đồng bộ chính xác 100% theo schema Mongoose
npm run sync-indexes -- --prune
```

Script nằm tại [sync-indexes.js](file:///d:/KHOA_LUAN/code/TLCN_01_DT/ExpressJS/scripts/sync-indexes.js) và đã được copy vào [ExpressJS/Dockerfile](file:///d:/KHOA_LUAN/code/TLCN_01_DT/ExpressJS/Dockerfile).

> [!WARNING]
> **Lưu ý với volume `mongo_data` Docker đã khởi tạo trước đây:** [docker-compose.yml](file:///d:/KHOA_LUAN/code/TLCN_01_DT/docker-compose.yml) đã sửa host replica set từ `127.0.0.1:27017` sang `mongo:27017` (đúng cho volume mới). Nếu deploy trên volume `mongo_data` cũ đã init với `127.0.0.1:27017`, cần chạy **một lần** `rs.reconfig(...)` để đổi `host` thành `mongo:27017` (hoặc backup + recreate volume trong bảo trì).

### 3.2. Biến môi trường khuyến nghị (Production)
Dùng mẫu [ExpressJS/.env.production.example](file:///d:/KHOA_LUAN/code/TLCN_01_DT/ExpressJS/.env.production.example) (không hardcode secret):

- `NODE_ENV=production`
- `JWT_SECRET=<random >= 32 bytes>` (bắt buộc trong Compose)
- `TRUST_PROXY=1` (đặt đúng số hop reverse proxy tin cậy — hỗ trợ `'true'`, `'false'`, hoặc số nguyên `1`, `2`...; không mở thẳng port `8080` ra Internet)
- `MONGO_AUTO_INDEX=false`
- `MONGO_MAX_POOL_SIZE=25` (hoặc `5–10` nếu chạy serverless/nhiều replica để không vượt giới hạn Atlas)
- `MONGO_MIN_POOL_SIZE=2` (đặt `0` trên serverless)
- `MONGO_SERVER_SELECTION_TIMEOUT_MS=5000`, `MONGO_CONNECT_TIMEOUT_MS=5000`, `MONGO_SOCKET_TIMEOUT_MS=30000`, `MONGO_MAX_IDLE_TIME_MS=60000`
- `UV_THREADPOOL_SIZE=8` (8–16 tùy số vCPU, tránh `bcrypt` cost 12 làm nghẽn `fs`/`dns`)
- `NODE_OPTIONS=--max-old-space-size=<70-75% RAM container>` (ví dụ `768` cho container `1g`, `1536` cho `2g`)
- `FILE_STORAGE_DRIVER=s3` (khuyến nghị trên cloud) hoặc `local` kèm volume dùng chung `files_data:/app/storage/private` giữa `backend` và `worker`
- `ACCESS_LOG_ENABLED=true` (nếu muốn log access JSON gọn; mặc định production log 5xx JSON kèm `reqId`)

### 3.3. Hardening Docker / MongoDB / Nginx
- **MongoDB Auth (còn tồn tại — OPS-05):** `docker-compose.yml` hiện mới bind `127.0.0.1:27017` nhưng chưa bật `--auth` + keyfile để tránh phá vỡ setup local. Trên Production VPS tự quản MongoDB, **bắt buộc** bật `--auth`, tạo user app quyền tối thiểu (`readWrite` đúng DB), tạo keyfile cho `rs0`, và bỏ publish port `27017`/`8080` ra host (dùng `expose:` nội bộ).
- **Non-root Nginx (còn tồn tại — OPS-18):** [ReactJS/Dockerfile](file:///d:/KHOA_LUAN/code/TLCN_01_DT/ReactJS/Dockerfile) hiện dùng `nginx:stable-alpine` chạy bằng root trên port 80. Khuyến nghị chuyển sang `nginxinc/nginx-unprivileged:stable-alpine` lắng nghe port `8080` và cập nhật mapping Compose/ingress.
- **Resource & WiredTiger:** Giữ `mem_limit`/`cpus`, `--wiredTigerCacheSizeGB`, và `logging` rotation (`json-file`, `max-size: 10m`, `max-file: 3`) như đã cấu hình trong `docker-compose.yml`.

---

## 4. Chính sách lưu trữ dữ liệu (TTL Indexes — cần phê duyệt trước khi bật)

Các collection ghi nối thêm (append-only) sẽ tăng không giới hạn theo thời gian nếu không có chính sách archival/TTL (`DB-14`). Chưa tự ý thêm TTL để tránh xóa dữ liệu ngoài ý muốn.

| Collection | Đề xuất TTL / Retention | Ghi chú triển khai |
| :--- | :--- | :--- |
| `notifications` | `90–180 ngày` (`createdAt`) | Phù hợp cho thông báo đã cũ; giữ bản ghi nghiệp vụ gốc ở bảng liên quan |
| `materialdownloads` | `180 ngày` (`createdAt`) | Log truy cập (có IP/userAgent); cân nhắc export kho lạnh nếu cần kiểm toán lâu hơn |
| `jobs` | `30 ngày` (`finishedAt`, partial `status ∈ {SUCCEEDED, CANCELLED, SKIPPED}`) | Không ảnh hưởng job `QUEUED`/`RUNNING`/`FAILED` đang chờ xử lý |
| `auditlogs` | `180–365 ngày` hoặc export/archive định kỳ | Cần xác nhận quy định lưu vết học vụ trước khi bật TTL |

---

## 5. Vấn đề môi trường / CI-CD cần xử lý tiếp

1. **Drift `node_modules` / `package-lock.json` / `eslint`:**
   - `eslint` không có mặt trong cả `ExpressJS/node_modules` lẫn `ReactJS/node_modules` ở môi trường local (dù đã khai báo trong `package.json`), khiến `npm run lint` thất bại cục bộ.
   - Trong `ReactJS`, phiên bản cài trong `node_modules` bị lệch với `package.json`: `vite` đang là `5.4.21` (khai báo `^6.4.5`) và `react-router-dom` là `6.30.4` (khai báo `^7.18.4`). Khuyến nghị chạy `npm ci` sạch trên môi trường kiểm thử và rà soát migration `react-router-dom` v6 → v7 trước khi nâng cấp.
2. **Tối ưu CI (`.github/workflows/ci.yml`):**
   - Đã thêm cache Playwright và bỏ `docker pull` thừa trước khi tag `latest`.
   - Đề xuất bổ sung tiếp: Docker BuildKit cache (`type=gha`, `OPS-19`), `paths-ignore: ['docs/**', '**/*.md']` nếu phù hợp branch protection (`OPS-22`), quét lỗ hổng container bằng **Trivy** và pin digest base image (`OPS-25`), tách `/live` và `/ready` healthcheck (`OPS-26`).
3. **Khu vực chưa thể kiểm chứng trực tiếp trong môi trường audit:**
   - Docker CLI chưa cài trên máy host nên chưa thể chạy `docker compose up --build`, `nginx -t` trong container và test trực tiếp HTTP/2 + gzip + WSS qua Nginx.
   - Chưa chạy Lighthouse / Core Web Vitals thật trên trình duyệt sau khi deploy Production hoặc Load Test cường độ cao (cần chạy trên môi trường staging được phép).
