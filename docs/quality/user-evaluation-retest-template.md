# Mẫu ghi nhận lượt UAT sau cải tiến

Dùng mẫu này sau khi nhóm chọn một góp ý thật, triển khai thay đổi và mời người dùng thử lại. Để trống trường chưa có dữ liệu; không điền hồi tố kết quả không được quan sát.

## 1. Thông tin lượt thử

| Trường | Nội dung cần ghi |
| --- | --- |
| Ngày và khoảng giờ |  |
| Người điều phối |  |
| Môi trường và URL |  |
| Commit/SHA được thử |  |
| Thiết bị/trình duyệt |  |
| Vai trò người dùng mục tiêu |  |
| Số người tham gia |  |
| Cách tuyển người tham gia và xác nhận đồng ý |  |

## 2. Thay đổi được kiểm chứng

| Góp ý nguồn | Vấn đề quan sát | Thay đổi đã triển khai | Commit/PR | Ngày triển khai |
| --- | --- | --- | --- | --- |
| Khảo sát đầu: muốn menu được nhóm rõ hơn | Người dùng cần tìm được lịch học trong menu theo vai trò | Xếp Thời khóa biểu ngay sau Môn học trong sidebar; đây là thay đổi cùng chủ đề, chưa có issue/PR nối trực tiếp với survey | `5e5828bab2315d34b7ea88720379fe30bc68a7c3` | 26/12/2026 |

Mã nguồn có [Playwright regression](../../ReactJS/e2e/role-menu-coverage.spec.js) kiểm tra vị trí menu và CI sau merge PR #95 đã pass E2E. Đây là kiểm tra tự động về thứ tự menu; lượt UAT vẫn cần người dùng mục tiêu tự tìm và mở lịch.

## 3. Kịch bản và điều kiện thành công

Viết điều kiện có thể quan sát trước khi chạy, chẳng hạn người dùng hoàn thành thao tác, lưu thành công và thấy đúng dữ liệu trong phạm vi của mình.

| Mã tác vụ | Vai trò | Các bước ngắn | Điều kiện thành công | Dữ liệu/fixture |
| --- | --- | --- | --- | --- |
| TASK-MENU-01 | Giáo viên đúng nhóm người dùng | Đăng nhập, tìm Thời khóa biểu trong sidebar, mở lịch tuần rồi quay lại Môn học | Tự tìm đúng mục và mở lịch tuần không cần điều phối viên chỉ vị trí; ghi thời gian và số lần cần trợ giúp | Tài khoản test theo vai trò, dữ liệu lớp/lịch đã chuẩn bị |
| TASK-02 |  |  |  |  |

## 4. Kết quả quan sát theo người và tác vụ

Dùng mã UAT ẩn danh, ví dụ `U01`. Không ghi tên, trường, email, số điện thoại hoặc mã học sinh.

| Mã người | Vai trò | Mã tác vụ | Hoàn thành theo tiêu chí? | Tự làm hay cần trợ giúp? | Thời gian | Lỗi/ghi chú |
| --- | --- | --- | --- | --- | --- | --- |
| U01 |  |  |  |  |  |  |

Tính tỷ lệ hoàn thành từ số lượt đạt tiêu chí chia tổng lượt đã thử, đồng thời báo số người và số lượt thử. Báo riêng tỷ lệ tự làm và tỷ lệ cần hỗ trợ. Không gộp kết quả tự báo vào kết quả quan sát.

## 5. SUS trước và sau

Nếu đo SUS, dùng cùng 10 câu và cùng cách tính ở hai lượt. Với câu trả lời 1–5, câu lẻ tính `điểm - 1`, câu chẵn tính `5 - điểm`; cộng 10 câu rồi nhân 2,5. Báo n, trung bình và khoảng điểm của từng lượt. Nếu nhóm người sau khác nhóm đầu, ghi rõ để tránh coi đây là phép đo ghép cặp.

| Mốc | Số người | SUS trung bình | Trung vị | Khoảng điểm | Ghi chú nhóm người |
| --- | ---: | ---: | ---: | ---: | --- |
| Lượt khảo sát đầu | 30 | 85,0 | 87,5 | 72,5–92,5 | Workbook ban đầu; thời điểm ước tính 01–10/12/2026 |
| Sau cải tiến |  |  |  |  |  |

## 6. Kết luận vòng cải tiến

- Góp ý đã chọn:
- Thay đổi đã triển khai và minh chứng commit:
- Kết quả tác vụ trước/sau:
- SUS trước/sau (nếu đo):
- Vấn đề còn lại:
- Người ghi nhận và ngày lập biên bản:
