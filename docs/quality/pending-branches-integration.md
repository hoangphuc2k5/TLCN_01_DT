# Tích hợp các nhánh chưa có trong Develop

- Nhánh đích local: `refactor/consolidate-pending-branches`.
- Điểm bắt đầu: `origin/Develop` tại `b3c4e09` sau khi fetch remote.
- Worktree riêng: `D:/TLCN/TLCN_01_DT-pending-integration`.
- Không push, không tạo PR và không merge vào `Develop`/`main`.
- Không đưa các thay đổi chưa commit của worktree gốc vào bản tích hợp.

## Phạm vi và xử lý trùng lặp

Đối chiếu cả quan hệ tổ tiên Git và patch tương đương. Có 23 nhánh local còn patch riêng so với Develop; nhiều nhánh kế thừa cùng một chuỗi hoặc chứa bản cherry-pick/rebase của cùng tính năng. Không lấy tổng số commit của từng nhánh làm số thay đổi độc lập.

Chọn chuỗi 18 commit từ `test/student-role-audit` làm bản tích hợp chính; chuỗi trên `fix/sse-revocation-guardian-loans` có patch tương đương. Các biến thể từ nhánh trước đó được đối chiếu riêng: khác biệt chủ yếu do thích ứng với Develop mới hơn, gồm gom truy vấn đề thi, đồng bộ bài tập theo lô, chỉ mục fixture, lịch giảng dạy và giới hạn trường dữ liệu trả về. Giữ các cải tiến đã có trên Develop.

Bổ sung biên bản lịch sử `270083e` và thích ứng phần còn hữu ích của dashboard/shell `9d345f9`. Các commit lấy từ nguồn có trailer `cherry picked from commit` để truy vết.

## Nhánh nguồn local

| Nhánh | Commit đầu nhánh lúc đối chiếu |
| --- | --- |
| `feat/assessment-grade-targets` | `6272a59` |
| `feat/comprehensive-local-demo-data` | `63ee1bf` |
| `feat/grade-entry-grid` | `70f382a` |
| `feat/partial-teacher-leave-makeup-availability` | `69141d6` |
| `fix/academic-year-realtime-scope` | `bd4dadb` |
| `fix/attendance-teaching-scope` | `4dbcfb0` |
| `fix/exam-import-class-selection` | `13e4a99` |
| `fix/gradebook-score-details` | `1aa0c90` |
| `fix/inline-gradebook` | `132f5fe` |
| `fix/material-teaching-permissions` | `0bbba06` |
| `fix/sse-revocation-guardian-loans` | `522c2f3` |
| `fix/teacher-assignment-boundaries` | `0aaaa3e` |
| `fix/teacher-assignment-selectors` | `c925280` |
| `fix/teacher-read-scope` | `41f8bfb` |
| `fix/user-reference-privacy` | `fb0d6ad` |
| `test/comprehensive-authorization-audit` | `b5157b9` |
| `test/material-permission-audit` | `e8616da` |
| `test/post-privacy-authorization-audit` | `eea8cee` |
| `test/student-role-audit` | `697eb16` |
| `test/teacher-permission-audit` | `270083e` |
| `test/teacher-permission-followup` | `5a2fc25` |
| `test/teacher-permission-regression-audit` | `b268516` |
| `test/teacher-scope-final-audit` | `83e73ba` |

## Nguồn remote

`origin/refactor/role-dashboard-shell` có một patch chưa tương đương trên Develop (`9d345f9`). Các nhánh remote khác đã có patch tương đương hoặc chỉ khác commit merge. Nội dung của nhánh hiện tại ở worktree gốc `feat/school-vnpay-settings` đã có patch tương đương trên Develop nên không áp dụng lại.

## Quyết định khi xử lý conflict

1. **Thông báo SSE:** giữ HTTP 204 và `Cache-Control: no-store` khi chạy trên Vercel; ở môi trường khác dùng stream có kiểm tra phiên trước từng lần gửi và nhịp heartbeat, dọn listener khi thu hồi quyền hoặc mất kết nối. Kiểm thử hồi quy xác nhận nhánh Vercel không mở dispatcher và vẫn yêu cầu xác thực.

2. **Dashboard và bố cục:** bốn file từ bản refactor cũ đã chồng lên giao diện mới hơn trên Develop. Giữ menu thu gọn, mobile drawer, NotificationBell, nhật ký quản trị, tải lười và các sửa accessibility hiện tại. Tích hợp lại thống kê bổ sung, phân bố điểm, lọc lối tắt/mục cần xử lý theo quyền, skeleton khi tải và chọn menu theo ranh giới đường dẫn. Không đưa lại stylesheet và cấu trúc Ant Design cũ đã bị thay thế. Có E2E cho biểu đồ hiện tại cùng thống kê bổ sung và quyền lối tắt tùy chỉnh.

3. **Phạm vi dữ liệu thanh toán:** kết hợp danh tính hiển thị tối thiểu của bản sửa quyền riêng tư với phép chiếu hóa đơn đã có trên Develop (`title amount paidAmount status dueDate`). Kiểm thử xác nhận chính xác các trường của hóa đơn lồng trong lịch sử thanh toán.

4. **WebSocket:** kết hợp tái xác thực phiên với giới hạn kết nối/backpressure và điều kiện dừng replay khi socket đã đóng của Develop.

Các báo cáo audit đi kèm là bằng chứng lịch sử của nhánh nguồn, không phải kết quả chạy lại tại commit tích hợp. Kết quả xác minh bản tích hợp được ghi riêng bên dưới.

