# Phân quyền tạo học liệu

Form thêm học liệu dùng cùng nguồn phân công với giao bài tập và nhập điểm. Giáo viên bộ môn và giáo viên chủ nhiệm chỉ được chọn lớp có phân công; môn được lọc theo lớp và năm học của lớp. Khi chưa chọn lớp, danh sách môn gồm các môn giáo viên được phân công. Đổi/xóa lớp sẽ xóa lựa chọn môn cũ. Lỗi tải phân công chặn việc lưu thay vì hiển thị toàn bộ môn.

Backend kiểm tra môn cả khi không có `classId`. Khi có lớp, lớp/môn/năm học phải khớp cùng phân công; chủ nhiệm không tự cấp quyền ghi học liệu môn khác. Kiểm tra dùng chung cho `POST /materials` và `POST /materials/upload`, trước khi file được tạo hoặc giữ dung lượng. Backend kiểm tra phân công hiện tại ở mỗi lần gửi, bao gồm khi phân công bị gỡ sau lúc mở form.

Lớp và môn vẫn là trường tùy chọn cho học liệu chung. Quyền tạo của các vai trò quản lý tiếp tục theo RBAC hiện có. Quyền đọc/chia sẻ theo trường, lớp của học sinh và quan hệ phụ huynh, quyền xóa, xem lượt tải không thay đổi.

`isShared` được chuẩn hóa tại cùng một chỗ cho JSON và multipart: `true`/`"true"` là chia sẻ; `false`/`"false"` là riêng tư. Bỏ qua trường này giữ mặc định chia sẻ hiện có. Các giá trị khác, gồm `null`, số, chuỗi trống, mảng và object, bị từ chối với HTTP 400.

Kiểm chứng bằng API trên MongoDB cô lập: sai môn khi không chọn lớp, sai cặp lớp/môn, sai năm học, chủ nhiệm thiếu phân công, phân công bị gỡ, trường ngoài phạm vi, bảo toàn quyền đọc/xóa/lượt tải, chuẩn hóa chia sẻ và không chiếm quota khi từ chối upload. Playwright kiểm tra form ở 360/768/1280px, lưu link và file riêng tư, xóa môn khi đổi lớp, lỗi tải phân công, giáo viên chưa có phân công, từ chối lưu khi phân công bị gỡ; quét WCAG AA trên form.
