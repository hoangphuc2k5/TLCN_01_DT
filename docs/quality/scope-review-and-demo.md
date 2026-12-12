# Đối chiếu phạm vi và kịch bản demo

Cập nhật: 13/12/2026. Tài liệu này đối chiếu phạm vi đề tài với mã nguồn hiện tại và chuẩn bị kịch bản trình diễn. Có module/API trong repository không đồng nghĩa mọi nhánh nghiệp vụ đã được UAT hoặc xác nhận sẵn sàng production.

## 1. Ma trận phạm vi

| Nội dung trong phạm vi | Bằng chứng trong repository | Đánh giá để báo cáo |
| --- | --- | --- |
| Web đa trường: React, REST API Express.js, MongoDB | `ReactJS/src`, `ExpressJS/src`, `docker-compose.yml`, `README.md` | Đã có kiến trúc và ứng dụng chạy được theo hướng dẫn; kiểm tra môi trường triển khai riêng trước demo. |
| Nhóm người dùng và vai trò động | `README.md` phần tài khoản/roles; `ReactJS/src/features/roles`; `ExpressJS/src/tests/admin/permissions.integration.test.js` | Đã có role hệ thống, role tùy chỉnh và quyền resource/action. Demo ít nhất hai vai trò với phạm vi khác nhau. |
| Phạm vi cụm/trường/lớp/người dùng | `ExpressJS/src/middleware`, `ExpressJS/src/services/common/access-control`, các kiểm thử scope trong `ExpressJS/src/tests` | Có kiểm tra tại API; trình diễn bằng tài khoản hai trường và chứng minh tài khoản không đọc dữ liệu ngoài phạm vi. |
| Năm học, lớp, môn, phân công, thời khóa biểu | `ReactJS/src/features/classes`, `timetable`, `assignments`; `ExpressJS/src/routes/admin` | Có module tương ứng. |
| Điểm danh, điểm, hạnh kiểm, giáo án, hồ sơ | `ReactJS/src/features/attendance`, `grades`, `conduct`, `lesson-plans`, `student-documents`; test teacher/admin tương ứng | Có luồng học vụ chính; chỉ khẳng định các luồng đã được chạy qua kiểm thử/demo. |
| Bài tập trực tuyến và tệp nộp | `ReactJS/src/features/assignments`; `ExpressJS/src/tests/common/academics/homework.integration.test.js`; `ReactJS/e2e/online-assignments.spec.js` | Có backend và E2E riêng; nên demo liên tục giao → nộp → chấm → xem phản hồi. |
| Thi trực tuyến | `ReactJS/src/features/exams`; `docs/features/phase4-exam-lifecycle.md`; `ReactJS/e2e/exam-question-types.spec.js` | Có nhiều dạng câu hỏi, lượt làm, giới hạn thời gian, lưu/khôi phục bản nháp theo tài liệu và test. |
| Excel nhập/xuất; PDF/DOCX và lịch sử học tập | `ExpressJS/src/routes/common/files`; `ReactJS/src/features/student-documents`; `docs/features/phase3-transcript-history.md`; `ReactJS/e2e/transcript-docx.spec.js` | Có API/UI và minh chứng; mở tệp xuất trên dữ liệu demo để kiểm tra tiếng Việt/bố cục. |
| Học phí/thanh toán, tuyển sinh, thư viện, cơ sở vật chất, đơn nghỉ, lịch hẹn | `ReactJS/src/features/fees`, `admissions`, `library`, `facilities`, `leave`, `appointments`; `ExpressJS/src/routes/finance`, `operations`, `common` | Có chức năng tương ứng. Thanh toán thật và tích hợp bên ngoài chỉ tuyên bố sau UAT nhà cung cấp. |
| Thông báo, tin nhắn realtime, dashboard | `ReactJS/src/features/messages`, `dashboard`; `ExpressJS/src/routes/common/communication`, `platform`; `docs/features/phase3-realtime-messaging.md` | Có module; WebSocket/event bus hiện có giới hạn triển khai nhiều tiến trình theo README. |
| Backup/restore và tác vụ nền | `ExpressJS/src/utils/common/backup`, `ExpressJS/scripts/backup.js`, `ExpressJS/scripts/job-worker.js`; `docs/deployment/phase1-backup-restore.md` | Có công cụ backup/restore CLI và worker. Backup chưa là giao diện web/lịch tự động; làm demo riêng trên DB/thư mục tạm. |
| Unit, integration, E2E | `ExpressJS/src/tests`, `ReactJS/tests/unit`, `ReactJS/e2e`, scripts trong hai `package.json` | Có đủ các lớp kiểm thử trong phạm vi đề tài; kết quả của lượt kiểm tra cuối được ghi ở mục 4. |

### Ngoài yêu cầu bắt buộc đã nêu