5. **Test heartbeat trên Node.js 22:** lượt `npm test` đầu phát hiện test chờ một timer `unref` nhưng socket giả không giữ event loop, kéo theo hai ca bị hủy. Bổ sung chờ có hạn và dọn timer/socket trong `finally` ở test; không thay đổi heartbeat production hoặc bỏ qua test. Nhóm 12 ca notification stream đã chạy lại thành công.

Nhánh nguồn và các worktree sẵn có không bị sửa hay đổi HEAD. Tích hợp bằng cherry-pick nên lệnh `git branch --no-merged` vẫn có thể liệt kê nhánh nguồn do SHA khác nhau; bảng trên ghi nhận phạm vi nội dung đã đối chiếu.

## Cô lập dữ liệu E2E khi chạy chung

Lượt E2E đầy đủ đầu tiên phát hiện 24 ca lỗi và 5 ca phụ thuộc không chạy: các spec được phát triển riêng trước đó dùng chung điểm, đề thi, yêu cầu thi lại, mật khẩu và phân công của fixture gốc. Các nguyên nhân được xử lý tại bộ kiểm thử:

- Tác vụ đồng bộ điểm dùng lớp, giáo viên và học sinh riêng, vì điểm có nguồn được ứng dụng bảo toàn khi nhập tay; không xóa nguồn điểm hoặc bỏ giới hạn ba điểm miệng để làm test xanh.
- Các nhóm học liệu, lựa chọn môn, thu hồi phân công và đọc dữ liệu dùng tài khoản riêng. Nhóm đọc dữ liệu dùng cả lớp riêng khi đổi năm học, tránh thu hồi phân công/đổi năm học của nhóm sau. Mật khẩu tài khoản mới tuân thủ chính sách tối thiểu 15 ký tự.
- Mã tài khoản/môn/lớp được tách theo worker để setup lại sau lỗi không xung đột bản ghi cũ.
- Kiểm thử nhắn tin tìm người nhận trong ô tìm kiếm, không phụ thuộc vị trí của người đó trong danh sách ảo khi các spec khác đã thêm tài khoản.
- Kiểm thử lựa chọn môn dùng assertion có chờ để danh sách ổn định sau khi đổi lớp, và tìm lớp bằng ô tìm kiếm thay vì giả định lớp luôn nằm trong vùng đầu của dropdown ảo.
- Kiểm thử lịch chọn đúng dòng yêu cầu môn Toán của giáo viên mẫu khi lớp có thêm phân công khác. Kiểm thử quản trị đối chiếu lựa chọn môn với danh mục API thay vì cố định chỉ hai môn.
- Các nhóm phân công dùng cả học sinh và lớp riêng để không phụ thuộc học sinh đã chuyển trường ở spec trước. Kiểm thử đổi năm học tái sử dụng năm học hợp lệ đã có; kiểm thử nghỉ theo tiết đợi phản hồi lịch và trạng thái điều khiển trước khi mở lựa chọn, thay vì đua với lần tải lịch do thay đổi ngày.
- Kiểm thử phụ huynh chọn đúng ngày điểm danh gốc khi các spec khác đã thêm phiên điểm danh. Fixture E2E tăng riêng ngân sách IP của các lượt xác thực từ loopback lên 1.000 trong cửa sổ hiện có, vì cả bộ nén hàng trăm lượt đăng nhập hợp lệ vào dưới mười phút. Giữ nguyên hạn mức theo tài khoản/MFA và toàn bộ mã giới hạn trong ứng dụng; các kiểm thử backend dùng cấu hình thật.

Giữ nguyên tiêu chí quyền, trạng thái HTTP và kiểm tra dữ liệu của các luồng. Không tăng số lần retry hoặc bỏ qua ca kiểm thử.

## Xác minh bản tích hợp

Môi trường: Node.js 22.24.0, MongoDB Memory Server riêng cho kiểm thử; E2E dùng Chromium và frontend production preview (`E2E_USE_PREVIEW=true`). Cài phụ thuộc bằng `npm ci` theo lockfile của từng ứng dụng.

| Kiểm tra | Kết quả |
| --- | --- |
| Backend `npm run lint` | Đạt, không có warning ESLint |
| Backend `npm test` (lượt cuối) | 573/573 đạt; 0 lỗi, 0 hủy, 0 bỏ qua |
| Backend `npm run test:coverage` | 573/573 đạt; 0 lỗi, 0 hủy, 0 bỏ qua; dòng 98,93%, nhánh 91,83%, hàm 96,08%; đạt ngưỡng CI |
| Backend `npm run test:coverage:business` | 573/573 đạt; 0 lỗi, 0 hủy, 0 bỏ qua; dòng 100%, nhánh 89,12%, hàm 99,34%; đạt gate 100% dòng nghiệp vụ |
| Frontend `npm run lint` | Đạt, không có warning ESLint |
| Frontend `npm test` | 39/39 đạt |
| Frontend `npm run build` | Đạt, 29,28 giây; postbuild budget đạt |
| Entry JavaScript | 26.312 / 100.000 byte; entry cùng modulepreload 493.371 / 600.000 byte |
| Frontend `npm run test:e2e` | 139/139 đạt trong một lượt đầy đủ (9,6 phút); 0 lỗi, 0 bỏ qua, retries = 0 |
| `git diff --check` | Đạt |

Lượt `npm test` cuối và hai lượt coverage đều chạy lại toàn bộ bộ test backend sau bản sửa heartbeat, thay cho kết luận từ lượt đầu bị hủy hai ca. Không chỉnh giảm ngưỡng coverage. Backend không khai báo script build riêng.
