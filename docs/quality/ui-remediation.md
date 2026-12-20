# Kết quả sửa giao diện EduMoet

Các mục dưới đây xuất phát từ [báo cáo Impeccable trước khi sửa](ui-audit-impeccable.md). Bản sửa nằm trên nhánh `fix/ui-audit-remediation`, dựa trên bản tích hợp local.

| Phát hiện | Thay đổi |
| --- | --- |
| Nhãn biểu đồ chuyên cần | Tính các vạch theo cùng thang tuyến tính với dữ liệu, điều chỉnh chiều rộng biểu đồ và thêm danh sách số liệu mở được bằng bàn phím. |
| Tương phản | Làm đậm màu nút tắt VNPay, nội dung hướng dẫn và số liệu ưu tiên. Điều chỉnh màu nội dung bảng thi trống. |
| Mật khẩu mẫu | Bỏ gợi ý tài khoản và mật khẩu trên trang đăng nhập. Khi seed ở chế độ production, yêu cầu `DEFAULT_PASSWORD` riêng dài ít nhất 12 ký tự trước khi xóa dữ liệu cũ. Không ghi mật khẩu ra log. |
| Tên trường và năm học | Hiển thị trên hàng riêng và cho phép xuống dòng ở điện thoại. |
| Chữ nhỏ | Tăng cỡ chữ phụ trên tổng quan và phần tài khoản. |
| Bảng bài tập | Hiển thị hướng dẫn khi bảng cần cuộn và cho phép cuộn bằng bàn phím. |
| Google Sign-In | Ẩn lựa chọn khi chưa cấu hình. Khi tải lỗi, hiển thị hướng dẫn cho người dùng. |
| Trang thi | Giữ một tiêu đề cấp một và dùng tiêu đề cấp hai cho các phần. |

## Kiểm chứng

Đã kiểm tra bản dựng với dữ liệu thử nghiệm tại 360, 768 và 1280 px. Thông tin phạm vi không bị cắt trong các lượt thử, trang không tràn ngang và bảng bài tập cuộn được bằng phím mũi tên. Đã chạy lại Impeccable trên mã nguồn và các trang tổng quan, học phí, bài tập, thi trực tuyến. Tổng quan ở 360 và 768 px cùng trang thi ở 360 px không còn cảnh báo trong lượt quét. Công cụ vẫn cảnh báo viền mục menu đang chọn và cấu trúc thẻ chứa thông báo. Các chi tiết này đã được đối chiếu với giao diện. Lượt quét học phí hết thời gian kiểm tra hover trên một số nút.

Frontend đạt 25 kiểm thử, lint và build. Backend đạt 456 kiểm thử, lint và bao phủ dòng nghiệp vụ 100%. Bộ kiểm thử trình duyệt đã đạt 78/78 trong một lượt. Bốn kiểm thử mới kiểm tra biểu đồ, phạm vi trường, đăng nhập, tiêu đề trang thi, cuộn bảng và tương phản nút VNPay.

Ảnh bản dựng với dữ liệu thử nghiệm ở [điện thoại](ui-remediation/dashboard-360.png), [máy tính](ui-remediation/dashboard-1280.png) và [trang đăng nhập](ui-remediation/login-360.png).

## Lưu ý triển khai

Tài khoản đã được tạo trước đây vẫn giữ mật khẩu cũ. Người vận hành cần đổi mật khẩu các tài khoản mẫu, đặt `JWT_SECRET` riêng và rà soát cấu hình triển khai trước khi mở hệ thống ra Internet. Hướng dẫn cấu hình seed nằm trong [tài liệu Compose](../deployment/local-compose.md).

Kiểm tra trình duyệt dùng Chromium với dữ liệu cục bộ. Chưa kiểm tra trình đọc màn hình thực tế, thiết bị cảm ứng thật hoặc đăng nhập Google với cấu hình thật.
