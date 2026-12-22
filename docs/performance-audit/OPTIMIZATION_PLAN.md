# Kế hoạch tối ưu hiệu năng toàn hệ thống (EduMoet / TLCN_01_DT)

## 1. Mục tiêu và phạm vi

- **Nhánh làm việc:** `perf/system-performance-audit` (rẽ từ `Develop` local tại commit `b5f29f6`; lưu ý `Develop` local đang lệch với `origin/Develop` tại `e030315` — 126 commit local / 176 commit remote, và tồn tại worktree `.worktrees/application-performance` tại `b11f895`).
- **Ràng buộc an toàn:**
  - Không thay đổi nghiệp vụ, RBAC, tenant isolation hoặc làm mất dữ liệu.
  - Không đụng chạm các thay đổi đã staged sẵn của người dùng (`.agents/`, `.worktrees/`, chỉnh sửa favicon/brand-logo ở `ReactJS/index.html`, `ReactJS/src/layouts/AppLayout.jsx`, `ReactJS/src/styles/global.css`, `.codegraph/.gitignore`).
  - Không ghi/chỉnh sửa database local `school_management`. Toàn bộ benchmark DB chạy cô lập trên `MongoMemoryReplSet`.
  - Không tự động commit, push, merge, tạo PR hay deploy lên Production.

## 2. Phân công Multi-Agent (9 vai trò chuyên biệt)

| Agent | Vai trò | Phạm vi phụ trách | Chế độ |
| :--- | :--- | :--- | :--- |
| **Agent 1** | Architecture Auditor | Kiến trúc phân tầng, startup, container, routing, realtime, single-process state (`ARCH-01..ARCH-20`) | Read-only |
| **Agent 2** | Frontend Auditor | Toàn bộ `ReactJS/src/`, bundle Vite, rendering, waterfalls, memoization, polling (`FE-01..FE-31`) | Read-only |
| **Agent 3** | Backend Auditor | 48 controllers, 80 services, 48 DTOs, 10 utils, 6 scripts (`BE-01..BE-27`) | Read-only |
| **Agent 4** | Database Auditor | 57 Mongoose models (57 collections), 56 repositories, ESR index audit (`DB-01..DB-16`) | Read-only |
| **Agent 5** | Network & Caching Auditor | Compression, Cache-Control, SSE/WS, Nginx/Vercel, timeout/retry, đánh giá Redis (`NET-01..NET-23`) | Read-only |
| **Agent 6** | DevOps Auditor | Dockerfiles, `docker-compose.yml`, `nginx.conf`, `vercel.json`, CI/CD, env templates (`OPS-01..OPS-26`) | Read-only |
| **Agent 7** | Code Quality Auditor | Code dư thừa/trùng lặp, dead files, memory leak, độ phức tạp thuật toán (`CQ-01..CQ-29`) | Read-only |
| **Agent 8** | Testing & Benchmark | Benchmark cô lập trước/sau (`bench-api-db.js`), `explain("executionStats")`, build & test suites | Coordinator |
| **Agent 9** | Independent Reviewer | Kiểm tra chéo toàn bộ diff: bảo mật, cache staleness, race condition, regression, index migration | Read-only |

## 3. Quy trình 6 giai đoạn

