# Rà phân quyền sau bản sửa User reference

**Cập nhật sau sửa:** S1/S2 đã được sửa trên nhánh local `fix/sse-revocation-guardian-loans`; xem [bản sửa và kiểm thử hồi quy](sse-guardian-scope.md). Phần bên dưới ghi nhận hành vi trước sửa; script hiện đã chuyển sang kiểm tra kết quả an toàn.

**Còn hai lỗi kỹ thuật tái hiện được: S1 — không thu hồi luồng SSE; S2 — dùng liên kết phụ huynh cũ để đọc phiếu mượn của người đã chuyển sang vai trò nhân viên.** Đây là hai nguyên nhân, không đếm ba tình huống khóa/reset/khóa vai trò thành ba lỗi riêng. Lượt này chỉ kiểm tra, không sửa chức năng.

## Snapshot và phạm vi

- Nhánh kiểm tra `test/post-privacy-authorization-audit`, rẽ từ `origin/Develop` mới nhất sau fetch: `bb32cf8`.
- Khôi phục 16 commit local đã kiểm tra, gồm bản sửa F1 `fb0d6ad`; snapshot đầu lượt này là `d38cf7c`. Backend tương đương nhánh `fix/user-reference-privacy`; frontend còn có thay đổi QR tuyển sinh đã lên Develop. Không ghi trực tiếp lên Develop/main và không merge.
- Tiếp tục kiểm tra từ [kiểm kê 231 API](authorization-audit/routes.csv), tập trung vào vòng đời phiên, liên kết phụ huynh, dữ liệu tải xuống và thu hồi quyền. Các probe mới dùng API thật và bản ghi hợp lệ trong MongoDB replica set tạm; không dùng dữ liệu demo đang lưu.
- [Script tái hiện và đối chứng](../../ExpressJS/scripts/quality/post-privacy-scope-observations.cjs) nằm ngoài `npm test`. Các ca `OBSERVED` xác nhận lỗi đang tồn tại; chạy script thành công không có nghĩa các lỗi đã được sửa.

## S1 — SSE vẫn gửi nội dung sau khi quyền phiên đã bị thu hồi

**Ưu tiên cao.** API: `GET /v1/api/notifications/stream`.

[notification.controller.js](../../ExpressJS/src/controllers/common/communication/notification.controller.js) xác thực qua middleware khi mở kết nối; callback `onNotification` sau đó chỉ so sánh `notification.userId` với `req.user._id` đã giữ trong bộ nhớ. Heartbeat chỉ ghi dữ liệu giữ kết nối. Không kiểm tra lại trạng thái tài khoản, phiên mật khẩu hoặc vai trò trước khi ghi sự kiện.

Tái hiện bằng HTTP:

1. Người dùng đang hoạt động mở SSE và nhận `retry: 5000`.
2. Quản trị thực hiện thay đổi quyền qua API quản lý hợp lệ.
3. Request mới bằng phiên cũ bị chặn đúng như bảng dưới.
4. Người gửi khác gọi `POST /messages` hợp lệ, tạo notification mới cho người nhận. Kết nối SSE cũ vẫn nhận nội dung thông báo mới.

| Thay đổi quyền đã kiểm tra | HTTP mới | Kết nối SSE cũ |
| --- | --- | --- |
| `PUT /users/:id` → `status: SUSPENDED` | `/notifications` trả 401 | Vẫn nhận nội dung sau khóa |
| `POST /users/:id/reset-password` | `/notifications` trả 401 | Vẫn nhận nội dung sau thu hồi phiên |
| `PUT /roles/:id` → `status: INACTIVE` đối với custom role | `/notifications` trả 403 | Vẫn nhận nội dung khi vai trò đã bị vô hiệu hóa |

Ca đối chứng cho thấy SSE vẫn lọc đúng người nhận trong trạng thái bình thường: nhận thông báo của mình và không nhận sự kiện gửi cho người khác. Lỗi nằm ở **thời điểm kiểm tra lại quyền**, không phải lọc sai `userId` từ đầu. Payload thử nghiệm dùng marker giả, không lưu dữ liệu thật hoặc token vào báo cáo.

Hướng sửa: dùng trạng thái phiên được kiểm tra lại như WebSocket hiện có, xác nhận tài khoản/phiên/vai trò/phạm vi trước khi gửi mỗi sự kiện và trong heartbeat; đóng kết nối và dọn listener khi quyền không còn hợp lệ. Kiểm thử phải chứng minh không gửi nội dung mới sau khóa/reset/vô hiệu hóa vai trò, đồng thời giữ kết nối của người dùng hợp lệ hoạt động bình thường. Lượt này kiểm tra runtime khi có sự kiện mới; chưa chạy riêng bài chờ hết chu kỳ heartbeat 25 giây.

## S2 — Parent đọc được phiếu mượn mới của tài khoản đã thành giáo viên

**Ưu tiên trung bình.** API: `GET /v1/api/library/loans`.

