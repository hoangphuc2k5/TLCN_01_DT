# Hướng dẫn khôi phục (Rollback Guide)

Mọi thay đổi của đợt tối ưu hiện nằm **chưa commit** trên nhánh `perf/system-performance-audit` (tạo từ `Develop` local tại `b5f29f6`).

> [!CAUTION]
> **Không** chạy `git reset --hard` hoặc `git checkout -- .` toàn bộ repo, vì working tree có chứa **20 file đã staged sẵn từ trước của người dùng** (`.agents/`, `.worktrees/`, `.codegraph/.gitignore`, và chỉnh sửa favicon/brand-logo trong `ReactJS/index.html`, `ReactJS/src/layouts/AppLayout.jsx`, `ReactJS/src/styles/global.css`).

---

## 1. Khôi phục nhanh một file hoặc nhóm file riêng lẻ

Dùng `git checkout -- <file>` (chỉ revert **unstaged** changes, **giữ nguyên** các file staged ở 3 file logo/HTML/CSS bằng cách tránh revert staged hunk — nếu muốn revert riêng phần unstaged của `AppLayout.jsx`/`global.css`/`index.html`, dùng `git restore --worktree --source=HEAD` chỉ cho các file không có staged edits, hoặc `git checkout -p` để bỏ từng hunk):

```powershell
# Kiểm tra diff trước khi rollback
git diff -- <path>

# Revert an toàn 1 file KHÔNG có thay đổi staged sẵn
git restore --worktree <path>

# Xem lại danh sách file staged cần bảo vệ
git diff --cached --stat
```

---

## 2. Khôi phục theo từng nhóm thay đổi (Batch)

### Nhóm A — Realtime WebSocket, Server Shutdown, Container, DB Pool & Hạ tầng
```powershell
git restore --worktree ExpressJS/src/config/realtime/realtime.config.js `
  ExpressJS/src/server.js `
  ExpressJS/src/config/container.js `
  ExpressJS/src/config/database/database.config.js `
  ExpressJS/src/services/common/phone-auth.service.js `
  docker-compose.yml `
  ReactJS/nginx.conf `
  ExpressJS/Dockerfile `
  ExpressJS/.env.production.example `
  ReactJS/vercel.json `
  .github/workflows/ci.yml
```
*Lưu ý:* File `ExpressJS/src/services/common/phone-auth.service.js` là bản trùng cũ đã bị xóa — nếu khôi phục đồng thời cả `container.js` thì không còn lỗi throw trùng key, nhưng nên giữ việc xóa file trùng này để tránh shadow `identity/phone-auth.service.js`.

### Nhóm B — Middleware, Compression, SSE, RBAC Cache, Files, Jobs, Imports, Listeners
```powershell
git restore --worktree ExpressJS/src/app.js `
  ExpressJS/src/middleware/common/http/error-handler.middleware.js `
  ExpressJS/src/middleware/common/security/auth.middleware.js `
  ExpressJS/src/middleware/common/security/tenant.middleware.js `
  ExpressJS/src/middleware/common/security/audit.middleware.js `
  ExpressJS/src/middleware/common/files/file-upload.middleware.js `
  ExpressJS/src/repository/common/platform/system.repository.js `
  ExpressJS/src/controllers/common/communication/notification.controller.js `
  ExpressJS/src/controllers/common/files/file.controller.js `
  ExpressJS/src/services/common/identity/role-permission-cache.service.js `
  ExpressJS/src/services/admin/role.service.js `
  ExpressJS/src/services/common/files/file-storage.service.js `
  ExpressJS/src/services/common/communication/mail.service.js `
  ExpressJS/src/services/common/platform/job-worker.service.js `
  ExpressJS/src/services/admin/job.service.js `
  ExpressJS/src/config/events/register-listeners.config.js `
  ExpressJS/src/services/common/files/import/context.js `
  ExpressJS/src/services/common/files/import/users.handlers.js `
  ExpressJS/src/services/common/files/import/grades.handlers.js `
  ExpressJS/src/services/common/files/import/attendance.handlers.js `
  ExpressJS/src/services/common/files/import/fees.handlers.js `
  ExpressJS/package.json
