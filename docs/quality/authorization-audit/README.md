# Rà soát tổng thể phân quyền EduMoet

**Cập nhật sau sửa:** nhóm F1 đã được sửa trên nhánh local `fix/user-reference-privacy`; xem [phạm vi sửa và kiểm thử hồi quy](../user-reference-privacy.md). Các phát hiện và số liệu bên dưới ghi nhận snapshot trước sửa. Script kiểm tra hồ sơ hiện đã chuyển từ xác nhận rò rỉ sang yêu cầu chỉ trả trường hiển thị.

**Rà lại sau bản sửa F1:** đã tái hiện hai lỗi khác về thu hồi SSE và liên kết phụ huynh trong thư viện; xem [bằng chứng và các trường hợp đối chứng](../post-privacy-authorization-audit.md).

**Bản sửa tiếp theo:** đã xử lý S1/S2 trên nhánh local; xem [thu hồi SSE và phạm vi phiếu mượn phụ huynh](../sse-guardian-scope.md).

Kết quả: còn **một nhóm lỗi kỹ thuật đã tái hiện: trả thừa dữ liệu hồ sơ qua tham chiếu User (F1)**. Nhóm này ảnh hưởng nhiều API, gồm cả trường hợp đọc hồ sơ tác giả thông báo SYSTEM từ trường khác. Hai hành vi B1/B2 dưới đây cần chốt quy tắc nghiệp vụ trước khi đổi quyền. Chưa phát hiện thêm thao tác ghi trái quyền trong các ca đã chạy; kết quả này không chứng minh mọi tổ hợp dữ liệu đều an toàn.

Đây là báo cáo kiểm tra, chưa sửa mã ứng dụng. Không push, tạo PR hay merge. Dữ liệu kiểm tra nằm trong MongoDB replica set tạm do fixture tạo; không dùng hoặc reset CSDL demo đang chạy.

## Phiên bản và cách đọc bằng chứng

- Nhánh: `test/comprehensive-authorization-audit`, tạo từ `origin/Develop` sau fetch (`e43e48f`). Khôi phục 14 commit local của các lần sửa trước để kiểm tra đúng bản đang dùng, thay vì bỏ qua các sửa chưa có trên remote.
- Snapshot ứng dụng: `cba1545`, cây mã tương đương bản local `bd4dadb`; không có thay đổi mã ứng dụng trong lượt kiểm tra này. Các phát hiện áp dụng cho snapshot này, không tự suy ra trạng thái của bản deploy hoặc nhánh remote.
- Kiểm kê từ router Express đang đăng ký thực tế: **231 cặp method/path, 47 tệp route**; loại lớp middleware giới hạn đăng nhập trùng endpoint. `GET /` chỉ trả metadata cơ bản, nằm ngoài 231 API; WebSocket được kiểm tra theo luồng riêng.
- [routes.csv](routes.csv) / [routes.json](routes.json): method, đường dẫn, dòng khai báo, middleware và handler.
- [family-review.csv](family-review.csv) / [family-review.json](family-review.json): đủ 47 nhóm route, phạm vi dữ liệu, service, tệp kiểm thử liên quan và ngoại lệ. Tệp kiểm thử liên quan là bằng chứng ở cấp nhóm, **không phải tuyên bố từng endpoint có đủ mọi ca dữ liệu hợp lệ**.
- [gate-matrix.csv](gate-matrix.csv) / [gate-summary.json](gate-summary.json): kết quả HTTP theo từng API và vai trò; không lưu token, nội dung hồ sơ hoặc giá trị dữ liệu người dùng.
- [policy-observations.json](policy-observations.json): hành vi B1/B2 tái hiện bằng HTTP với dữ liệu hợp lệ.
- [verification.json](verification.json): lệnh, môi trường và kết quả kiểm tra.

Ma trận gồm 10 vai trò mặc định, một vai trò custom không có quyền và người chưa đăng nhập: **2.772 ô**. Đã thực thi **2.544 lượt gọi trên 212 API**:

| Loại bằng chứng | Số lượt | Ý nghĩa |
| --- | ---: | --- |
| Chưa đăng nhập bị chặn | 210 | API bảo vệ trả 401 |
| Thiếu quyền theo middleware khai báo bị chặn | 1.345 | Trả 403 đúng quyền hành động/vai trò khai báo |
| Quan sát cổng quyền | 989 | Có thể trả 200/400/403/404; chưa chứng minh quyền với bản ghi hợp lệ |
| Không chạy trong vòng gọi hàng loạt | 228 | 19 API × 12 vai trò; lý do nằm ở từng dòng ma trận |