[resource.service.js](../../ExpressJS/src/services/common/platform/resource.service.js), hàm `listLoans`, dùng trực tiếp `actor.parentOf` cho nhánh PARENT. Nó không dùng `personalStudentIds`, vốn xác nhận người được liên kết vẫn là **STUDENT cùng trường**. Khi tài khoản học sinh đổi vai trò, liên kết `parentOf` cũ vẫn tồn tại và danh sách thư viện tiếp tục tin liên kết này.

Tái hiện bằng API và dữ liệu hợp lệ:

1. Phụ huynh liên kết một học sinh và xem phiếu mượn của con: 200, đúng một phiếu.
2. School Admin đổi tài khoản đó từ `STUDENT` sang `SUBJECT_TEACHER` bằng `PUT /users/:id`: 200.
3. `personalStudentIds(parent)` lúc này rỗng; API danh sách học sinh của lớp cũng trả rỗng cho phụ huynh.
4. Thủ thư tạo **phiếu mượn mới sau khi đổi vai trò** cho tài khoản giáo viên này: 201.
5. Phụ huynh vẫn nhận phiếu mới và trường `note` của phiếu qua `/library/loans`: 200.

Như vậy đây không chỉ là việc giữ lại lịch sử phiếu mượn thời còn là học sinh: dữ liệu hoạt động mới của tài khoản nhân viên tiếp tục bị trả về. Không cần phụ huynh tự sửa `parentOf` hay sửa request để vượt scope.

Hướng sửa: lọc người học hợp lệ bằng `personalStudentIds` tại thời điểm đọc, sau đó giao với school scope. Nếu sản phẩm muốn giữ quyền xem lịch sử cũ thì cần quy tắc lịch sử riêng; không để liên kết cũ mở quyền đọc hoạt động nhân viên mới. Ca hồi quy cần giữ việc phụ huynh xem phiếu của con đang là học sinh và thủ thư xem phiếu nhân viên hợp lệ.

## Đối chứng và những điểm không tính thành lỗi mới

- Nhóm trả thừa User reference F1 tiếp tục qua các kiểm tra schema tối thiểu đã thêm; không tái hiện lại lỗi đó.
- Bỏ liên kết `parentOf` bằng API quản trị làm danh sách điểm, học phí, bài tập và phiếu mượn của phụ huynh rỗng đúng scope.
- Với file hồ sơ thật đã tải thành công trước đó, sau khi bỏ liên kết: tải byte file trả 404, học bạ DOCX trả 404, lịch sử học bạ trả 404. Workbook điểm xuất Excel trả 200 nhưng không còn dòng dữ liệu con.
- Luồng SSE hợp lệ không nhận thông báo của người khác.
- Hai quy tắc nghiệp vụ B1/B2 và ngữ nghĩa custom role R1 trong báo cáo trước vẫn là các hạng mục riêng; không đếm lại thành lỗi kỹ thuật mới.
- Có chỗ đọc `parentOf` trực tiếp trong danh sách lượt thi, nhưng đường đó còn giao với `examScope`; không kết luận thêm một endpoint bị vượt quyền chỉ từ tìm kiếm chuỗi mã nguồn.
- Thay đổi QR tuyển sinh trên Develop chỉ bổ sung giao diện chia sẻ đường dẫn công khai; không thêm API hoặc thay middleware phân quyền.

## Kiểm tra và chạy lại

Trong `ExpressJS`:

```powershell
$env:MONGOMS_VERSION='7.0.14'
node --test scripts/quality/post-privacy-scope-observations.cjs
node --test --test-concurrency=1 scripts/quality/authorization-matrix.cjs scripts/quality/authorization-profile-observations.cjs
npm test
npm run lint
```

Trong `ReactJS`: `npm test`, `npm run lint`, `npm run build`.

Bộ quan sát mới có 7 nhóm: **4 nhóm xác nhận hành vi lỗi** (3 nhánh S1 và S2) và **3 nhóm đối chứng**. Cả 7 khớp quan sát. Ma trận và probe cũ có 11/11 nhóm đạt, gồm 2.544 lượt gọi cổng quyền; chúng không kiểm tra việc kết nối SSE đã mở có bị thu hồi.

Kết quả chạy lại trên snapshot kiểm tra:

| Kiểm tra | Kết quả |
| --- | --- |
| Backend `npm test` | 532/532, không bỏ qua ca nào |
| Backend `npm run lint` | Đạt |
| Frontend `npm test` | 39/39 |
| Frontend `npm run lint` | Đạt |
| Frontend build và kiểm tra giới hạn bundle | Đạt |
| Kiểm tra schema F1 và các ca hồi quy trước | Đạt trong suite và probe |
| Script quan sát mới | 7/7 khớp quan sát; xác nhận S1/S2 vẫn tồn tại |

Hai lỗi được tái hiện bằng các ca vòng đời bổ sung chưa có trong bộ kiểm thử chính. Không diễn giải việc suite chính xanh thành kết luận rằng hai lỗi đã được chặn. Không chạy lại toàn bộ UI E2E trong lượt rà này.

Không có thay đổi mã ứng dụng trong lượt rà này. Chưa push, tạo PR hoặc merge. Môi trường kiểm tra dùng Node 24.24.0 và MongoDB Memory Server 7.0.14; không thực hiện giao dịch thanh toán hay gửi thông báo qua nhà cung cấp ngoài.
