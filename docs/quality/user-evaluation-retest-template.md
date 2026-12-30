# Mẫu ghi nhận lượt UAT sau cải tiến

Dùng mẫu này sau khi nhóm chọn một góp ý thật, triển khai thay đổi và mời người dùng thử lại. Để trống trường chưa có dữ liệu; không điền hồi tố kết quả không được quan sát.

## Cách chạy ngay

1. Mở [phiếu UAT HTML](uat-session.html) bằng trình duyệt. Trang hoạt động tại máy, không gửi dữ liệu lên server. Dữ liệu chưa tải xuống mất khi đóng/tải lại trang.
2. Chuẩn bị tài khoản giáo viên và lịch tuần bằng dữ liệu test; xác nhận URL mở được cho người tham gia, ghi đúng SHA triển khai. Phiếu đo hiện cố định tác vụ menu cho giáo viên, không dùng để kết luận mọi luồng đều đã thử lại.
3. Mời người dùng mục tiêu đồng ý tham gia; ghi ngày giờ/múi giờ thật. Giao đề trung lập và bấm giờ khi bắt đầu. Nếu sau 10 phút chưa xong, dừng và ghi không hoàn thành; hỗ trợ được ghi riêng.
4. Người tham gia điền cùng 10 câu SUS sau khi dùng. Mỗi người một mã và một bản ghi trong buổi; nếu dùng lại U01–U30 cần có bảng đối chiếu nội bộ bảo đảm đó là cùng người. Nếu không, dùng mã mới và ghi khác mẫu.
5. Sau mỗi người, tải JSON để tránh mất dữ liệu. Phiếu tính tỷ lệ đạt, tỷ lệ đạt độc lập và SUS trung bình; kết quả lượt đầu 96,7% là tự báo nên không so trực tiếp với tỷ lệ quan sát lượt sau.
6. Lưu JSON thật cùng biên bản này và minh chứng môi trường. Ghi kết quả không cải thiện nếu số đo không tăng; không điền trước kết luận.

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

## 4. Kết quả quan sát theo người và tác vụ

Dùng mã UAT ẩn danh, ví dụ `U01`. Không ghi tên, trường, email, số điện thoại hoặc mã học sinh.

| Mã người | Vai trò | Mã tác vụ | Hoàn thành theo tiêu chí? | Tự làm hay cần trợ giúp? | Thời gian | Lỗi/ghi chú |
| --- | --- | --- | --- | --- | --- | --- |
| U01 |  |  |  |  |  |  |

Tính tỷ lệ hoàn thành từ số lượt đạt tiêu chí chia tổng lượt đã thử, đồng thời báo số người và số lượt thử. Báo riêng tỷ lệ tự làm và tỷ lệ cần hỗ trợ. Không gộp kết quả tự báo vào kết quả quan sát.

## 5. SUS trước và sau

Nếu đo SUS, dùng cùng 10 câu và cùng cách tính ở hai lượt. Với câu trả lời 1–5, câu lẻ tính `điểm - 1`, câu chẵn tính `5 - điểm`; cộng 10 câu rồi nhân 2,5. Báo n, trung bình và khoảng điểm của từng lượt. Nếu nhóm người sau khác nhóm đầu, ghi rõ để tránh coi đây là phép đo ghép cặp.

Lượt đầu gồm nhiều vai trò và tác vụ khác nhau. Lượt mới chỉ tìm menu là phép đo hẹp hơn, nên chênh lệch SUS trung bình với 85,0 không tự chứng minh thay đổi menu làm tăng khả năng dùng của toàn hệ thống. Muốn so sánh tác động, cần cùng nhóm người và cùng tác vụ trên phiên bản trước/sau, cùng thiết bị và điều kiện hướng dẫn, đồng thời lưu SHA của cả hai. Nếu chỉ chạy một phiên bản, báo đây là kết quả sau cải tiến và giới hạn so sánh.

| Mốc | Số người | SUS trung bình | Trung vị | Khoảng điểm | Ghi chú nhóm người |
| --- | ---: | ---: | ---: | ---: | --- |
| Lượt khảo sát đầu | 30 | 85,0 | 87,5 | 72,5–92,5 | Workbook ban đầu; khoảng 01–10/12/2026 do nhóm đề nghị, chưa xác minh |
| Sau cải tiến |  |  |  |  |  |

## 6. Kết luận vòng cải tiến

- Góp ý đã chọn:
- Thay đổi đã triển khai và minh chứng commit:
- Kết quả tác vụ trước/sau:
- SUS trước/sau (nếu đo):
- Vấn đề còn lại:
- Người ghi nhận và ngày lập biên bản:
