# Kết quả kiểm thử (Test Results)

Ngày chạy: `2026-12-22` trên nhánh `perf/system-performance-audit` (Node `v24.15.0`, npm `12.0.2`).

## 1. Tổng hợp kết quả

| Hạng mục | Lệnh chạy | Kết quả | Thời gian | Exit code |
| :--- | :--- | :--- | ---: | :---: |
| **Backend Unit & Integration Tests** | `ExpressJS`: `npm test` (`node --test --test-concurrency=1`) | **317 / 317 PASS** (0 fail, 0 skipped, 0 cancelled) | `143,928 ms` (baseline `160.5s`) | `0` |
| **Frontend Unit Tests** | `ReactJS`: `npm test` (`node --test tests/unit/*.test.js`) | **20 / 20 PASS** (0 fail) | `130.63 ms` | `0` |
| **Frontend Production Build** | `ReactJS`: `npm run build` (`vite build`) | **PASS** — `3,207 modules`, **0 cảnh báo**, 0 circular chunk | `6.83 s` (baseline `29.75s`) | `0` |
| **Migration Syntax Check** | `node --check ExpressJS/scripts/sync-indexes.js` | **PASS** | `< 1 s` | `0` |
| **Migration Isolated DB Test** | `syncAllIndexes()` trên `MongoMemoryServer` có sẵn 3 index non-partial cũ | **PASS** — đã drop `users.googleId_1`, `users.ssoSubject_1`, `notifications.emailState_1_createdAt_1`, tạo lại kèm `partialFilterExpression`, sync **57/57** model | `< 5 s` | `0` |
| **Compression Middleware Check** | `http.get` trực tiếp với `gzip`, `gzip;q=0`, không header, `/html` | **PASS** — `8,101 → 553 B`, `gzip;q=0` → `none`, `/html` giữ `text/html; charset=utf-8` | `< 1 s` | `0` |
| **Backend Lint** | `ExpressJS`: `npm run lint` | **KHÔNG CHẠY ĐƯỢC** — `eslint` chưa có trong `node_modules` | — | `1` |
| **Frontend Lint** | `ReactJS`: `npm run lint` | **KHÔNG CHẠY ĐƯỢC** — `eslint` chưa có trong `node_modules` | — | `1` |
| **Docker Compose / Nginx Runtime** | `docker compose` / `nginx -t` | **KHÔNG CHẠY ĐƯỢC** — Docker CLI chưa cài trên host | — | — |
| **Playwright E2E / Lighthouse** | `ReactJS/e2e/*.spec.js` (22 specs) | **Chưa chạy lại toàn bộ** sau đợt tối ưu (chỉ xác minh Playwright Chromium `chromium-1248` có sẵn) | — | — |

## 2. Lịch sử sửa lỗi kiểm thử trong quá trình tối ưu

- **Run 1 sau Batch A–D (trước bản sửa):** Backend `315 / 317 PASS`, 2 lỗi hồi quy được phát hiện ngay lập tức và đã sửa triệt để:
  1. `layers.test.js:62` — 3 service gọi thẳng `require('../../config/container').models.*`. Đã chuyển `countValidStudents` về `UserRepository`/`AttendanceRepository` và `reserveAvailableBook` về `ResourceRepository`.
  2. `http-boundary.integration.test.js:91` — `/v1/api/health` trả `200` khi DB ngắt kết nối. Đã đồng bộ logic trả `200`/`503` khớp `system.routes.js`.
- **Run 2 (targeted 5 test files):** `layers`, `http-boundary`, `message-realtime`, `realtime-events`, `shared-dto` → **21 / 21 PASS**.
- **Run 3 (final toàn bộ sau Agent 9 remediation):** **`317 / 317 PASS`**, `BE_TEST_EXIT=0` (log: `C:\Users\ADMIN\.gemini\antigravity\brain\bd07fd79-90a4-4216-b3d8-996e08a89bcb\.system_generated\steps\581\output.txt`).

## 3. Chi tiết kết quả Frontend Build (`dist/index.html`)

Các asset eager được tải ban đầu:
- `dist/assets/index-COUpsPN_.js`: `131.54 kB` (`45.80 kB` gzip)
- `dist/assets/vendor-react-B6tNoJz1.js`: `233.00 kB` (`76.98 kB` gzip)
- `dist/assets/vendor-utils-DCi2FShG.js`: `63.66 kB` (`24.34 kB` gzip)
- `dist/assets/index-B2FvQcfq.css`: `18.28 kB` (`3.78 kB` gzip)
- `dist/assets/icon-Do76l0EU.png`: `4.54 kB` (`4,535 B`)

Các chunk chính được lazy-load theo route/tab:
- `AppLayout-BlxnUArL.js`: `76.16 kB` (`23.37 kB` gzip)
- `Table-B0caq-so.js`: `157.50 kB` (`51.23 kB` gzip)
- `getAllowClear-BZga6iGY.js`: `166.33 kB` (`54.03 kB` gzip)
- `Pagination-CBdbFe9X.js`: `65.92 kB` (`18.49 kB` gzip)
- `ImportExcelButton-BQBieQqU.js`: `54.62 kB` (`19.25 kB` gzip)
- `ExamsPage-DXJYZqEr.js`: `20.68 kB` (`8.05 kB` gzip) + `ExamBuilderModal-ByIZqDyp.js`: `13.61 kB` (`5.16 kB` gzip)
- `DashboardPage-BaaA1PrC.js`: `20.22 kB` (`7.13 kB` gzip)
- `UsersPage-vHQWqR9a.js`: `11.14 kB` (`4.35 kB` gzip) + `RolesPage-D9aZm5sT.js`: `6.40 kB` + `SchoolTransfers-CKk7Ze4o.js`: `8.92 kB`

## 4. Ghi chú xác minh bảo mật, contract & hồi quy
- **Contract tests giữ nguyên:** `shared-dto.test.js` (`response.dto.js` JSON normalization) và `realtime-events.test.js` (`markMessageReadSave` phát `'message.created'`) đều PASS.
- **Bảo mật & phân quyền:** Không có thay đổi nào hạ thấp kiểm tra RBAC/tenant; bổ sung thêm `schoolId` filter trên `appointment.service.js` và `online-payment.service.js`, `safeSearchRegex` chống ReDoS trên 5 service, `CORS exposedHeaders` cho download cross-origin, `TRUST_PROXY` hỗ trợ `'true'`/`'false'`/hops và `X-Forwarded-Host $host` trên Nginx.
- **Cảnh báo nhỏ không gây fail trong log test:** `MongoNetworkError: read ECONNRESET` ở cuối test teardown khi `MongoMemoryReplSet` đóng kết nối (xuất hiện ở cả `bench-api-db.js` sau khi in JSON xong và `task-581`, exit code vẫn `0`).
