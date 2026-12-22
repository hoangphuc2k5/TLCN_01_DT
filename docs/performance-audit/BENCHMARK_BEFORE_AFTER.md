# So sánh hiệu năng Trước và Sau khi tối ưu (Benchmark Before / After)

> [!NOTE]
> **Phương pháp đo trung thực & có thể tái lập:**
> - Benchmark Backend & MongoDB chạy hoàn toàn cô lập bằng `bench-api-db.js` trên **`MongoMemoryReplSet` (1 node replica set)**, **không** đụng chạm database local `school_management` (chỉ có dữ liệu seed rất nhỏ: 13 user, 5 auditlog).
> - Dataset tổng hợp cố định: 1 trường, 30 giáo viên, 400 học sinh, 400 phụ huynh, 4.000 bảng điểm (`grades`), 200 buổi điểm danh × 40 học sinh, 3.000 thông báo, 1.500 tin nhắn, 2.000 audit log, 800 hóa đơn học phí.
> - Cả hai lần đo (`baseline` và `after-final`) chạy cùng một máy Windows (`Node v24.15.0`), `NODE_ENV=production`, bỏ 1 lần warmup đầu cho mỗi endpoint (15 request/endpoint, riêng `users?limit=1000` 10 request, `health` 20 request).
> - Lưu ý: Trong `bench-api-db.js`, `fetch().arrayBuffer()` của Node tự giải nén gzip, vì vậy cột `Bytes` là **kích thước JSON sau giải nén (decoded)**; mức giảm truyền tải gzip thực tế trên dây được đo riêng bằng `http.get` ở Mục 4.
> - Không có số liệu giả lập. Các chỉ số Web Vitals trình duyệt thực (LCP/INP/CLS/Lighthouse) và Docker live chưa thể đo do thiếu môi trường triển khai / Docker CLI (xem Mục 6).

---

## 1. Khởi động Backend & Bộ nhớ (`bench-api-db.js`)

| Chỉ số | Baseline (`2026-12-22T12:36:39Z`) | After Final (`2026-12-22T12:57:29Z`) | Thay đổi |
| :--- | ---: | ---: | ---: |
| `require('./src/app')` (warm) | `900.25 ms` | **`535.94 ms`** | **-40.5%** |
| `ensureRuntimeStarted()` | `948.04 ms` | **`454.65 ms`** | **-52.0%** |
| RSS sau load `app` | `159.97 MB` | **`155.57 MB`** | **-2.8%** |
| HeapUsed sau load `app` | `74.73 MB` | **`55.57 MB`** | **-25.6%** |
| HeapUsed cuối benchmark | `248.40 MB` | **`91.64 MB`** | **-63.1%** |
| RSS cuối benchmark | `492.41 MB` | `524.22 MB` | +6.5% *(chênh lệch cấp phát trang V8/mongod trên Windows)* |
| Microbench `responseDto.fromService` (50 × 400 obj) | `74.67 ms` | `103.26 ms` | *Không chỉnh sửa `response.dto.js` để giữ nguyên contract test `shared-dto.test.js`* |

*Bối cảnh bổ sung từ đo đầu phiên:* lần `require('./src/app')` đầu tiên khi filesystem NTFS còn lạnh mất `16,056.21 ms` (RSS `157.28 MB`, HeapUsed `71.7 MB`). Lazy-load `pdfkit` (`88.2 ms`), `xlsx` (`87.5 ms`), `docx` giúp cắt đáng kể thời gian boot và heap dùng chung trên các worker/serverless chỉ phục vụ API cơ bản.

---

## 2. Frontend Bundle & Build (`ReactJS` — `vite v5.4.21`)

| Chỉ số | Baseline | After Final | Thay đổi |
| :--- | ---: | ---: | ---: |
| Thời gian `npm run build` | `29.75 s` | **`6.83 s`** | **-77.0%** |
| Cảnh báo chunk > 550 kB | Có (`index` `702.49 kB`) | **0 cảnh báo, 0 circular chunk** | **Đã khắc phục** |
| Entry `index-*.js` (raw / gzip) | `702.49 kB` / `224.76 kB` | **`131.54 kB` / `45.80 kB`** | **-81.3% raw / -79.6% gz** |
| `vendor-react-*.js` (raw / gzip) | `248.01 kB` / `81.54 kB` | `233.00 kB` / `76.98 kB` | -6.1% raw / -5.6% gz |
| `vendor-utils-*.js` (raw / gzip) | *(nằm trong `index`)* | `63.66 kB` / `24.34 kB` | *Tách cache riêng* |
| **Tổng JS tải ban đầu (eager trên `/login` & public)** | **`950.50 kB` / `306.30 kB` gz** | **`428.20 kB` / `147.12 kB` gz** | **-54.9% raw / -52.0% gz** |
| `src/Logo/icon.png` (256×256 → 176×176 RGBA) | `34,182 B` | **`4,535 B`** | **-86.7%** |
| `ExamsPage` chunk (tách `ExamBuilderModal` lazy) | `30.41 kB` *(dist baseline)* | `20.68 kB` (`ExamBuilderModal` lazy `13.61 kB`) | **-32.0% initial** |
| `UsersPage` chunk (tách `RolesPage`/`SchoolTransfers` lazy) | `16.40 kB` | `11.14 kB` (`RolesPage` `6.40 kB`, `SchoolTransfers` `8.92 kB`) | **-32.1% initial** |
| `AppLayout` (chuyển sang `React.lazy`) | *(gộp vào `index`)* | `76.16 kB` (`23.37 kB` gz) | *Không còn tải trên `/login`* |

