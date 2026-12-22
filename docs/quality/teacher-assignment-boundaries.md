# Sửa ba lỗi phân quyền theo phân công giảng dạy

Ngày kiểm chứng: 22/12/2026. Nhánh: `fix/teacher-assignment-boundaries`, tạo từ `origin/Develop` tại `e43e48f`, mang theo các thay đổi local đã thực hiện trước đó.

## Quy tắc đã áp dụng

- **Bài tập:** GV bộ môn và GVCN phải đồng thời là tác giả và còn phân công đúng lớp/môn/năm học. Danh sách và API chi tiết dùng phạm vi này; gỡ phân công làm bài tập cũ không còn xuất hiện với GV. API mở bài, đóng bài, đọc bài nộp và chấm kiểm tra lại tham chiếu hiện tại trước thao tác. Tải file bài nộp cũng bị chặn qua phạm vi bài tập. Truy cập ngoài phạm vi trả 404, không làm thay đổi trạng thái hoặc điểm. HS/PH vẫn đọc bài của mình; cán bộ vẫn chịu phạm vi trường và RBAC hiện có.
- **Giáo án:** gửi duyệt nháp hoặc gửi lại bản bị từ chối phải kiểm tra lại phân công, kể cả khi trang đã mở từ trước. Khi bị từ chối quyền, trạng thái và số lần gửi giữ nguyên. Tác giả vẫn có thể xem bản giáo án cũ; thao tác duyệt và xóa giữ quy tắc riêng đang có.
- **Thi lại/học lại:** cả hai vai trò GV chỉ xem phiếu theo từng bộ lớp/môn/năm học được phân công. Không ghép độc lập tập lớp với tập môn để tạo quyền chéo. GVCN không tự có quyền xem mọi môn chỉ nhờ chủ nhiệm lớp. Gỡ toàn bộ phân công trả danh sách rỗng; GV vẫn không có quyền duyệt.

## Phiếu thi lại và chuyển lớp

Phiếu mới lưu `classId` tại thời điểm tạo, lấy từ hồ sơ HS trên máy chủ; không dùng `classId` do client gửi. Chuyển lớp sau đó không đổi lớp gốc của phiếu.

Phiếu cũ không có `classId` được xác định lớp lúc tạo bằng lớp hiện tại, lịch sử chuyển lớp và thời điểm tạo phiếu, đồng thời đối chiếu trường và năm học của lớp. Nếu lịch sử thiếu mốc thời gian, đứt chuỗi hoặc lớp/năm học không còn xác định được, phiếu bị ẩn khỏi danh sách GV. Phiếu vẫn tồn tại và vẫn đọc được theo quyền HS/PH hoặc cán bộ thích hợp. Không tự sửa hàng loạt dữ liệu cũ.

Thêm chỉ mục `schoolId/classId/subjectId/academicYearId/createdAt` cho truy vấn phiếu có lớp gốc.

## Kiểm chứng

- Backend: `npm test` đạt **507/507**, gồm **8 ca tích hợp mới** với vai trò mặc định thật và cơ sở dữ liệu cô lập. Bao gồm hai vai trò GV, gỡ một phân công trong khi vẫn giữ phân công khác, quyền sở hữu, đọc/tải bài nộp, điểm và trạng thái không đổi khi từ chối, khôi phục phân công, bản giáo án bị từ chối, lớp/môn/năm học chéo, lớp gốc do máy chủ xác định, dữ liệu cũ và chuyển lớp.
- Frontend: `npm test` đạt **39/39**; lint hai phía và `npm run build` cùng kiểm tra dung lượng build đều đạt.
- Playwright: **1/1** ca mới đạt. Trang bài tập mở trước khi gỡ phân công vẫn bị API từ chối thao tác; tải lại trang loại bài tập và phiếu khỏi danh sách. Gửi duyệt giáo án sau khi gỡ phân công trả 403, có thông báo lỗi và bản nháp giữ nguyên.
- Các ca tự động chạy trên MongoDB cô lập; local dùng lại dữ liệu demo hiện có.
- Local đã chạy bản sửa tại `http://127.0.0.1:5175`; health qua frontend trả 200 và kết nối DB thành công. Đối chiếu trước/sau khởi động lại giữ nguyên **58 collection, 24.561 document**.

Mã ca thử: `ExpressJS/src/tests/teacher/assignment-boundaries.integration.test.js` và `ReactJS/e2e/teacher-assignment-boundaries.spec.js`.

Phạm vi sửa là ba phát hiện đã xác nhận. Hai câu hỏi nghiệp vụ trong lượt rà soát trước về sổ liên lạc và lịch hẹn phụ huynh chưa thay đổi.
