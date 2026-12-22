# Rà soát quyền giáo viên theo lớp và môn

> Đây là biên bản lịch sử của nhánh nguồn. Khi tích hợp vào
> `refactor/consolidate-pending-branches`, các bản sửa phân công, phạm vi đọc và
> thu hồi phiên đã được đưa vào cùng nhánh. Các phát hiện dưới đây mô tả thời
> điểm rà soát; xem `pending-branches-integration.md` để đối chiếu bản tích hợp.

Ngày rà soát: 22/12/2026. Phạm vi: các vai trò mặc định `SUBJECT_TEACHER` và `HOMEROOM_TEACHER`, giao diện React, middleware RBAC và các thao tác API liên quan lớp/môn/năm học. Vai trò dùng đúng `defaultRolePermissions`, cùng cách khởi tạo tài khoản demo hiện tại.

Mã backend được đối chiếu với bản local `0bbba06`. Nhánh `test/teacher-permission-audit` được tạo từ `origin/Develop` mới nhất (`e030315`) và mang theo các sửa đổi local trước đó. So với bản local, phần khác biệt ứng dụng chỉ ở hai file giao diện đăng nhập; nguồn backend đang được đánh giá giống nhau. Bản local và dữ liệu demo không bị thay đổi trong lượt rà soát.

## Kết quả cần xử lý

### A1 — Bài tập: quyền sở hữu còn cho phép ghi sau khi phân công bị gỡ

Đã tái hiện bằng API thật với tài khoản GV bộ môn còn hoạt động và còn quyền chức năng, nhưng đã bị xóa toàn bộ phân công:

- Tạo hai bài tập hợp lệ khi còn phân công. Một bài giữ nháp, bài kia công bố và có HS nộp bài.
- Sau khi gỡ phân công, sửa bài nháp bị từ chối HTTP 403.
- Công bố bài nháp, xem danh sách bài nộp, chấm bài nộp và đóng bài đã mở vẫn trả HTTP 200. Điểm của bài nộp thực sự đổi thành 8 và trạng thái thành `GRADED`.

Nguyên nhân: [`assignmentScope`](../../ExpressJS/src/services/common/academics/homework.service.js:16) chỉ ràng buộc `teacherId` của người tạo; [`publishHomework`](../../ExpressJS/src/services/common/academics/homework.service.js:109), `closeHomework` và [`gradeSubmission`](../../ExpressJS/src/services/common/academics/homework.service.js:149) không gọi lại kiểm tra phân công như `updateHomework`.

Ưu tiên cao: bổ sung kiểm tra phân công hiện tại trước thao tác công bố, đóng và chấm. Quyền đọc hồ sơ cũ cần được quyết định riêng. Phát hiện này chứng minh việc đổi điểm tại bài nộp; luồng đồng bộ sang sổ điểm chính có kiểm tra phân công riêng, vì vậy không suy diễn rằng đã vượt được quyền ghi sổ điểm.

### A2 — Giáo án: gửi duyệt không kiểm tra lại phân công

Tạo giáo án hợp lệ khi còn phân công, sau đó xóa phân công: API sửa giáo án trả 403 nhưng `PATCH /lesson-plans/:id/submit` vẫn trả 200 và chuyển sang `SUBMITTED`.

[`submit`](../../ExpressJS/src/services/teacher/lesson-plan.service.js:121) kiểm tra tác giả, trạng thái và nội dung, nhưng không kiểm tra lại lớp/môn/năm học. Giao diện cũng hiện nút gửi duyệt dựa trên tác giả, trạng thái và quyền chức năng. Cần kiểm tra phân công tại thời điểm gửi duyệt; cân nhắc kiểm tra lại khi duyệt nếu yêu cầu phải có phân công hiện tại.

### A3 — Thi lại/học lại: GV xem được yêu cầu ngoài lớp và môn

Đã tạo một yêu cầu thi lại cho HS lớp C, môn Ngữ văn; GV bộ môn chỉ dạy Toán lớp A vẫn nhận được yêu cầu đó qua `GET /retake-requests`. GVCN lớp A cũng xem được yêu cầu của lớp C không được giao. Quyền duyệt của GV vẫn bị chặn 403.