# Xóa 3 file mới tạo nếu rollback toàn bộ nhóm B & D:
# Remove-Item ExpressJS/src/utils/common/http/regex.util.js, ExpressJS/src/middleware/common/http/compression.middleware.js, ExpressJS/scripts/sync-indexes.js
```

### Nhóm C — Queries, Aggregations, N+1, Security, Lazy Dependencies
```powershell
git restore --worktree ExpressJS/src/repository/teacher/attendance.repository.js `
  ExpressJS/src/services/teacher/attendance.service.js `
  ExpressJS/src/services/common/platform/dashboard-analytics.service.js `
  ExpressJS/src/repository/common/platform/dashboard-analytics.repository.js `
  ExpressJS/src/repository/common/platform/dashboard.repository.js `
  ExpressJS/src/services/common/platform/dashboard-factory.service.js `
  ExpressJS/src/services/common/platform/dashboard.service.js `
  ExpressJS/src/repository/common/academics/exam.repository.js `
  ExpressJS/src/services/common/academics/exam.service.js `
  ExpressJS/src/services/common/scheduling/teaching-schedule.service.js `
  ExpressJS/src/services/admin/student-transfer.service.js `
  ExpressJS/src/services/finance/fee.service.js `
  ExpressJS/src/repository/finance/fee.repository.js `
  ExpressJS/src/repository/admin/user.repository.js `
  ExpressJS/src/services/admin/user.service.js `
  ExpressJS/src/services/admin/admin-extra.service.js `
  ExpressJS/src/services/admin/tenant.service.js `
  ExpressJS/src/repository/common/platform/resource.repository.js `
  ExpressJS/src/services/common/platform/resource.service.js `
  ExpressJS/src/services/common/shared/cross.service.js `
  ExpressJS/src/services/common/communication/announcement.service.js `
  ExpressJS/src/services/admin/certificate.service.js `
  ExpressJS/src/services/admin/school-comparison.service.js `
  ExpressJS/src/services/common/scheduling/appointment.service.js `
  ExpressJS/src/services/common/payments/online-payment.service.js `
  ExpressJS/src/services/common/access-control/data-scope.service.js `
  ExpressJS/src/services/admin/transcript-history.service.js
```

### Nhóm D — Database Indexes (30 Models)
```powershell
git restore --worktree ExpressJS/src/models/
```
*Quy trình rollback MongoDB nếu đã chạy `npm run sync-indexes` trên môi trường đích:*
- Không có dữ liệu document nào bị xóa hay đổi cấu trúc schema trong đợt này.
- Các index mới có thể giữ nguyên (an toàn cho code cũ) hoặc xóa chọn lọc bằng `db.<collection>.dropIndex('<name>')` nếu cần giảm chi phí ghi/RAM.
- Nếu rollback code có `MONGO_AUTO_INDEX=true` về commit cũ trên DB đã tạo 3 partial index (`users.googleId_1`, `users.ssoSubject_1`, `notifications.emailState_1_createdAt_1`), cần drop 3 partial index đó trước để tránh `IndexOptionsConflict` (code 85):
  ```js
  db.users.dropIndex('googleId_1');
  db.users.dropIndex('ssoSubject_1');
  db.notifications.dropIndex('emailState_1_createdAt_1');
  ```

### Nhóm E — Frontend (`ReactJS/`)
- Với các file **không** có staged edits: dùng `git restore --worktree ReactJS/vite.config.js ReactJS/src/Logo/icon.png ReactJS/src/main.jsx ReactJS/src/App.jsx ReactJS/src/config/http-client.js ReactJS/src/store/auth.slice.js ReactJS/src/components/ ReactJS/src/services/ ReactJS/src/features/`.
- Với 3 file **có** staged brand-logo edits (`ReactJS/index.html`, `ReactJS/src/layouts/AppLayout.jsx`, `ReactJS/src/styles/global.css`): dùng `git checkout -p <file>` để chỉ hoàn tác hunk tối ưu, giữ lại phần staged logo/favicon.

---

## 3. Rollback sau khi triển khai Production (Docker / GHCR)

1. Pin lại tag ảnh `sha-<previous-commit>` trên máy chủ triển khai cho cả 3 dịch vụ `backend`, `worker`, `frontend`.
2. Giữ nguyên volume `files_data` và database — không có schema migration phá hủy nên không cần restore DB khi rollback code.
3. Nếu đã nâng cấp `mongo_data` replica set từ `127.0.0.1:27017` lên `mongo:27017`, giữ nguyên `mongo:27017` (tốt hơn và không ảnh hưởng code cũ khi chạy trong Compose).

---

## 4. Kiểm tra xác nhận sau rollback

```powershell
Push-Location ExpressJS; npm test; Pop-Location
Push-Location ReactJS; npm test; npm run build; Pop-Location
git status --short
```
Kiểm tra lại `/v1/api/health`, đăng nhập (password/Google/OTP), SSE thông báo, WebSocket tin nhắn, upload/download file và danh sách học sinh/chuyển lớp.
