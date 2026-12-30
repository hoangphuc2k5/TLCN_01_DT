# Tổng hợp khảo sát thực trạng tại đơn vị giáo dục

**Minh chứng TC1 và đầu vào phân tích nghiệp vụ · Tổng hợp ngày 30/12/2026**

## Nguồn và bảo vệ dữ liệu

Nguồn là workbook `PHIẾU KHẢO SÁT THỰC TRẠNG_TLCN_01_ĐT (Câu trả lời).xlsx` do nhóm cung cấp. Nhóm xác nhận các phản hồi là dữ liệu thu thực. Bảng nguồn có 18 dòng phản hồi từ 10 đơn vị và chứa tên, đơn vị, vai trò cùng thông tin liên hệ. Các thông tin nhận dạng không được chép vào tài liệu này hoặc commit lên repository.

## Quy mô và phạm vi câu hỏi

- 18 người trả lời; 10 đơn vị khác nhau trong trường đơn vị.
- Vai trò ghi trong phiếu: 10 giáo viên chủ nhiệm, 5 giáo viên bộ môn, 1 ban giám hiệu, 1 người chọn “Khác”, và 1 người chọn nhiều vai trò.
- Phiếu hỏi quy mô đơn vị, công cụ đang dùng, hạ tầng, mức độ thành thạo công nghệ, mức sẵn sàng chuyển đổi và ưu tiên chức năng.
- Phiếu có 10 khối câu hỏi về hiện trạng, khó khăn và kỳ vọng. Có 180/180 ô hiện trạng được trả lời; 70/180 ô khó khăn và 63/180 ô kỳ vọng có nội dung.

## Ánh xạ suy ra từ câu trả lời

Tên cột chỉ ghi khối 1–10. Bảng dưới đây suy ra chủ đề từ câu trả lời hiện trạng và được dùng làm nhãn làm việc; đây không phải tên câu hỏi gốc đã xác minh.

| Khối | Chủ đề suy ra | Căn cứ tổng hợp trong 18 câu trả lời | Độ chắc chắn |
| ---: | --- | --- | --- |
| 1 | Tài khoản và quản lý người dùng | 14 câu trả lời chọn hệ thống quản lý tài khoản riêng; 4 chọn Excel/file dùng chung. | Cao |
| 2 | Xếp thời khóa biểu | 10 nói dùng công cụ xếp lịch; 5 nói xếp thủ công bằng Excel/giấy. | Cao |
| 3 | Điểm danh | 11 nói giáo viên tự theo dõi; 6 nói dùng Excel/ứng dụng nội bộ. | Cao |
| 4 | Quản lý điểm và học bạ | 17 nói có phần mềm quản lý điểm/học bạ điện tử; 1 nói nhập điểm và tính trung bình thủ công. | Cao |
| 5 | Học liệu và bài tập trực tuyến | Câu trả lời xoay quanh gửi qua nhóm chat/email và việc chưa triển khai học liệu/bài tập trực tuyến. | Khá cao |
| 6 | Kiểm tra và thi | 16 nói chỉ kiểm tra trên giấy; 2 nói có dùng công cụ trực tuyến rời rạc. | Cao |
| 7 | Học phí và thanh toán | 11 nói có kênh thanh toán trực tuyến; 7 nói đối chiếu chuyển khoản bằng Excel. | Cao |
| 8 | Thư viện/cơ sở vật chất | Câu trả lời gộp hai mảng trong cùng lựa chọn; chưa đủ căn cứ để tách thành hai quy trình. | Trung bình |
| 9 | Liên lạc và thông báo | 13 nói dùng Zalo/SMS/điện thoại; 3 nói có kênh thông báo tự động. | Cao |
| 10 | Báo cáo và dashboard | 9 nói có báo cáo/biểu đồ tự động; 8 nói tổng hợp bằng Excel. | Cao |

Có thể dùng ánh xạ này để sắp xếp và tổng hợp câu trả lời. Trước khi đưa sơ đồ as-is vào hồ sơ chính thức, nhóm/GVHD nên xác nhận tên khối, đặc biệt khối 8. Câu trả lời khảo sát chưa mô tả đầy đủ các bước, người phê duyệt và ngoại lệ; cần hỏi bổ sung các chi tiết đó để vẽ quy trình chính xác. Cũng cần bổ sung đối chiếu giải pháp hiện có và bộ KPI đã thống nhất để hoàn thiện TC1.

## Cách dùng an toàn

- Chỉ đưa số tổng hợp và nội dung đã ẩn danh vào báo cáo/repository.
- Giữ workbook gốc ở kho nội bộ được phân quyền; không commit workbook gốc.
- Khi trích dẫn phản hồi định tính, bỏ tên người, tên trường, email/điện thoại và chi tiết có thể nhận dạng đơn vị.
- Ghi phương pháp chọn người trả lời, thời gian khảo sát và cách gộp đơn vị nếu dùng kết quả để tính KPI.
