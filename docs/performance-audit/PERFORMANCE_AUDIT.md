# Báo cáo kiểm toán & tối ưu hiệu năng tổng thể (Performance Audit Report)

- **Dự án:** EduMoet / TLCN_01_DT (MERN Multi-Tenant School Management)
- **Ngày hoàn tất:** `2026-12-22`
- **Nhánh Git:** `perf/system-performance-audit` (rẽ từ `Develop` local tại `b5f29f6`; lưu ý `Develop` local lệch với `origin/Develop` tại `e030315` — 126 commit local / 176 commit remote)
- **Trạng thái Git:** **Chưa commit, chưa push, chưa merge, chưa tạo PR, chưa deploy.** Giữ nguyên 20 file đã staged từ trước của người dùng.

---

## 1. Tóm tắt phạm vi đã kiểm tra

| Agent / Vai trò | Phạm vi rà soát thực tế *(có giao thoa giữa các lớp)* |
| :--- | :--- |
| **Agent 1 — Architecture** | **107 file** (73 đọc toàn bộ + 34 route scan); lập danh mục 57 models, 56 repos, 80 services, 48 controllers, 48 dtos, 47 route files / **225 endpoints**, 8 middleware, 10 utils |
| **Agent 2 — Frontend** | **120 file** (115 trong `ReactJS/src/` + 5 config/infra); **30/30 feature modules**, **43 routes** |
| **Agent 3 — Backend** | **48/48 controllers**, **80/80 services**, **48/48 DTOs**, **10/10 utils**, **6/6 scripts** + context middleware/config/repos |
| **Agent 4 — Database** | **57/57 Mongoose models** (57 collections), **56/56 repositories** + bảng kiểm toán index đầy đủ 57 collection |
| **Agent 5 — Network & Caching** | **135 file** đọc trực tiếp + quét toàn repo + đánh giá khách quan Redis |
| **Agent 6 — DevOps** | **57 file** (Dockerfiles, Compose, Nginx, Vercel, CI/CD, env templates, docs; không lộ secret) |
| **Agent 7 — Code Quality** | **559 file** quét (`412` `ExpressJS/src`, `6` scripts, `115` `ReactJS/src`, `4` unit tests, `22` E2E specs) |
| **Agent 8 — Testing & Benchmark** | Benchmark cô lập `MongoMemoryReplSet`, 12 `explain("executionStats")`, 13 HTTP endpoints, Vite build, 317 BE + 20 FE tests, test `sync-indexes.js` & `compression.middleware.js` |
| **Agent 9 — Independent Review** | Kiểm tra chéo toàn bộ diff: phát hiện **8 High (P1)**, **8 Medium (P2)**, **13 Low (P3)** — **16/16 High & Medium đã sửa triệt để** |

---

## 2. Tổng hợp số lượng vấn đề & trạng thái xử lý

- **Tổng phát hiện thô từ 7 Agent kiểm toán:** **172 phát hiện** (có trùng lặp xuyên lớp giữa các góc nhìn):
  - **P0 — Critical:** `19` phát hiện thô
  - **P1 — High:** `62` phát hiện thô
  - **P2 — Medium:** `63` phát hiện thô
  - **P3 — Low:** `28` phát hiện thô