[`retakeScope`](../../ExpressJS/src/services/common/campus/club.service.js:11) chỉ lọc theo trường đối với GV. Phản hồi có thông tin HS, môn, năm học và lý do. Tab thi lại/học lại trong màn hình bài tập dùng trực tiếp danh sách này, nên vấn đề xuất hiện cả trên giao diện.

Cần bổ sung phạm vi cặp lớp/môn/năm học cho GV bộ môn và xác định quyền xem của GVCN. Khi sửa cần xét việc HS chuyển lớp và dữ liệu phiếu cũ, vì phiếu hiện tham chiếu HS thay vì lưu lớp gốc.

## Hai hành vi cần thống nhất quy tắc nghiệp vụ

### B1 — Sổ liên lạc: GVCN ghi được lớp chỉ được phân công dạy bộ môn

GVCN chủ nhiệm lớp A, được giao thêm Ngữ văn lớp B, có thể tạo và công bố sổ liên lạc cho HS lớp B (201 rồi 200). Trong cùng tình huống, cập nhật hạnh kiểm và tạo sinh hoạt lớp B đều bị chặn 403 vì không phải lớp chủ nhiệm.

[`validatePayload`](../../ExpressJS/src/services/teacher/contact-book.service.js:42) cho phép quyền chủ nhiệm **hoặc** một phân công dạy lớp; chưa có điều kiện bắt buộc GVCN chủ nhiệm lớp đích. GV bộ môn thuần túy hiện chỉ được xem sổ liên lạc theo cấu hình quyền mặc định.

Nếu sổ liên lạc là nhận xét tổng hợp do GVCN phát hành, nên giới hạn tạo/sửa/công bố về lớp chủ nhiệm. Nếu cho phép GVCN nhận xét lớp khác đang dạy, cần nêu rõ quy tắc này và phạm vi nội dung được nhận xét.

### B2 — Lịch hẹn phụ huynh: được gặp GV bất kỳ trong cùng trường

PH của HS lớp C có thể đặt lịch với GV chỉ dạy lớp A; GV đó có thể xác nhận lịch. GV khác không được xử lý lịch không thuộc mình (403).

[`createAppointment`](../../ExpressJS/src/services/common/scheduling/appointment.service.js:30) kiểm tra quan hệ PH–HS, cùng trường và vai trò GV; [`reviewAppointment`](../../ExpressJS/src/services/common/scheduling/appointment.service.js:71) kiểm tra GV được hẹn. Chưa kiểm tra quan hệ phân công GV–lớp của HS. Form cũng lấy danh bạ GV theo trường.

Hành vi này phù hợp với mô hình PH được gặp mọi GV trong trường. Nếu chỉ cho gặp GVCN/GV đang dạy con, cần lọc danh sách và kiểm tra quan hệ đó ở cả lúc đặt lẫn xử lý lịch.

## Điểm lệch ở giao diện, backend đã chặn

Form hạnh kiểm lấy nguyên danh sách từ `getClassesApi()`, gồm cả lớp GVCN chỉ dạy bộ môn. API `upsertConduct` kiểm tra đúng lớp chủ nhiệm và đã từ chối ghi thử vào lớp B. Nên lọc danh sách về lớp chủ nhiệm và xóa HS đã chọn khi đổi lớp. Màn hình sinh hoạt lớp/họp PH đã có bộ lọc lớp chủ nhiệm tương ứng.

## Các ranh giới đã kiểm tra

