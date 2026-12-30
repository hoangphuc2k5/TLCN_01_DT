# Kiểm tra kỹ thuật luồng menu do trợ lý thực hiện

Ngày thực hiện 30/12/2026. Phạm vi mã ứng dụng ở baseline `3679163`, nhánh hồ sơ `refactor/consolidate-project-evidence`. Người thực hiện là Codex qua Playwright/Chromium headless, không có người dùng mục tiêu tham gia lượt này.

## Điều kiện và thao tác

Chạy bản Vite production preview tại loopback `127.0.0.1:5175`, API fixture tại `127.0.0.1:8091`, MongoDB replica set tạm dùng MongoDB 7.0.14 và Node.js 22.24.0. Toàn bộ tài khoản và dữ liệu trong lượt này do fixture tạo, không ghi lên preview/production. Ngày trình duyệt cố định 07/09/2026 để trùng lịch fixture; đây là dữ liệu mô phỏng và không phải ngày khảo sát.

Mỗi vai trò đăng nhập, mở nhóm menu, xác nhận Thời khóa biểu đứng ngay sau Môn học, mở trang `/timetable`, chờ hết trạng thái tải và quay lại `/courses`. Có chụp ảnh màn hình của trang lịch. Không kiểm tra độ đúng của từng tiết học, khả năng tự tìm menu của người thật hoặc độ trễ mạng thực tế.

| Vai trò fixture | Thứ tự menu đúng | Mở lịch | Quay lại Môn học | Kết quả |
| --- | --- | --- | --- | --- |
| Giáo viên | Đạt | Đạt | Đạt | Pass |
| Giáo viên chủ nhiệm | Đạt | Đạt | Đạt | Pass |
| Học sinh | Đạt | Đạt | Đạt | Pass |
| Phụ huynh | Đạt | Đạt | Đạt | Pass |

Kết quả Playwright **4/4 pass**, tổng lượt chạy 21,6 giây gồm thiết lập và kiểm tra. Không dùng thời gian test tự động làm thời gian người dùng hoàn thành tác vụ. Không có phiếu SUS lượt sau, nên không tính điểm SUS hay cải thiện định lượng so với 30 người khảo sát đầu.

## Hồ sơ lưu của lượt kiểm tra

Spec, config, log và ảnh được lưu trong thư mục artifact của phiên làm việc `repo-evidence`, tên `assistant-review.spec.mjs`, `assistant-review.config.mjs`, `assistant-review.log` và `assistant-browser-results`. Báo cáo này ghi kết quả kiểm tra thực tế; không đổi tên chúng thành biên bản UAT người dùng thật.

## Rà văn bản với mẫu cục bộ

Đã so báo cáo `289_23110287_23110358_BaoCao.docx` với ba mẫu do nhóm cung cấp. Đọc phần thân Word, chuyển chữ thường, tách token theo chữ/số, so chuỗi đúng 12 token liên tiếp trong từng đoạn. Không so hình, OCR, header/footer hoặc kho luận văn bên ngoài. Chi tiết vị trí đoạn và mã băm nguồn ở [JSON so mẫu](local-template-comparison.json).

| Mẫu đối chiếu | Số đoạn có ít nhất một chuỗi trùng |
| --- | ---: |
| BaoCao-Mau-ThayPhung.docx | 8 |
| BaoCaoTomTat_Mẫu.docx | 0 |
| Mau-5-TrinhBay-BaoCao.docx | 9 |

Các đoạn được phát hiện thuộc lời cảm ơn, tiêu đề chương/mục/bảng, tên bản cam kết trong danh mục tham khảo và nội dung biểu mẫu nhận xét. Một đoạn có thể trùng nhiều mẫu, nên không cộng các số trên thành số đoạn trùng riêng biệt. Đây là so mẫu cục bộ, không phải tỷ lệ trùng lặp chính thức hay kết luận đạo văn. Chưa có căn cứ để điền tỷ lệ vào Phụ lục I.
