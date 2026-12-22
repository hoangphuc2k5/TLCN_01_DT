# Phạm vi đọc dữ liệu của giáo viên

Ngày kiểm chứng: 22/12/2026. Nhánh `fix/teacher-read-scope` được tạo từ `origin/Develop` tại `e43e48f` và mang theo các thay đổi local trước đó.

## Ba thay đổi

1. **Lịch sử điểm danh và xuất Excel:** phân công dạy bộ môn chỉ cấp quyền đọc đúng cặp lớp/môn. API JSON và xuất Excel dùng chung phạm vi, nên truyền thêm bộ lọc lớp, môn hoặc trường không mở rộng được quyền. GVCN giữ quyền theo dõi toàn bộ điểm danh của lớp chủ nhiệm; tại lớp chỉ dạy bộ môn, GVCN chịu cùng giới hạn môn như GV bộ môn. Quy tắc ghi điểm danh theo lịch đã duyệt được giữ nguyên.
2. **Đề thi và bài làm:** phạm vi đọc của GV phải khớp lớp, môn và năm học của từng phân công. Đổi năm học của một lớp không cấp quyền đọc đáp án hoặc bài làm của năm cũ cho GV chỉ được giao năm mới. Danh sách đề, chi tiết đề, danh sách bài làm và kiểm tra phạm vi trước khi sửa/chấm đều dùng quy tắc này. Đọc danh sách cũng không tự nộp hoặc chấm các lượt thi nằm ngoài phạm vi. Đề chung không gắn môn vẫn theo quy tắc cũ, nhưng phải khớp lớp/năm học.
3. **Thống kê bài tập:** dashboard gọi trực tiếp phạm vi bài tập của service `homework`, dùng cùng điều kiện trường, tác giả và phân công lớp/môn/năm học như danh sách bài tập. Khi gỡ một phân công, các bài tập và lượt nộp tương ứng ngừng được tính; gỡ hết phân công thì cả bốn bộ đếm về 0. Quyền chủ nhiệm không thay thế phân công trong thống kê bài tập.

## Dữ liệu cũ

GV bộ môn không được đọc điểm danh thiếu môn hoặc đề thiếu năm học thông qua phân công bộ môn vì chưa thể xác định đúng phạm vi. Không tự suy đoán môn/năm học và không sửa hàng loạt các bản ghi cũ. Quản lý và quyền giám sát lớp chủ nhiệm vẫn theo quy tắc tương ứng đang có. Dữ liệu HS/PH vẫn được lọc theo quan hệ cá nhân.

Hai fixture kiểm thử cũ được bổ sung môn điểm danh và năm học đề thi để tiếp tục kiểm tra các quan hệ được cấp quyền với dữ liệu đầy đủ; thêm ca kiểm tra riêng cho dữ liệu thiếu thông tin.

## Kiểm chứng

- Sáu ca tích hợp mới, chạy qua API thật với hai vai trò mặc định trên MongoDB cô lập: kiểm tra cặp lớp/môn, ghi chú HS trong Excel, không mở rộng quyền qua query, gỡ phân công, giám sát lớp chủ nhiệm, tái sử dụng lớp sang năm mới, đề thiếu năm học, lượt thi ngoài phạm vi không bị tự nộp, khôi phục phân công năm cũ và bộ đếm bài tập theo từng lần gỡ phân công.
- Một ca Playwright kiểm tra lịch sử điểm danh, tải Excel, dashboard sau gỡ phân công và màn hình thi khi lớp đổi năm học. Có cả dữ liệu được phép hiển thị để tránh trường hợp chặn nhầm toàn bộ danh sách.
- Các kiểm thử dùng dữ liệu giả lập và cơ sở dữ liệu cô lập. Local tiếp tục dùng bộ demo đã có.
- Kết quả cuối: backend **513/513**, frontend **39/39**, Playwright mới **1/1**; lint hai phía, build và kiểm tra dung lượng build đều đạt.
- Local đã cập nhật tại `http://127.0.0.1:5175`; health qua frontend trả 200 và DB kết nối thành công. Đối chiếu trước/sau khởi động lại giữ nguyên **58 collection, 24.561 document**.

Mã kiểm thử:

- `ExpressJS/src/tests/teacher/read-scope.integration.test.js`
- `ReactJS/e2e/teacher-read-scope.spec.js`

Chưa thay đổi hai quy tắc nghiệp vụ đã nêu riêng ở lượt rà soát trước về sổ liên lạc và lịch hẹn phụ huynh.