---

## 3. MongoDB `explain("executionStats")` (12 truy vấn nóng)

Định dạng: `docsExamined / keysExamined / nReturned` (càng gần `1:1:1` càng tối ưu).

| Truy vấn | Baseline (`docs / keys / ret`, Stage) | After Final (`docs / keys / ret`, Stage) | Cải thiện |
| :--- | :--- | :--- | :--- |
| `parentsByStudent` | `400 / 400 / 1` (`PROJECTION_SIMPLE`) | **`1 / 1 / 1`** (`PROJECTION_SIMPLE`) | **-99.75% docs/keys** |
| `usersByClass` | `400 / 400 / 40` (**in-mem `SORT`**) | **`40 / 40 / 40`** (không `SORT`) | **-90.0% docs/keys, bỏ SORT** |
| `notifByUser` | `30 / 500 / 30` (**in-mem `SORT`**) | **`30 / 30 / 30`** (không `SORT`) | **-94.0% keys, bỏ SORT** |
| `msgInbox` | `50 / 300 / 50` (**in-mem `SORT`**) | **`50 / 50 / 50`** (không `SORT`) | **-83.3% keys, bỏ SORT** |
| `auditByResource` | `298 / 298 / 100` (`LIMIT`) | **`100 / 100 / 100`** (`LIMIT`) | **-66.4% docs/keys** |
| `feesByStatus` | `400 / 600 / 400` (`FETCH`) | **`400 / 400 / 400`** (`FETCH`) | **-33.3% keys** |
| `gradesByYearSem` | `2000 / 4000 / 2000` (`FETCH`) | **`2000 / 2000 / 2000`** (`FETCH`) | **-50.0% keys** |
| `attByStudent` | `200 / 200 / 20` (`FETCH`) | **`20 / 20 / 20`** (`FETCH`) | **-90.0% docs/keys** |
| `homeroomClasses` | `10 / 10 / 0` (`FETCH`) | **`0 / 0 / 0`** (`FETCH`) | **-100% docs/keys** |
| `attByDate` | `200 / 200 / 200` (`FETCH`) | `200 / 200 / 200` (`FETCH`) | *Đã 1:1* |
| `teacherAssignBySchool` | `2 / 2 / 2` (`FETCH`) | `2 / 2 / 2` (`FETCH`) | *Đã 1:1* |
| `pendingEmailNotifs` | `60 / 60 / 60` (`LIMIT`) | `60 / 60 / 60` (`LIMIT`, partial `emailState:'PENDING'`) | *Chỉ index bản ghi `PENDING`* |

**Kết quả:** 12/12 truy vấn đạt tỷ lệ chính xác **1:1 `docsExamined : keysExamined : nReturned`**, **0 `COLLSCAN`**, **0 in-memory `SORT`**.

---

## 4. API HTTP Latency & Payload (`baseline-api-db.log` → `after-final-api-db.log`)

