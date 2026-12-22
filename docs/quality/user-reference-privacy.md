# Giới hạn thông tin cá nhân trong User reference

Đã sửa nhóm F1 của [báo cáo phân quyền](authorization-audit/README.md) trên nhánh `fix/user-reference-privacy`. Tám API bên dưới chỉ lấy `_id`, `name`, `code` khi populate User phục vụ hiển thị. Không còn trả kèm địa chỉ, điện thoại, ngày sinh, email, thông tin đăng nhập liên kết, lịch sử lớp hoặc các trường hồ sơ khác trong những reference này.

| API | User reference được giới hạn |
| --- | --- |
| `GET /announcements` | `createdBy` |
| `GET /attendance` | `teacherId`, `records.studentId` |
| `GET /grades` | `studentId`, `teacherId` |
| `GET /timetables` | `slots.teacherId` |
| `GET /leave-requests` | `requesterId`, `studentId`, `reviewedBy` |
| `GET /fees` | `studentId` |
| `GET /fees/debtors` | `studentId` |
| `GET /payments` | `studentId`, `recordedBy` |

Danh sách trường dùng chung nằm trong `ExpressJS/src/config/constants/user-reference.config.js`. Đây là phép chọn trường được phép lấy từ CSDL, thay vì xóa một danh sách trường nhạy cảm sau khi đã đọc toàn bộ hồ sơ. Vì vậy trường mới được thêm vào User không tự xuất hiện trong các reference này.

ID/tên/mã vẫn có cho bảng điểm, điểm danh, TKB, danh sách đơn, thông báo và biên nhận. Dữ liệu môn, lớp, năm học, điểm, trạng thái và khoản thu vẫn giữ nguyên hợp đồng đang dùng. Không đổi guard hay scope truy cập bản ghi. Người dùng tham chiếu đã bị xóa vẫn được trả `null`, không làm mất bản ghi chính.

Hồ sơ cá nhân, danh sách quản lý người dùng và học bạ dùng hợp đồng riêng theo quyền hiện có; không đổi `User.select`, `toJSON` hoặc DTO toàn cục. Các reference khác đã có phép chọn trường riêng, như danh bạ liên lạc, phân công dạy học và người tham gia lịch hẹn, tiếp tục dùng các trường cần thiết của luồng đó. Không có migration hoặc sửa dữ liệu lưu trữ.

## Kiểm thử hồi quy

`ExpressJS/src/tests/common/identity/user-reference-privacy.integration.test.js` kiểm tra bằng HTTP và CSDL replica set tạm:

1. Tác giả thông báo SYSTEM chỉ có trường hiển thị với quản trị, GV, HS, PH và HS trường khác.
2. Điểm danh, điểm và TKB giữ ID/tên/mã, vẫn giới hạn HS/PH vào bản ghi hợp lệ, đồng thời bỏ hồ sơ riêng của cả GV lẫn HS.
3. Đơn do HS/PH gửi chỉ chứa trường hiển thị của người gửi, học sinh và người duyệt.
4. School Admin đọc lịch sử thu không nhận hồ sơ Super Admin hoặc hồ sơ đầy đủ của học sinh.
5. Hóa đơn/công nợ được kiểm tra trực tiếp bằng dữ liệu hợp lệ; giữ số tiền, năm học và scope trường/con.
6. Thông tin cá nhân cần thiết vẫn có trong hồ sơ bản thân, quản lý học sinh và học bạ hợp lệ.
7. Tham chiếu người dùng đã bị xóa không gây lỗi và không ẩn bản ghi chính.

Assertion kiểm tra **đúng tập khóa** `_id`, `name`, `code` của reference, không chỉ kiểm tra vắng ba trường từng bị lộ. Dữ liệu giả còn có `bio`, tài khoản liên kết và lịch sử chuyển lớp để kiểm tra chúng cũng không bị đưa vào response.

Trước sửa, bộ kiểm thử mới có **6/7 ca thất bại** do reference chứa toàn bộ hồ sơ; ca giữ quyền đọc hồ sơ hợp lệ đã đạt. Sau sửa, **7/7 ca đạt**. Script `authorization-profile-observations.cjs` đã chuyển bốn ca tái hiện rò rỉ thành kiểm tra reference tối thiểu, đồng thời giữ bốn ca từ chối thao tác/file từ lần rà trước. Script và ma trận quyền cùng chạy **11/11 nhóm đạt**.

Chạy lại trong `ExpressJS`:

```powershell
$env:MONGOMS_VERSION='7.0.14'
node --test src/tests/common/identity/user-reference-privacy.integration.test.js
node --test --test-concurrency=1 scripts/quality/authorization-matrix.cjs scripts/quality/authorization-profile-observations.cjs
npm test
npm run lint
```

Trong `ReactJS`: `npm test`, `npm run lint`, `npm run build`. Kiểm tra UI dùng Playwright với backend fixture và cổng tách biệt, không dùng dữ liệu demo.

## Kết quả xác nhận

| Kiểm tra | Kết quả |
| --- | --- |
| Backend `npm test` | 532/532, không bỏ qua ca nào |
| Backend `npm run lint` | Đạt |
| Frontend `npm test` | 39/39 |
| Frontend `npm run lint` | Đạt, đã chạy lại sau khi sửa bước chờ của E2E |
| Frontend `npm run build` và kiểm tra giới hạn bundle | Đạt |
| Ma trận quyền và script privacy/file | 11/11 nhóm, 2.544 lượt gọi trong ma trận |
| Playwright: `attendance-parent-flow`, `grade-entry-grid`, `partial-leave-makeup` | 15/15 ca ở lượt chạy đầy đủ cuối cùng |

Lượt E2E đầu có một ca hết thời gian do mở dropdown lớp trong lúc trang tự chọn ngữ cảnh ban đầu; ca đó chạy riêng lại thành công. Đã bổ sung bước chờ ô điểm xuất hiện trước khi thao tác dropdown trong helper của bài test, rồi chạy lại cả ba spec đạt 15/15. Các assertion về lưu điểm và scope vẫn giữ nguyên.

Môi trường kiểm tra: Node 24.24.0, MongoDB Memory Server 7.0.14; E2E dùng các cổng 15175/18091 và CSDL tạm riêng. Bản sửa chưa được push, merge hay triển khai lên môi trường khác.

## Giới hạn

Bản sửa xử lý thông tin trả về của nhóm F1; không thay đổi hai quy tắc nghiệp vụ B1/B2 hoặc ngữ nghĩa vai trò custom đã được ghi riêng trong báo cáo rà soát. Các bảng và kết quả trong `authorization-audit/verification.json` là bằng chứng của snapshot trước sửa; kết quả nghiệm thu bản sửa là bảng phía trên.
