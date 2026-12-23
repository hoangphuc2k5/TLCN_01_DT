# Thu hồi SSE và kiểm tra liên kết phụ huynh khi đọc phiếu mượn

Đã sửa hai lỗi S1/S2 của [lượt rà sau bản sửa hồ sơ](post-privacy-authorization-audit.md) trên nhánh `fix/sse-revocation-guardian-loans`, rẽ từ `origin/Develop` tại `bdd5454`. Các bản sửa local trước được khôi phục trên nhánh riêng; không viết hoặc merge vào Develop/main.

## SSE

Middleware lưu một snapshot bất biến của phiên đã xác thực trước khi loại `security` khỏi người dùng đưa xuống controller. Snapshot chỉ có ID, phiên bản phiên, vai trò, trường và cụm; không chứa thông tin bảo mật của tài khoản. WebSocket và HTTP dùng chung hàm tạo snapshot.

Luồng SSE dùng lại bộ xác nhận phiên hiện có của realtime để kiểm tra:

- Tài khoản còn hoạt động, không bị buộc đổi mật khẩu.
- Phiên bản phiên còn khớp sau reset mật khẩu.
- Vai trò còn hoạt động và còn thuộc phạm vi tài khoản.
- Vai trò, trường và cụm vẫn khớp snapshot lúc mở luồng.

Các lần ghi được xếp hàng riêng cho từng kết nối. Mỗi lần ghi kiểm tra lại quyền, gồm cả khung khởi tạo, nội dung thông báo và heartbeat. Nếu kiểm tra quyền hoặc ghi dữ liệu thất bại, luồng đóng và dọn tài nguyên. Thông báo đã vào hàng chờ không được ghi tiếp khi phiên đã bị thu hồi.

Kết nối nhàn rỗi được kiểm tra qua heartbeat 25 giây. Bộ kiểm thử dùng cùng handler với chu kỳ nội bộ ngắn để xác minh việc thu hồi mà không phải chờ 25 giây mỗi ca. Người dùng hợp lệ vẫn nhận đúng thông báo của mình, đúng thứ tự và qua nhiều heartbeat.

Giữ các tối ưu mới của Develop: một dispatcher chung, một bộ đếm heartbeat, giới hạn kết nối đồng thời mỗi người dùng (`SSE_MAX_STREAMS_PER_USER`, mặc định 5). Dispatcher/timer được tháo khi không còn kết nối; đóng một phiên không đóng các phiên hợp lệ của người dùng khác.

Mã chính:

- `ExpressJS/src/utils/common/communication/notification-stream.util.js`
- `ExpressJS/src/utils/common/identity/session-snapshot.util.js`
- `ExpressJS/src/middleware/common/security/auth.middleware.js`
- `ExpressJS/src/controllers/common/communication/notification.controller.js`

## Thư viện

`listLoans` dùng `personalStudentIds` cùng school scope thay vì tin trực tiếp `parentOf`. Phụ huynh chỉ đọc phiếu của tài khoản còn là học sinh cùng trường, còn liên kết với mình. Khi một con đã đổi sang vai trò giáo viên, cả phiếu cũ và phiếu nhân viên mới của tài khoản đó đều không còn thuộc phạm vi đọc hiện tại của phụ huynh. Nếu vẫn còn con khác hợp lệ thì phiếu của con đó tiếp tục hiển thị.

Học sinh vẫn đọc được phiếu của mình; thủ thư vẫn đọc được phiếu học sinh và nhân viên theo quyền thư viện. Không xóa liên kết hoặc sửa phiếu lưu trong CSDL; bản sửa tác động đến việc xác định quyền đọc tại thời điểm yêu cầu.

Mã chính: `ExpressJS/src/services/common/platform/resource.service.js`.

## Kiểm thử

`src/tests/common/identity/session-guardian-scope.integration.test.js` có 10 ca HTTP/CSDL: phiên có phiên bản khác 0, heartbeat hợp lệ, lọc người nhận, khóa tài khoản, reset mật khẩu, vô hiệu hóa vai trò, thu hồi khi nhàn rỗi, đổi vai trò/trường, thu hồi trong lúc kiểm tra đang chờ, giới hạn kết nối và phạm vi phiếu mượn của phụ huynh/học sinh/thủ thư.