Các request hàng loạt dùng body rỗng hoặc ID không tồn tại. Đối chiếu quyền khai báo giúp phát hiện middleware gắn sai/thiếu khi quyền bị từ chối; không tự chứng minh chính sách khai báo đã đúng. **400/404 không được tính là vượt qua kiểm tra phạm vi bản ghi**. Bằng chứng về lớp/môn/năm học, chủ sở hữu, chuyển lớp và file lấy từ các kiểm thử dữ liệu hợp lệ, bộ kiểm thử hiện có và probe riêng.

19 API không gọi hàng loạt gồm 12 thao tác vòng đời đăng nhập/MFA/mật khẩu/hồ sơ, 3 callback thanh toán, 2 API tuyển sinh công khai, SSE và chạy nhắc học phí. Các nhóm này có kiểm thử chuyên biệt được dẫn trong `family-review.csv`; không thực hiện đăng nhập nhà cung cấp thật, gửi thông báo thật hay giao dịch thanh toán thật. Cần kiểm tra cấu hình tích hợp và dữ liệu triển khai riêng khi nghiệm thu môi trường đó.

## F1 — Trả thừa thông tin cá nhân qua populate User

**Ưu tiên: cao; đã xác nhận trên API.** Cổng chức năng và phạm vi bản ghi có thể đúng nhưng response vẫn chứa hồ sơ đầy đủ của người liên quan. Người dùng không được mở `/users` hoặc không nhìn thấy người đó trong danh bạ vẫn nhận được **address, phone, dateOfBirth** từ các API khác.

Nguyên nhân chung: các service dùng chuỗi `populate` không có danh sách trường; repository thực hiện populate toàn bộ document; DTO trả lại dữ liệu đó. User chỉ ẩn một số trường bảo mật mặc định. Đây là một nguyên nhân lan ra nhiều chức năng, không phải các lỗi độc lập phát sinh sau mỗi lần rà.

| API | Trường tham chiếu | Bằng chứng / ảnh hưởng |
| --- | --- | --- |
| `GET /announcements` | `createdBy` | Tái hiện: GV, HS và HS trường khác đọc thông báo SYSTEM nhận địa chỉ, điện thoại, ngày sinh của Super Admin; `/users` bị 403, danh bạ không có tác giả đó |
| `GET /attendance` | `teacherId`, `records.studentId` | Tái hiện hồ sơ GV bị trả cho HS, PH và GV đồng nghiệp; scope vẫn lọc bản ghi điểm danh |
| `GET /grades` | `teacherId`, `studentId` | Tái hiện hồ sơ GV bị trả cho HS, PH và GV đồng nghiệp |
| `GET /timetables` | `slots.teacherId` | Tái hiện hồ sơ GV bị trả cho HS, PH và GV đồng nghiệp |
| `GET /leave-requests` | `reviewedBy`, cùng các User ref khác | Tái hiện HS đọc đơn của mình nhận hồ sơ riêng của người duyệt |
| `GET /payments` | `recordedBy`, `studentId` | Tái hiện School Admin đọc lịch sử thu của trường nhận hồ sơ Super Admin; danh sách `/users?role=SUPER_ADMIN` rỗng |
| `GET /fees`, `GET /fees/debtors` | `studentId` | Xác nhận cùng mẫu populate không chọn trường qua mã nguồn; chưa tách probe runtime riêng cho từng trường hồ sơ ở hai endpoint này |

Vị trí sửa tập trung:

- `ExpressJS/src/services/common/communication/announcement.service.js` — `listAnnouncements`.
- `ExpressJS/src/services/teacher/attendance.service.js` — `listAttendance`.
- `ExpressJS/src/services/teacher/grade.service.js` — danh sách điểm.
- `ExpressJS/src/services/admin/timetable.service.js` — `listTimetables`.
- `ExpressJS/src/services/common/scheduling/leave.service.js` — danh sách đơn.
- `ExpressJS/src/services/finance/fee.service.js` — danh sách hóa đơn, công nợ, thanh toán.

Probe sử dụng thông tin giả được cập nhật qua `/auth/profile`, không chứa dữ liệu thật. Các assertion cũng kiểm tra **không có password và security** trong những response đã xét; không kết luận đây là lộ mật khẩu hoặc MFA.

Hướng sửa: chọn trường theo từng loại tham chiếu và mục đích sử dụng, ví dụ tên/mã cho tác giả, người ghi nhận và người duyệt. Định nghĩa response DTO rõ ràng cho dữ liệu đọc phổ biến. Không xóa toàn cục ngày sinh/địa chỉ khỏi User vì hồ sơ cá nhân, quản lý học sinh và học bạ có trường hợp cần các thông tin đó. Không chặn thông báo SYSTEM chỉ để giấu hồ sơ tác giả.