- **Sau hợp nhất & khử trùng lặp trong [PERFORMANCE_ISSUES.md](file:///d:/KHOA_LUAN/code/TLCN_01_DT/docs/performance-audit/PERFORMANCE_ISSUES.md) (`55` dòng hạng mục):**
  - **Đã xử lý hoàn toàn:** `31` hạng mục (bao gồm đa số lỗi P0/P1 trọng yếu nhất về WebSocket, graceful shutdown, duplicate module, ReDoS, bundle JS, ExamsPage render storm, NotificationBell polling, MongoDB indexes, `sync-indexes.js`, CORS/gzip/TRUST_PROXY, 16/16 lỗi High/Medium từ Agent 9).
  - **Đã xử lý một phần:** `18` hạng mục (ví dụ Compose thiếu `mongo --auth`, `import` chưa worker-thread/bulk `bcrypt`, `fee` chưa bỏ `$expr` qua cột mới, `BaseRepository` chưa mặc định `lean`, CI chờ BuildKit/Trivy).
  - **Hoãn / Chờ phê duyệt:** `6` hạng mục (chính sách TTL dữ liệu, `response.dto.js` bị ràng buộc bởi contract test, Vercel topology, Nginx non-root, drift `eslint`/`lockfile`, dọn backlog P3).

**Danh sách đầy đủ 130 file tracked đã chỉnh sửa + 3 file mới + 1 file trùng đã xóa:** xem [CHANGELOG.md](file:///d:/KHOA_LUAN/code/TLCN_01_DT/docs/performance-audit/CHANGELOG.md).

---

## 3. Các cải thiện hiệu năng đã kiểm chứng (Số liệu thực)

| Nhóm chỉ số | Trước tối ưu | Sau tối ưu | Mức cải thiện |
| :--- | :--- | :--- | :--- |
| **Backend `require('./src/app')` (warm)** | `900.25 ms` | **`535.94 ms`** | **-40.5%** |
| **Backend `ensureRuntimeStarted()`** | `948.04 ms` | **`454.65 ms`** | **-52.0%** |
| **Backend Heap (sau load / cuối bench)** | `74.73 MB` / `248.40 MB` | **`55.57 MB`** / **`91.64 MB`** | **-25.6% / -63.1%** |
| **MongoDB `explain()` (12 truy vấn nóng)** | `parents` 400:1, 3 truy vấn bị in-mem `SORT` | **12/12 đạt tỷ lệ 1:1, 0 `COLLSCAN`, 0 `SORT`** | **-33% → -100% docs/keys** |
| **`GET /v1/api/attendance?limit=100`** | `202.48 ms` p50 / `272.80 ms` p95 / `2.21 MB` | **`92.41 ms`** p50 / **`109.35 ms`** p95 / **`505 KB`** | **-54.4% / -59.9% / -77.1%** |
| **`GET /v1/api/users?limit=1000`** | `86.03 ms` p50 / `109.24 ms` p95 / `485.9 KB` | **`24.21 ms`** p50 / **`27.59 ms`** p95 / **`113.0 KB`** | **-71.9% / -74.7% / -76.7%** |
| **`GET /v1/api/fees?status=PARTIAL`** | `36.42 ms` p50 / `48.68 ms` p95 / `237.6 KB` | **`24.74 ms`** p50 / **`30.62 ms`** p95 / **`124.6 KB`** | **-32.1% / -37.1% / -47.6%** |
| **`GET /v1/api/dashboard` (Admin / Teacher / Student)** | `46.98` / `20.00` / `18.85 ms` p50 | **`31.36`** / **`10.02`** / **`10.75 ms`** p50 | **-33.2% / -49.9% / -43.0%** |
| **Gzip JSON mẫu (`http.get` raw)** | `8,101 B` | **`553 B`** | **-93.2%** |
| **Frontend `vite build`** | `29.75 s` (có cảnh báo >550 kB) | **`6.83 s`** (0 cảnh báo, 0 vòng lặp) | **-77.0%** |
| **Frontend eager initial JS (raw / gzip)** | `950.50 kB` / `306.30 kB` | **`428.20 kB`** / **`147.12 kB`** | **-54.9% / -52.0%** |
| **`src/Logo/icon.png`** | `34,182 B` | **`4,535 B`** | **-86.7%** |
| **Backend `npm test` (`317` tests)** | `160.5 s` (317/317 pass) | **`143.9 s`** (**317/317 pass**) | **-10.3%** |
| **Frontend `npm test` (`20` tests)** | `177 ms` (20/20 pass) | **`130.6 ms`** (**20/20 pass**) | **PASS** |

*Chi tiết đầy đủ:* [BENCHMARK_BEFORE_AFTER.md](file:///d:/KHOA_LUAN/code/TLCN_01_DT/docs/performance-audit/BENCHMARK_BEFORE_AFTER.md) và [TEST_RESULTS.md](file:///d:/KHOA_LUAN/code/TLCN_01_DT/docs/performance-audit/TEST_RESULTS.md).

---

## 4. Các vấn đề còn tồn tại & lý do chưa xử lý

- **Chính sách TTL/Retention** (`notifications`, `materialdownloads`, finished `jobs`, `auditlogs`): cần quyết định nghiệp vụ trước khi tự động xóa dữ liệu.
- **Tối ưu `response.dto.js` single-pass & tách event `message.read`**: bị giữ lại để bảo toàn contract test hiện hữu (`shared-dto.test.js` và `realtime-events.test.js`).
- **Docker MongoDB `--auth` + keyfile & Nginx non-root (`nginx-unprivileged`)**: cần đồng bộ secret/volume khi triển khai VPS, xem [DEPLOYMENT_RECOMMENDATIONS.md](file:///d:/KHOA_LUAN/code/TLCN_01_DT/docs/performance-audit/DEPLOYMENT_RECOMMENDATIONS.md).
- **Redis**: Đánh giá khách quan là **chưa cần** cho kiến trúc 1 node hiện tại (đã nêu ngưỡng kích hoạt cụ thể khi mở rộng ≥ 2 replica hoặc > 1.000 req/s).
- **Upload streaming / S3 presigned URLs & worker thread XLSX**: cần thay đổi hạ tầng/kiến trúc lớn hơn.
- **Dead code còn lại** (`controllers/common/auth.controller.js`, `system.controller.js`, `system.dto.js`, `AttendanceEntryPanel.jsx`, `AttendanceHistoryTable.jsx`, 3 SVG unused, `@types/react{,-dom}`): tách PR dọn dẹp riêng để tránh trộn diff hiệu năng.
- **Drift `eslint` & `ReactJS` lockfile** (`vite 5.4.21` vs `^6.4.5`, `react-router-dom 6.30.4` vs `^7.18.4`): không tự chạy `npm install` làm thay đổi lockfile ngoài phạm vi.

## 5. Phạm vi chưa thể kiểm chứng trực tiếp

- **Docker Compose / Nginx live runtime:** Máy host chưa cài Docker CLI nên chưa chạy `docker compose up --build` hoặc `nginx -t` trong container.
- **Core Web Vitals / Lighthouse trình duyệt thật (LCP, INP, CLS, điểm ≥ 90):** Chưa đo trên trình duyệt sau build Production / môi trường staging.
- **Playwright E2E (`22` specs) & Load/Stress test cường độ cao:** Chưa chạy lại bộ E2E đầy đủ và chưa thực hiện stress test trên môi trường staging được phép.
- **Production Vercel / Atlas / S3:** Không có quyền truy cập và không tác động môi trường thật.

---

## 6. Bộ 8 tài liệu báo cáo trong `docs/performance-audit/`

1. [PERFORMANCE_AUDIT.md](file:///d:/KHOA_LUAN/code/TLCN_01_DT/docs/performance-audit/PERFORMANCE_AUDIT.md) — Báo cáo kiểm tra tổng thể (tài liệu này)
2. [PERFORMANCE_ISSUES.md](file:///d:/KHOA_LUAN/code/TLCN_01_DT/docs/performance-audit/PERFORMANCE_ISSUES.md) — Bảng chi tiết 9 cột toàn bộ vấn đề
3. [OPTIMIZATION_PLAN.md](file:///d:/KHOA_LUAN/code/TLCN_01_DT/docs/performance-audit/OPTIMIZATION_PLAN.md) — Kế hoạch & phân công 9 Agent
4. [BENCHMARK_BEFORE_AFTER.md](file:///d:/KHOA_LUAN/code/TLCN_01_DT/docs/performance-audit/BENCHMARK_BEFORE_AFTER.md) — Đối chiếu số liệu Trước/Sau
5. [TEST_RESULTS.md](file:///d:/KHOA_LUAN/code/TLCN_01_DT/docs/performance-audit/TEST_RESULTS.md) — Kết quả kiểm thử & build
6. [CHANGELOG.md](file:///d:/KHOA_LUAN/code/TLCN_01_DT/docs/performance-audit/CHANGELOG.md) — Danh sách đầy đủ file thay đổi
7. [DEPLOYMENT_RECOMMENDATIONS.md](file:///d:/KHOA_LUAN/code/TLCN_01_DT/docs/performance-audit/DEPLOYMENT_RECOMMENDATIONS.md) — Đề xuất triển khai, Redis verdict, `sync-indexes`, TTL
8. [ROLLBACK_GUIDE.md](file:///d:/KHOA_LUAN/code/TLCN_01_DT/docs/performance-audit/ROLLBACK_GUIDE.md) — Hướng dẫn khôi phục an toàn (giữ nguyên file staged)