`src/tests/common/communication/notification-stream.unit.test.js` có 12 ca về snapshot, lỗi quyền khi mở luồng, khoảng chờ trước khung khởi tạo, client đóng sớm, lỗi tra cứu quyền/kết nối/ghi/đóng, kiểm tra heartbeat chậm và dọn listener. Hai utility mới được kiểm tra đạt 100% dòng.

Script `post-privacy-scope-observations.cjs` đã chuyển các ca xác nhận lỗi sang yêu cầu đóng luồng/ẩn phiếu nhân viên, đồng thời giữ các đối chứng về tải file hồ sơ, học bạ và xuất Excel sau khi bỏ liên kết phụ huynh. Những kiểm tra này chạy trên CSDL tạm riêng.

Chạy lại trong `ExpressJS`:

```powershell
$env:MONGOMS_VERSION='7.0.14'
node --test src/tests/common/identity/session-guardian-scope.integration.test.js src/tests/common/communication/notification-stream.unit.test.js
node --test --test-concurrency=1 scripts/quality/post-privacy-scope-observations.cjs scripts/quality/authorization-profile-observations.cjs
npm test
npm run lint
npm run test:coverage:business
```

Trong `ReactJS`: `npm test`, `npm run lint`, `npm run build`.

## Tích hợp và phạm vi

Develop có thay đổi hiệu năng, SSE, tuyển sinh và kiểm thử mới so với lần rà trước. Khi khôi phục các commit local, đã giữ batching truy vấn lượt thi cùng các trường đồng bộ điểm, đồng bộ bài tập theo đợt, cache tra cứu đơn nghỉ có phân biệt tiết, memo giao diện và giới hạn socket/buffer cùng kiểm tra thu hồi WebSocket. Các luồng UI tương ứng được đưa vào kiểm tra tích hợp.

Đã bổ sung đối chứng cho các nhánh từ commit local cũ khi kiểm tra gate coverage mới của Develop: đồng bộ điểm miệng chưa có vị trí cột, bảo toàn bảng đã đủ cột, rollback dữ liệu điểm nhập sai và metadata JSON của import đề thi. Bỏ truy vấn `conflictExists` nội bộ đã không còn được gọi sau khi nghỉ theo tiết thay thế cách kiểm tra cũ; các kiểm tra xung đột lịch hiện hành vẫn giữ nguyên.

UI được kiểm tra bằng hai lượt fixture riêng: 18 ca bảng điểm, điểm danh phụ huynh, nghỉ/bù, tuyển sinh; và 5 ca đồng bộ kết quả bài tập/thi/import Excel. Cả hai lượt đạt. Khi chạy ghép hai nhóm trên cùng DB, các điểm nguồn do nhóm assessment tạo làm bước seed điểm thủ công của nhóm bảng điểm bị từ chối vì đã đầy ba cột; không thay đổi guard điểm để làm test qua. Kết quả này không phải tuyên bố toàn bộ E2E của repository chạy chung một DB đều đạt.

## Kết quả xác nhận

| Kiểm tra | Kết quả |
| --- | --- |
| Backend `test:coverage:business` | 571/571 đạt, không bỏ qua; coverage dòng 100%, nhánh 89,04%, hàm 99,34%; đạt gate CI |
| Backend `test:coverage` | 571/571 đạt, không bỏ qua; coverage dòng 98,52%, nhánh 89,57%, hàm 95,10%; đạt gate CI |
| Regression kiểm toán quyền và dữ liệu cá nhân | 15/15 đạt |
| Frontend unit test | 39/39 đạt |
| Lint backend và frontend | Đạt, không cảnh báo |
| Frontend build và bundle budget | Đạt |
| UI trên fixture riêng từng lượt | 18/18 và 5/5 đạt, theo giới hạn đã nêu ở trên |

10 ca integration và 12 ca unit mới đã nằm trong tổng 571 test backend. `npm test` backend cũng đã chạy đạt 555/555 trước khi bổ sung các ca unit và coverage cuối; hai lượt coverage đầy đủ ở bảng trên xác nhận toàn bộ mã cuối cùng.

Bản sửa này không đổi hai quy tắc nghiệp vụ B1/B2 hoặc ngữ nghĩa custom role R1 đã ghi riêng. Không reset dữ liệu demo, không thực hiện giao dịch hay gửi thông báo qua nhà cung cấp ngoài. Môi trường kiểm tra dùng Node 24.24.0 và MongoDB Memory Server 7.0.14. Thay đổi chỉ lưu local; chưa push, tạo PR hoặc merge.