Tiêu chí hoàn thành: cả sáu API đã tái hiện đều loại các trường ngoài hợp đồng; sửa cùng mẫu ở hóa đơn/công nợ; kiểm thử schema cả object lồng nhau; danh sách, tên người liên quan và chức năng quản lý hồ sơ hợp lệ vẫn hoạt động. Các bài kiểm thử tái hiện lỗi trong probe phải được thay bằng regression test yêu cầu **không xuất hiện** các trường riêng khi triển khai bản sửa.

## Quy tắc nghiệp vụ cần chốt, không gộp vào lỗi đã xác nhận

**B1 — Sổ liên lạc:** tài khoản GVCN có thể tạo và công bố sổ liên lạc cho lớp mình chỉ được phân công giảng dạy, không chủ nhiệm. Probe mới tạo lớp/học sinh thật trong fixture, phân công GV đúng môn/lớp và nhận create 201, publish 200. `academicReferences(..., homeroomAllowed: true)` chấp nhận phân công dạy hoặc chủ nhiệm; trong khi sinh hoạt lớp và hạnh kiểm có chặn chủ nhiệm riêng. Nếu sổ liên lạc là tổng hợp của GVCN, cần thu hẹp về lớp chủ nhiệm. Nếu chấp nhận nhận xét của mọi GV dạy lớp, cần ghi rõ loại nhận xét/tác giả để tránh hiểu thành nhận xét tổng hợp.

**B2 — Lịch hẹn:** phụ huynh có thể đặt lịch với GV bất kỳ cùng trường, dù GV không có phân công dạy con; GV nhận lịch có thể xác nhận. GV khác bị chặn 403. Đây có thể là chính sách tư vấn toàn trường. Chỉ thêm điều kiện quan hệ dạy học nếu sản phẩm yêu cầu PH chỉ gặp GV đang dạy con.

**R1 — Vai trò custom:** hiện không có thuộc tính kế thừa “GV bộ môn/GVCN”. Quy tắc giới hạn lớp/môn dựa trên mã vai trò mặc định; custom role được cấp `grades.view` có ngữ nghĩa quyền ở phạm vi trường, không tự biến thành giáo viên giới hạn theo phân công. Đây là thiết kế cần mô tả trong chức năng tạo vai trò. Không đặt tên một custom role là “giáo viên” rồi giả định tên gọi sẽ áp dụng scope giáo viên. Nếu cần custom giáo viên, bổ sung loại chủ thể/phạm vi rõ ràng và kiểm thử tương ứng; chưa xếp đây là một bypass độc lập khi quản trị viên chủ động cấp quyền trường.

Các ngoại lệ đang có chủ ý: học liệu chia sẻ có thể được GV cùng trường đọc; học liệu chung không cần gắn lớp/môn; đề lớp không gắn môn được dùng trong lớp/năm học được phân công; GVCN được xem điểm/điểm danh tổng hợp lớp chủ nhiệm theo thiết kế. Không đánh dấu chúng là lỗi chỉ vì khác scope của bài tập do tác giả sở hữu.

## Các nhóm đã đối chiếu và kiểm tra hồi quy

Danh mục chi tiết đủ 47 nhóm nằm trong `family-review.csv`. Các kiểm tra không chỉ nhìn dropdown frontend:

| Nhóm | Ranh giới đã có bằng chứng dữ liệu hợp lệ |
| --- | --- |
| Tài khoản/vai trò | Không cấp quyền vượt quyền bản thân; không sửa vai trò hệ thống; không tự nâng thành Super Admin; không sửa tài khoản cấp cao/ngoài trường; Academic Affairs và Cluster Admin giữ giới hạn quản lý; không sửa/gán vai trò custom của trường khác; không đổi tenant qua payload; profile tự sửa có allowlist |
| Điểm/điểm danh/TKB | Lớp–môn–năm học; ngày thuộc năm học; tiết dạy đã duyệt; học sinh thuộc lớp; thu hồi phân công; chủ nhiệm; dữ liệu HS/PH; query không mở rộng scope; xuất Excel cùng phạm vi |
| Bài tập/thi/giáo án | Tác giả và phân công hiện tại; đề/attempt đúng người; ẩn đáp án; chấm và đồng bộ điểm; năm học; chuyển lớp theo học kỳ; bản ghi không thay đổi khi bị từ chối |
| Học liệu/file/hồ sơ | Riêng tư/chia sẻ; owner; trường; loại file liên kết; metadata và byte tải xuống; lịch sử tải/xóa; HS/PH chỉ hồ sơ hoặc bài nộp hợp lệ; thu hồi quyền đọc/phân công |
| Đơn nghỉ/bù | Đơn bản thân/con; GVCN đúng lớp; không tự duyệt; trường/cụm; tiết nghỉ cụ thể; thời gian bù và xung đột lịch |
| Học phí/lương/thanh toán | Hóa đơn/học sinh đúng trường và người liên quan; khoản thu; quyền tạo, duyệt, đánh dấu đã trả tách biệt; người lập lương không tự duyệt; callback kiểm tra theo hợp đồng tích hợp hiện có |
| Liên lạc/lịch/thông báo | Inbox/recipient; cuộc hội thoại gốc; tenant; lớp và targetRoles; thu hồi realtime khi khóa/reset/đổi role hoặc trường, cả idle và replay |
| Học vụ/quản trị/tài nguyên | Tham chiếu trường; quản lý chuyển lớp/chuyển trường; template cụm/đích; thư viện/người mượn; cơ sở vật chất; khen thưởng/hạnh kiểm; CLB/thi lại; báo cáo cụm; job và monitoring |