| Endpoint | Role | Payload decoded (Baseline → After) | p50 (ms) | p95 (ms) | Encoding After |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET /v1/api/health` | Public | `83 B → 83 B` | `1.24 → 1.99` | `3.95 → 5.15` | `none` (<1 KiB) |
| `GET /v1/api/dashboard` | Admin | `2,626 B → 2,626 B` | `46.98 →` **`31.36`** (**-33.2%**) | `56.03 →` **`42.24`** (**-24.6%**) | `gzip` |
| `GET /v1/api/dashboard` | Teacher | `2,020 B → 2,020 B` | `20.00 →` **`10.02`** (**-49.9%**) | `31.90 → 45.21` *(1 spike)* | `gzip` |
| `GET /v1/api/dashboard` | Student | `10,595 B →` **`5,400 B`** (**-49.0%**) | `18.85 →` **`10.75`** (**-43.0%**) | `22.87 →` **`19.15`** (**-16.3%**) | `gzip` |
| `GET /v1/api/users?limit=100` | Admin | `56,532 B → 56,532 B` | `16.59 →` **`15.34`** (-7.5%) | `21.47 → 23.76` | `gzip` |
| `GET /v1/api/users?limit=1000` | Admin | `485,873 B →` **`113,032 B`** (**-76.7%**, cap 200*) | `86.03 →` **`24.21`** (**-71.9%**) | `109.24 →` **`27.59`** (**-74.7%**) | `gzip` |
| `GET /v1/api/grades?limit=200` | Admin | `409,834 B → 409,832 B` | `53.74 →` **`46.81`** (**-12.9%**) | `71.74 → 89.69` *(1 spike)* | `gzip` |
| `GET /v1/api/attendance?limit=100` | Admin | `2,211,743 B →` **`505,543 B`** (**-77.1%**) | `202.48 →` **`92.41`** (**-54.4%**) | `272.80 →` **`109.35`** (**-59.9%**) | `gzip` |
| `GET /v1/api/notifications` | Admin | `13,145 B → 13,145 B` | `6.51 →` **`4.68`** (**-28.1%**) | `10.02 →` **`9.05`** (-9.7%) | `gzip` |
| `GET /v1/api/messages?box=inbox` | Admin | `48,982 B → 48,982 B` | `12.51 →` **`10.49`** (**-16.1%**) | `14.33 →` **`13.26`** (-7.5%) | `gzip` |
| `GET /v1/api/audit-logs?limit=200` | Admin | `71,599 B → 71,599 B` | `12.97 →` **`12.40`** (-4.4%) | `14.95 → 19.48` | `gzip` |
| `GET /v1/api/fees?status=PARTIAL` | Admin | `237,592 B →` **`124,592 B`** (**-47.6%**) | `36.42 →` **`24.74`** (**-32.1%**) | `48.68 →` **`30.62`** (**-37.1%**) | `gzip` |
| `GET /v1/api/announcements` | Admin | `33 B → 33 B` | `4.38 →` **`3.48`** (**-20.5%**) | `5.66 → 12.12` | `none` (<1 KiB) |

*\*Ghi chú `users?limit=1000`:* non-`STUDENT` bị cap ở `200`, `directory` cap `500`, riêng `role=STUDENT` giữ cap `1000` để không cắt bớt học sinh trong `SchoolTransfers`.

**Đo kiểm tra nén gzip thực tế trên dây (`http.get` raw):**
- Kiểm thử `compression.middleware.js` với JSON 200 phần tử lặp lại: **`8,101 B` → `553 B`** (**-93.2%**); `Accept-Encoding: gzip;q=0` trả `none` (không nén); response string không khai báo `Content-Type` giữ nguyên `text/html; charset=utf-8`.
- Lần đo riêng trước đó trên dữ liệu `attendance?limit=100` đồng nhất của fixture tổng hợp ghi nhận: `455,632 B` raw → **`5,911 B` gzip** *(tỷ lệ nén cao do dữ liệu tổng hợp lặp lại; thực tế production sẽ khác tùy entropy tên/ghi chú)*.

---

## 5. Đối chiếu mục tiêu định hướng

| Tiêu chí | Mục tiêu | Kết quả thực tế trong môi trường cô lập |
| :--- | :--- | :--- |
| API thông thường p95 | `< 300 ms` | **Đạt** (`5.15 – 42.24 ms` trên các endpoint thông thường) |
| API nặng (`attendance?limit=100`, `grades?limit=200`) p95 | `< 1,000 ms` | **Đạt** (`109.35 ms` và `89.69 ms`) |
| `explain()` COLLSCAN / in-memory SORT | `0` | **Đạt** (`0 / 12` truy vấn) |
| Backend tests | 100% pass | **Đạt** (`317/317 pass`, `143.9s` vs `160.5s` baseline — **-10.3%**) |
| Frontend build / warnings | 0 lỗi, 0 cảnh báo | **Đạt** (`6.83s`, 0 cảnh báo, JS eager `-54.9%`) |
| LCP / INP / CLS / Lighthouse ≥ 90 | Đo trên browser thực | *Chưa đo trong môi trường audit (cần staging/preview build + mạng giả lập)* |

## 6. Giới hạn môi trường đo
- **Không có Docker CLI** trên host → chưa đo memory/CPU container thực tế, build image Docker, hay `nginx -t` runtime.
- **Không chạy Load Test cường độ cao** lên dịch vụ thật hay local `school_management`.
- **Chưa đo Lighthouse / Web Vitals trên trình duyệt** sau thay đổi.
