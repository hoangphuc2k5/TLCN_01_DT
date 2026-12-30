# Tổng hợp khảo sát thực trạng tại đơn vị giáo dục

**Minh chứng TC1 và đầu vào phân tích nghiệp vụ · Tổng hợp ngày 30/12/2026**

## Nguồn và bảo vệ dữ liệu

Nguồn là workbook `PHIẾU KHẢO SÁT THỰC TRẠNG_TLCN_01_ĐT (Câu trả lời).xlsx` do nhóm cung cấp. Nhóm xác nhận các phản hồi là dữ liệu thu thực. Bảng nguồn có 18 dòng phản hồi từ 10 đơn vị và chứa tên, đơn vị, vai trò cùng thông tin liên hệ. Các thông tin nhận dạng không được chép vào tài liệu này hoặc commit lên repository.

## Quy mô và phạm vi câu hỏi

- 18 người trả lời; 10 đơn vị khác nhau trong trường đơn vị.
- Vai trò ghi trong phiếu: 10 giáo viên chủ nhiệm, 5 giáo viên bộ môn, 1 ban giám hiệu, 1 người chọn “Khác”, và 1 người chọn nhiều vai trò.
- Phiếu hỏi quy mô đơn vị, công cụ đang dùng, hạ tầng, mức độ thành thạo công nghệ, mức sẵn sàng chuyển đổi và ưu tiên chức năng.
- Phiếu có 10 khối câu hỏi về hiện trạng, khó khăn và kỳ vọng. Có 180/180 ô hiện trạng được trả lời; 70/180 ô khó khăn và 63/180 ô kỳ vọng có nội dung.

## Giới hạn khi chuyển thành quy trình as-is

Trong bản Excel, tên cột cho 10 khối lặp chỉ phân biệt bằng hậu tố 1–10; không có nhãn tên quy trình trong header. Không thể gán chắc chắn nội dung từng khối cho tuyển sinh, điểm danh hay nghiệp vụ cụ thể chỉ từ header. Cần đối chiếu thứ tự câu hỏi trong biểu mẫu gốc hoặc hỏi lại người phụ trách trước khi vẽ BPMN/Activity as-is.

Phản hồi khảo sát giúp mô tả bối cảnh và nhu cầu, nhưng tự nó chưa thay cho biên bản xác nhận quy trình, vai trò phê duyệt và ngoại lệ của từng luồng. Cũng cần bổ sung đối chiếu giải pháp hiện có và bộ KPI đã được nhóm/GVHD thống nhất để hoàn thiện TC1.

## Cách dùng an toàn

- Chỉ đưa số tổng hợp và nội dung đã ẩn danh vào báo cáo/repository.
- Giữ workbook gốc ở kho nội bộ được phân quyền; không commit workbook gốc.
- Khi trích dẫn phản hồi định tính, bỏ tên người, tên trường, email/điện thoại và chi tiết có thể nhận dạng đơn vị.
- Ghi phương pháp chọn người trả lời, thời gian khảo sát và cách gộp đơn vị nếu dùng kết quả để tính KPI.
