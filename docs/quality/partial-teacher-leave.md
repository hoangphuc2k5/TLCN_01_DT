# Nghỉ dạy theo tiết và chọn lịch bù

Giáo viên có thể xin nghỉ cả ngày/khoảng ngày hoặc chọn một hay nhiều tiết trong một ngày từ lịch đã duyệt. Đơn cũ không có `absenceScope` tiếp tục được hiểu là nghỉ cả ngày. Chỉ đơn được duyệt mới tác động đến lịch và quyền điểm danh.

Với `absenceScope: PERIODS`, backend tự xác định lớp, môn và năm học từ tiết gốc; không tin các tham chiếu do trình duyệt gửi. Việc duyệt kiểm tra lại phân công, trạng thái giáo viên, thời gian hiệu lực TKB và nội dung tiết gốc. Các tiết còn lại trong ngày vẫn hoạt động. Tiết nghỉ đã được duyệt không được duyệt lại qua một đơn theo tiết khác.

Form dạy bù gọi `POST /leave-requests/makeup-availability` để nhận 10 tiết cùng trạng thái trống/bận và lý do. Endpoint chỉ dành cho giáo viên có quyền tạo đơn và có tiết gốc thuộc đơn nghỉ đã duyệt của chính mình. Phản hồi không chứa tên hoặc chi tiết lịch của người khác.

Lịch bù phải sau ngày nghỉ và trong cùng năm học. Kiểm tra chống trùng bao gồm giáo viên, lớp, phòng có nhập, các lịch bù đã duyệt, thời gian giáo viên đã xin nghỉ và một tiết gốc đã có lịch bù. Kiểm tra dùng chung tại xem trước, gửi đơn và duyệt. Đổi ngày, phòng hoặc tiết gốc sẽ xóa tiết bù đã chọn; lỗi tải lịch không cho chọn hoặc gửi tiết chưa được kiểm tra.

Đơn chờ duyệt chưa giữ chỗ. Quy trình duyệt tiếp tục dùng transaction và khóa phiên bản lịch của trường để ngăn hai yêu cầu được duyệt đồng thời chiếm cùng tiết. Hủy lịch bù đã duyệt giải phóng lịch và cho phép gửi đề xuất thay thế. Ngày/tiết là đơn vị xếp lịch; tính năng không áp dụng quy tắc cấm nhập theo giờ đồng hồ.

Kiểm chứng: kiểm thử tích hợp lịch dạy và điểm danh; kiểm thử Playwright tại 360, 768, 1280px cho nghỉ nhiều tiết/nhiều lớp, chọn tiết bù, thay phòng, lỗi tra cứu, duyệt, hiển thị tiết bù để điểm danh; quét WCAG AA trên form.