Tám nhóm probe bổ sung gồm bốn tái hiện nhánh F1 và bốn nhóm kiểm tra chặn: file học liệu riêng, file bài nộp sai người/sai loại/thu hồi phân công, ghi/đồng bộ điểm sau chuyển lớp, và thu hồi quyền đọc file học liệu. Kết quả **8/8 khớp quan sát**, trong đó bốn nhóm đầu **xác nhận lỗi đang tồn tại**, không phải tám kiểm thử chứng minh hệ thống an toàn.

Frontend: đã đối chiếu `ReactJS/src/utils/permissions.js` với resource/action và scope đọc/xuất API. Ẩn nút/trang không phải cơ chế bảo vệ API. API đang trả thừa trường hồ sơ dù giao diện không hiển thị các trường đó; vì vậy F1 phải sửa ở phía server. Lượt này không chạy lại E2E cho mọi trang hoặc xác nhận mọi dropdown.

## Kế hoạch xử lý dứt điểm

1. **Sửa F1 cùng một đợt:** thống nhất trường công khai của các User reference, cập nhật toàn bộ tám API có cùng mẫu, thêm assertion schema và các ca khác trường/HS/PH/GV/người duyệt/người thu. Kiểm tra lại mọi populate User trong service/repository, bao gồm đường dữ liệu lồng nhau.
2. **Chốt B1/B2 và ghi thành ma trận nghiệp vụ:** sau đó mới đổi đồng thời guard, service, selector và kiểm thử. Ghi rõ R1 để người tạo vai trò không hiểu sai phạm vi quyền.
3. **Giữ kiểm kê làm điểm kiểm soát:** route mới phải được cập nhật nguồn scope và ca dữ liệu hợp lệ; ngoài ca thành công cần ca khác lớp/môn/năm/trường/owner và thu hồi quyền. Kiểm kê tự động phải khớp router thực tế, không duy trì danh sách API bằng trí nhớ.
4. **Nghiệm thu theo tầng:** kiểm thử API với dữ liệu hợp lệ; kiểm thử response schema; chạy suite đầy đủ; kiểm tra thao tác UI liên quan và cấu hình môi trường deploy. Chỉ coi hạng mục đóng khi có bằng chứng về cả hành động, bản ghi và trường dữ liệu.

Lý do các lượt trước tiếp tục lộ lỗi: phạm vi kiểm tra đi theo từng màn hình và từng thao tác, trong khi quyền chức năng, scope bản ghi, ownership, thời điểm thu hồi và trường trả về được thực hiện ở nhiều lớp khác nhau. Các kiểm thử cũ có ca kiểm tra không lộ password nhưng chưa buộc response chỉ chứa trường công khai. Danh mục này thay cách theo dõi bằng checklist đầy đủ API và nguyên nhân chung; không đưa ra cam kết “không còn lỗi” chỉ dựa trên số test xanh.

## Chạy lại

Trong thư mục `ExpressJS`, dùng Node đã cài và MongoDB Memory Server (fixture tự tạo/đóng DB tạm):

```powershell
$env:MONGOMS_VERSION='7.0.14'
node scripts/quality/authorization-inventory.cjs
node --test scripts/quality/authorization-matrix.cjs
node --test scripts/quality/authorization-profile-observations.cjs
npm test
npm run lint
```

Sau đó trong `ReactJS`: `npm test`, `npm run lint`, `npm run build`. Ma trận cập nhật CSV/JSON khi chạy thành công. Tại thời điểm rà soát ban đầu, script profile tái hiện rò rỉ của snapshot trước sửa. Trong bản sửa F1, script đã chuyển sang assertion reference tối thiểu; kiểm thử schema của cả tám API cũng được bổ sung vào bộ `npm test`.

Kết quả lượt này: **backend 525/525, frontend 39/39, lint hai phía và build frontend đạt; ma trận 3/3 nhóm, probe 8/8 khớp quan sát**. Không có kiểm thử nào bị bỏ qua trong hai suite chính. Môi trường thực thi chi tiết và giới hạn runtime được ghi trong `verification.json`.