- Lên lớp hàng loạt/chuyển cấp liên thông hồ sơ không được nêu cụ thể trong phạm vi. Chuyển từng học sinh hoặc tuyển sinh hiện có không thay thế quy trình lên lớp/chuyển cấp.
- Kiểm thử tải lớn, đánh giá bảo mật chuyên sâu, SMS/SSO/cổng thanh toán production không thuộc phạm vi chính; không kết luận đã đạt nếu chưa có kiểm chứng thực tế.

## 2. Kịch bản demo đề xuất (15–20 phút)

### Chuẩn bị

- Dùng database demo riêng chạy MongoDB replica set. Không trỏ seed vào database có dữ liệu cần giữ vì lệnh seed xóa và tạo lại dữ liệu demo.
- Khởi động backend/frontend theo README; xác nhận `/v1/api/health` hoạt động và cấu hình frontend gọi đúng API.
- Chuẩn bị tài khoản demo, lớp, năm học, bài tập/đề thi, hóa đơn và quan hệ phụ huynh–học sinh. Đồng hồ/hạn nộp phải phù hợp ngày demo.
- Nếu không có credential/callback đã xác minh, dùng luồng giả lập cho thanh toán và nói rõ đây là fixture/mock.

### Trình tự

1. **Đăng nhập và đa tenant (2 phút):** đăng nhập quản trị trường 1, mở danh sách học sinh/lớp; đăng nhập trường 2 và chỉ ra dữ liệu khác phạm vi.
2. **Dạy–học (4 phút):** giáo viên mở lớp, điểm danh hoặc nhập điểm, tạo bài tập/đề thi.
3. **Học sinh/phụ huynh (4 phút):** học sinh nộp bài hoặc làm bài thi; đổi sang tài khoản phụ huynh và xác nhận chỉ xem được hồ sơ của con.
4. **Hồ sơ học tập (3 phút):** xem lịch sử học tập, xuất PDF/DOCX hoặc Excel và mở tệp để kiểm tra dữ liệu.
5. **Nghiệp vụ hỗ trợ (3–5 phút):** chọn một luồng đã chuẩn bị tốt như tuyển sinh, học phí, thư viện hoặc đơn nghỉ. Tránh trình diễn quá nhiều menu rời rạc.
6. **Kiến trúc và giới hạn (1 phút):** nêu backup/restore CLI, worker riêng, cùng các tích hợp thật chưa UAT nếu hội đồng hỏi.

Ưu tiên trình diễn một chuỗi nghiệp vụ khép kín qua nhiều vai trò hơn là lướt qua tất cả chức năng. Checklist demo năm luồng và yêu cầu môi trường chi tiết nằm tại [demo-readiness-2026-09-27.md](demo-readiness-2026-09-27.md); tài liệu đó là báo cáo lịch sử, không đại diện cho lượt kiểm tra ngày cập nhật của tài liệu này.

## 3. Bằng chứng và giới hạn của lượt kiểm tra

Lượt regression cuối ngày 13/12/2026, trên nhánh `docs/scope-review-and-demo`, worktree từ `origin/Develop` tại `6c05078`:

| Kiểm tra | Lệnh | Kết quả |
| --- | --- | --- |
| Backend | `npm test` trong `ExpressJS` | 324/324 đạt, exit 0 |
| Frontend unit | `npm test` trong `ReactJS` | 22/22 đạt, exit 0 |
| Backend lint | `npm run lint` trong `ExpressJS` | Đạt, 0 warning |
| Frontend lint | `npm run lint` trong `ReactJS` | Đạt, 0 warning |
| Production build | `npm run build` trong `ReactJS` | Đạt; bundle `vendor-antd-form-fields` khoảng 636,54 kB |
| Playwright E2E | `npm run test:e2e` trong `ReactJS` | 72/72 đạt, exit 0 |

Đã sửa lỗi được phát hiện trong lượt E2E đầu: selector học sinh chuyển trường dùng danh bạ tenant nhưng dữ liệu directory chưa chọn trường `status`; hai assertion chuyển trường dùng sai tên fixture; hai kỳ vọng menu không khớp quyền role hiện hành. Các spec liên quan đạt lại trước khi chạy toàn bộ E2E 72/72.

Môi trường kiểm tra là Node.js `v24.15.0` / npm `11.12.1`; package backend khai báo Node `22.x`. Do đó, nên lặp lại CI trên Node 22 trước khi dùng kết quả này làm bằng chứng tương thích đúng phiên bản runtime. `npm ci` cũng báo 11 advisory backend (4 moderate, 2 high, 5 critical) và 7 advisory frontend (3 moderate, 3 high, 1 critical); chưa chạy `npm audit` để phân tích đường phụ thuộc và chưa tự cập nhật dependency.

Test backend có log `MongoNetworkError: ECONNRESET` lúc teardown của một số MongoMemoryServer, nhưng runner kết thúc exit 0 với 324 pass, 0 fail. Kết quả local không thay thế UAT người dùng, CI Node 22, kiểm thử tải lớn, đánh giá bảo mật chuyên sâu hay xác minh tích hợp production.