| Chức năng | Kết quả trong phạm vi đã thử |
| --- | --- |
| Nhập điểm | Tạo điểm sai lớp/môn bị chặn; service kiểm tra phân công tại lần ghi. |
| Import điểm Excel | Dòng môn ngoài phân công bị tính thất bại, không tạo bản ghi điểm. |
| Điểm danh | Sai ngày/tiết/lớp/môn hoặc đã mất phân công bị chặn; ghi hợp lệ có ca đối chứng thành công. |
| Tạo/sửa bài tập | Kiểm tra lớp, môn, năm học và GV; vấn đề A1 nằm ở các thao tác sau đó. |
| Đề thi | Tạo sai lớp/môn bị chặn; sửa đề cũ sau khi gỡ phân công trả 404. Chấm tự luận có kiểm tra phạm vi đề và tham chiếu. |
| Tạo/sửa giáo án | Kiểm tra đúng phân công; vấn đề A2 nằm ở gửi duyệt. |
| Học liệu | Có kiểm tra môn ngay cả khi không chọn lớp; chuẩn hóa chia sẻ dùng chung cho link và file. |
| Hạnh kiểm | GV bộ môn không có quyền ghi; GVCN không ghi được lớp chỉ đang dạy bộ môn. |
| Khen thưởng/kỷ luật | Không tạo được đề xuất cho HS lớp hoàn toàn không được giao; GV không có quyền duyệt theo cấu hình mặc định. |
| Sổ liên lạc | Lớp hoàn toàn không được giao bị chặn; trường hợp B1 cần thống nhất quyền chủ nhiệm. |
| Sinh hoạt lớp/họp PH | GVCN bị giới hạn lớp chủ nhiệm; GV bộ môn không có quyền tạo theo cấu hình mặc định. |
| Duyệt đơn nghỉ học | GVCN chỉ duyệt lớp chủ nhiệm; lớp chỉ được giao dạy và GV bộ môn đều bị chặn. |
| Nghỉ dạy/dạy bù | Đã có kiểm tra phân công và lịch đã duyệt; kiểm thử hiện có bao gồm thời gian nghỉ, tiết bù, chống trùng và gỡ phân công. |
| Thi lại/học lại | GV không duyệt được; quyền xem hiện quá rộng theo A3. |
| Lịch hẹn | Chỉ GV được hẹn mới xử lý được; giới hạn lớp theo B2 chưa được áp dụng. |
| Quản trị tài khoản/lớp/môn/phân công, thu phí, tạo CLB, ghi lịch chung | Thử gọi bằng cả hai vai trò GV đều bị RBAC từ chối 403. |

CLB toàn trường, học liệu đã chia sẻ, danh bạ liên lạc và yêu cầu cơ sở vật chất cá nhân có quy tắc đối tượng riêng. Việc xem dữ liệu chung hoặc gửi yêu cầu cá nhân ở các màn hình này không tự đồng nghĩa với có quyền ghi dữ liệu học vụ ngoài phân công.

## Minh chứng và giới hạn

- 12 nhóm ca thử API trong `ExpressJS/tmp/teacher-permission-audit.test.cjs`, chạy trên MongoDB cô lập, có cả ca xác nhận hành vi cho phép và ca đối chứng bị từ chối. Các ca mang tên `CONFIRMED` xác nhận vấn đề tồn tại, không chứng nhận phân quyền đạt.
- Log ca thử: `teacher-permission-probes.log` tại thư mục gốc worktree. File thử và log để local, ngoài bộ test CI, để không biến hành vi lỗi thành yêu cầu phải giữ lại.
- Một ca Playwright cô lập đã tái hiện trực tiếp trên giao diện: xóa phân công rồi bấm **Mở bài**, bấm **Gửi duyệt** giáo án và xem yêu cầu thi lại của HS lớp khác. Hai thao tác ghi đều trả 200. Ảnh minh chứng: `ReactJS/test-results/teacher-audit-homework-retakes.png` và `ReactJS/test-results/teacher-audit-lesson-submit.png`; log `teacher-audit-ui.log`.
- Lần chạy backend cuối: **511/511 đạt**, gồm 499 ca hiện có và 12 ca quan sát được Node tự tìm trong thư mục `tmp` local. Frontend **39/39 đạt**, lint hai phía và build đạt; ca UI tái hiện đạt 1/1. Việc các ca quan sát đạt nghĩa là tái hiện được hành vi đã mô tả, không có nghĩa các kẽ hở đã được sửa.
- Lần chạy backend đầu gặp `ConfigurationInProgress` (MongoDB code 109) khi khởi động lại demo cô lập. Đã chạy lại toàn bộ và đạt kết quả trên, không sửa code ứng dụng để bỏ qua lỗi. Log chạy lại: `teacher-audit-backend-recheck.log`; các log còn lại dùng tiền tố `teacher-audit-*`.
- Phạm vi xác nhận dựa trên vai trò mặc định. Các quyền tùy biến được cấp thêm cho GV cần một ma trận rà soát riêng.

Chưa sửa mã nghiệp vụ, chưa cập nhật dịch vụ local, chưa push hoặc tạo/merge PR trong lượt rà soát này.