1. **Giai đoạn 1 — Khảo sát:** 7 Agent kiểm toán song song rà soát mã nguồn Backend, Frontend, Database, Network/Cache, DevOps, Code Quality và lập danh mục đầy đủ module/route/API/collection.
2. **Giai đoạn 2 — Đo lường hiện trạng (Baseline):** Chạy `bench-api-db.js baseline` trên `MongoMemoryReplSet`, đo startup/require, `explain("executionStats")` cho 12 truy vấn nóng, độ trễ & payload HTTP cho 13 endpoint, build Vite và bộ unit/integration test nền.
3. **Giai đoạn 3 — Phân tích & phân loại:** Chuẩn hóa và khử trùng lặp phát hiện giữa 7 Agent theo 4 mức: **P0 (Critical)**, **P1 (High)**, **P2 (Medium)**, **P3 (Low)**, gắn mã nguồn cụ thể.
4. **Giai đoạn 4 — Trực tiếp tối ưu theo 5 Batch + Batch khắc phục review:**
   - **Batch A (Hạ tầng, P0 Realtime, Graceful Shutdown, DB Pool, Container):** Sửa WS heartbeat (`handleUpgrade` + `emit('connection')`), shutdown `gateway.close()` + `keepAliveTimeout`, xóa duplicate `phone-auth.service.js`, chặn trùng key & cache bound methods trong `container.js`, cấu hình pool/timeout/`autoIndex` DB, sửa `docker-compose.yml` (`api` alias, `mongo:27017` RS, `files_data` volume, `worker`, resource limits, log rotation, healthchecks, secret/binding hardening), tối ưu `ReactJS/nginx.conf`, `ExpressJS/Dockerfile`, `ExpressJS/.env.production.example`, `ReactJS/vercel.json`, `.github/workflows/ci.yml`.
   - **Batch B (Backend Middleware, SSE, RBAC Cache, Files, Jobs, Imports, Listeners):** Tạo `regex.util.js` & `compression.middleware.js`; sửa `app.js` (`TRUST_PROXY`, `cors`, gzip, `/v1/api/health`, default `private, no-store`, structured prod logs); sửa `error-handler.middleware.js`, `auth.middleware.js`, `system.repository.js`, `tenant.middleware.js` (subdomain TTL cache); chuyển SSE sang `Map<userId, Set<res>>`; sửa `role-permission-cache.service.js` & `role.service.js`; sửa `file.controller.js`, `file-upload.middleware.js`, `file-storage.service.js`; sửa `audit.middleware.js`, `mail.service.js` (`pool: true`), `job-worker.service.js`, `job.service.js`, `register-listeners.config.js`; thêm cap `sheetRows` + lazy `XLSX` + per-import `Map` cache trong `import/*`.
   - **Batch C (Backend Queries, Aggregations, N+1, Security, Lazy Deps):** Tối ưu `attendance`, `dashboard-analytics` (`$facet` + Mongo `$aggregate`), `dashboard-factory`, `dashboard`, `exam`, `teaching-schedule`, `student-transfer`, `fee`, `user`, `admin-extra`, `tenant`, `resource`, `cross`, `announcement`, `certificate`, `school-comparison`, `appointment`, `online-payment`, `data-scope`, `transcript-history`.
   - **Batch D (Database Indexes & Safe Migration Script):** Bổ sung/sửa compound & partial ESR indexes trên 30 model (không xóa dữ liệu, không tự thêm TTL phá hủy) + tạo `ExpressJS/scripts/sync-indexes.js` xử lý an toàn `IndexOptionsConflict` (code 85) cho 3 index chuyển sang partial.
   - **Batch E (Frontend `ReactJS/`):** Tối ưu `vite.config.js`, `index.html`, `global.css`, nén `src/Logo/icon.png`, lazy-load `AppLayout`/`RolesPage`/`SchoolTransfers`/`ExamBuilderModal`, sửa `http-client.js`, `auth.slice.js`, `App.jsx`, `AppLayout.jsx`, `NotificationBell.jsx`, `communication.api.js`, `files.api.js`, tách `<ExamCountdown>`, sửa `MessagesPage`, `LoginPage`, `VnpayReturnPage`, `FeeModals`, `AssignmentDialogs`, `AttendancePage`, `TimetablePage`/`DatedSchedulePanel`, `AdmissionsPage`, `MaterialsPage`, `StudentDocumentsPage`, `DashboardContent`, song song hóa mount waterfalls & thu hẹp `useSelector` trên 15+ trang.
   - **Batch F (Khắc phục 100% lỗi High & Medium từ Agent 9 Independent Review):** Sửa single-flight trailing reload trong `role-permission-cache.service.js`, thêm `exposedHeaders` CORS, giữ cap `1000` cho `STUDENT` và giữ `classHistory` trong `user.service.js`, chặn 401 handler trên `/auth/{login,google,sso,phone/,mfa}`, tạo `sync-indexes.js` + khai báo `@smithy/node-http-handler`, sửa `VnpayReturnPage` `visibilitychange`, rollback `available` trong `resource.service.js`, sửa gzip middleware (`q=0`, `headersSent`, untyped string), parse `TRUST_PROXY` `'true'/'false'` + `X-Forwarded-Host`, nâng timeout import `120000ms`, lowercase `sid` trong `attendance.service.js`, tách 2 `useEffect` `App.jsx` & bỏ duplicate dispatch `LoginPage.jsx`, chuyển `setYearsLoaded(true)` vào `finally`, `Promise.allSettled` ở bulk actions, sửa `SchoolTransfers` & `MessagesPage` monotonic `cursorRef`, bổ sung security headers trong `location /assets/` của `nginx.conf`.
5. **Giai đoạn 5 — Kiểm thử & Benchmark lại:** Chạy full `ReactJS` unit test + `vite build`, full `ExpressJS` `npm test`, test `sync-indexes.js` trên `MongoMemoryServer` có legacy non-partial index, và chạy lại `bench-api-db.js after` độc lập.
6. **Giai đoạn 6 — Kiểm tra chéo & Tổng hợp báo cáo:** Agent 9 kiểm tra chéo độc lập; khắc phục toàn bộ lỗi phát hiện được; lập 8 báo cáo trong `docs/performance-audit/`.

## 4. Hạng mục chủ đích hoãn lại (chờ phê duyệt nghiệp vụ / hạ tầng / PR riêng)

- **Chính sách TTL/Retention** (`auditlogs`, `notifications`, `materialdownloads`, finished `jobs`) — liên quan chính sách lưu trữ dữ liệu & pháp lý.
- **Dọn dead code & file thừa** (`controllers/common/auth.controller.js`, `system.controller.js`, `system.dto.js`, `AttendanceEntryPanel.jsx`, `AttendanceHistoryTable.jsx`, 3 SVG trong `dashboard/assets/figma/`, `@types/react{,-dom}`) — nên tách PR `chore:` riêng sau khi người dùng xác nhận.
- **Chuyển `response.dto.js` sang single-pass** — bị giữ lại để bảo toàn contract test `shared-dto.test.js` (`fromService` JSON normalization).
- **Tách event `message.read` riêng khỏi `message.created`** — bị giữ lại để bảo toàn contract test `realtime-events.test.js`; đã xử lý dedupe ở `MessagesPage.jsx`.
- **Stream upload qua đĩa / S3 presigned URLs & worker thread cho XLSX** — cần thay đổi kiến trúc/hạ tầng hoặc cấu hình S3.
- **Tái cấu trúc lớn (pagination server-side toàn bộ danh sách, colocate `ExamBuilderModal` keystrokes, chia sub-router `api.routes.js`, tách `school.scheduleRevision` lock)** — rủi ro hồi quy cao hơn, phù hợp làm ở đợt refactor riêng.
- **Đồng bộ `eslint` / `package-lock.json` & cập nhật CI BuildKit/Trivy/`nginx-unprivileged`** — thay đổi lockfile và hạ tầng CI cần quyết định của maintainer.
