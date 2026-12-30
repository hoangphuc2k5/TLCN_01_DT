# Kết quả khảo sát sử dụng EduMoet

**Minh chứng TC1 và TC2.7 · Tổng hợp ngày 30/12/2026**

## Nguồn và phạm vi

Nguồn là workbook `Khao_sat_EduMoet_30_phan_hoi.xlsx` do nhóm cung cấp. Nhóm xác nhận đây là dữ liệu thu thực. Bản tổng hợp trong repository không chứa thông tin nhận dạng người tham gia. Workbook có 30 dòng phản hồi và 30 cột; mỗi dòng đều có vai trò, chức năng đã dùng, tác vụ chính, tự đánh giá hoàn thành, 10 câu SUS, thiết bị và góp ý.

Các vai trò được chọn gồm học sinh, giáo viên, phụ huynh, thủ thư, giáo vụ/ban giám hiệu và quản trị hệ thống/quản lý cụm. 19 phản hồi ghi dùng máy tính hoặc laptop; 11 ghi dùng điện thoại.

## Kết quả định lượng

| Chỉ số | Kết quả | Cách tính |
| --- | ---: | --- |
| Số phản hồi | 30 | Số dòng dữ liệu, không gồm hàng tiêu đề |
| Tự báo hoàn thành độc lập | 29/30 (96,7%) | Câu hỏi về cách hoàn thành tác vụ chính |
| Tự báo hoàn thành có hỗ trợ | 1/30 (3,3%) | Cùng câu hỏi |
| SUS trung bình | 85,0/100 | Chấm SUS chuẩn: câu lẻ trừ 1, câu chẵn lấy 5 trừ câu trả lời, tổng nhân 2,5 |
| SUS trung vị | 87,5/100 | Tính trên 30 điểm cá nhân |
| SUS nhỏ nhất – lớn nhất | 72,5–92,5 | Tính trên 30 điểm cá nhân |
| Người có SUS từ 80 trở lên | 23/30 (76,7%) | Ngưỡng tham khảo trong rubric |

## Diễn giải và giới hạn

Số liệu tự báo hoàn thành là tỷ lệ người trả lời nói họ hoàn thành tác vụ độc lập. Biểu mẫu không ghi thời gian thao tác, tiêu chí thành công quan sát được theo từng tác vụ, hay kết quả chấm của người điều phối. Vì vậy không diễn giải 96,7% thành tỷ lệ hoàn thành được quan sát độc lập.

SUS trung bình 85,0 vượt ngưỡng 80 trong rubric TC2.7 Mức 5. Tuy nhiên, workbook không có ngày thực hiện, mã người tham gia, danh sách ẩn danh riêng hay biên bản buổi thử. Nó cũng chưa chứng minh nhóm đã triển khai một vòng cải tiến rồi đo lại. Chỉ nên chốt mức rubric sau khi bổ sung các minh chứng này và xác nhận 30 người đều thuộc nhóm người dùng mục tiêu.

## Ước lượng thời điểm khảo sát

Workbook không lưu timestamp cho từng phản hồi. Theo mốc hồi tưởng nhóm cung cấp, thời gian khảo sát được ghi là **ước tính từ ngày 01 đến 10/12/2026**; không gán ngày riêng cho từng người trả lời.

Git không xác minh được khoảng này. Workbook được lưu lần cuối ngày 25/12/2026 lúc 13:40 giờ Việt Nam, chỉ cho biết thời điểm lưu tệp. Các commit ngày 26–27/12 có góp ý gần chủ đề menu và thời gian tải danh sách, nhưng không liên kết trực tiếp với buổi khảo sát. Vì vậy cần giữ nhãn **ước tính theo hồi tưởng của nhóm**, không ghi như ngày đã được hệ thống ghi nhận.

Các thay đổi sau khoảng ước tính có chủ đề gần với một số góp ý:

| Góp ý | Thay đổi code cùng chủ đề | Mốc |
| --- | --- | --- |
| Bố cục mobile/menu | Chỉnh sidebar và tương phản menu mobile | `8930958`, 14/12/2026 |
| Khả năng dùng/tốc độ | Audit accessibility/performance và cập nhật nhiều màn hình | `adf327e`, 20/12/2026 |
| Sắp xếp menu | Đặt mục thời khóa biểu liền kề môn học trên sidebar | `5e5828b`, 26/12/2026 |
| Tải danh sách | Thêm phân trang học phí và căn chỉnh số liệu dashboard | `47abb98`, 27/12/2026 |

Các mốc này cho thấy có thay đổi code cùng chủ đề sau khoảng khảo sát nhóm nhớ lại. Commit không dẫn tới survey, ticket hay biên bản; chưa thể kết luận các thay đổi được tạo ra do phản hồi đó. Chưa có kết quả UAT sau các thay đổi để đo trước/sau.

## Các thay đổi code có chủ đề gần với góp ý

| Góp ý trong khảo sát | Thay đổi sau khoảng khảo sát có chủ đề gần | Mốc |
| --- | --- | --- |
| Menu dễ nhóm hơn; bố cục mobile | Chỉnh sidebar/mobile menu contrast | `8930958`, 14/12/2026 |
| Hướng dẫn/khả năng dùng và tốc độ | Audit accessibility/performance và cập nhật UI ở nhiều màn hình | `adf327e`, 20/12/2026 |
| Sắp xếp menu | Đặt mục thời khóa biểu liền kề môn học trong sidebar | `5e5828b`, 26/12/2026 |
| Tải danh sách nhanh, lọc và số liệu học phí | Thêm phân trang học phí và căn chỉnh số dashboard | `47abb98`, 27/12/2026 |

Đây là các thay đổi có chủ đề tương tự và xảy ra sau khoảng khảo sát ước tính. Repo không có ticket, PR hay biên bản nối trực tiếp các commit này với phản hồi trong workbook; không ghi chúng là sửa theo UAT nếu nhóm không có thêm chứng cứ. Chưa có dữ liệu UAT sau thay đổi để so sánh trước/sau.

Danh sách [mã người tham gia đã ẩn danh](user-evaluation-participants.csv) được tạo theo thứ tự dòng trong workbook, không chứa tên/liên hệ. Mã này giúp truy vết phép tính trong bảng nguồn nhưng không thay cho biên bản thu thập hoặc xác nhận nhóm người dùng mục tiêu.

## Hồ sơ cần lưu cùng kết quả

- Lưu workbook gốc trong kho nội bộ có giới hạn quyền; không commit bản có thông tin nhận dạng.
- Bổ sung ngày, cách tuyển người tham gia và biên bản buổi thử.
- Xác nhận nhóm người dùng mục tiêu, kịch bản và tiêu chí đạt của từng tác vụ.
- Chọn một hoặc nhiều góp ý, ghi thay đổi/commit tương ứng rồi đo lại cùng tác vụ và SUS để chứng minh vòng cải tiến.
