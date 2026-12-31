# Tổng hợp khảo sát thực trạng tại đơn vị giáo dục

**Minh chứng TC1 và đầu vào phân tích nghiệp vụ · Tổng hợp ngày 30/12/2026**

## Nguồn và bảo vệ dữ liệu

Nguồn là workbook `PHIẾU KHẢO SÁT THỰC TRẠNG_TLCN_01_ĐT (Câu trả lời).xlsx` do nhóm cung cấp. Nhóm xác nhận các phản hồi là dữ liệu thu thực. Bảng nguồn có 18 dòng phản hồi, chứa tên, đơn vị, vai trò và thông tin liên hệ. Có 10 chuỗi tên đơn vị thô; sau khi bỏ khoảng trắng đầu/cuối còn 9 tên khác nhau. Đây là đếm tên khai báo, chưa đối chiếu định danh từng đơn vị. Các thông tin nhận dạng không được chép vào tài liệu này hoặc commit lên repository.

## Quy mô và phạm vi câu hỏi

Số liệu được tái tính từ workbook bằng [script chuẩn hóa](survey-metrics.py); [kết quả JSON](survey-metrics.json) lưu SHA-256 của hai nguồn và số tổng hợp, không lưu tên đơn vị/người trả lời. Chạy `python docs/quality/survey-metrics.py "<duong-dan-zip>"` từ gốc repo để đối chiếu lại.

- 18 dòng phản hồi; 9 tên đơn vị khác nhau sau khi bỏ khoảng trắng đầu/cuối. Số 10 ghi trước đây là đếm chuỗi thô, gồm khác biệt khoảng trắng.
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

## Đối chiếu quy định công khai

Quy định giúp xác định nghĩa vụ và dữ liệu mà trường phải quản lý; quy định không cho biết trường cụ thể đang chuyển hồ sơ giữa những ai, duyệt ở màn hình nào hoặc dùng biểu mẫu nội bộ nào. Các điểm dưới đây là khung tham chiếu, không được trình bày thành quy trình as-is của đơn vị khảo sát.

| Mảng | Nguồn công khai áp dụng hoặc liên quan | Điều rút ra cho mô hình tham chiếu | Phần vẫn phải xác nhận tại trường |
| --- | --- | --- | --- |
| Tổ chức trường, hồ sơ, thiết bị và hoạt động | [Thông tư 15/2026/TT-BGDĐT về điều lệ trường phổ thông](https://vanban.chinhphu.vn/?classid=1&docid=217678&pageid=27160&typegroupid=6), hiệu lực 10/05/2026 | Dùng để rà vai trò và trách nhiệm quản lý trường, lớp, đội ngũ, học sinh, thiết bị và hoạt động giáo dục. | Quy trình nội bộ, người nhập/duyệt và biểu mẫu của từng trường. |
| Tiếp nhận/tuyển sinh đầu cấp | [Thông tư 30/2024/TT-BGDĐT](https://vanban.chinhphu.vn/?docid=212363&pageid=27160), hiệu lực 14/02/2025; [Thông tư 113/2026/TT-BGDĐT](https://vanban.chinhphu.vn/?classid=0&docid=220820&pageid=27160), hiệu lực 06/02/2027 | Với hồ sơ/bối cảnh trước 06/02/2027, đối chiếu quy chế 30/2024. Quy chế 113/2026 đã ban hành nhưng chưa có hiệu lực tại ngày chốt hồ sơ 30/12/2026. | Kế hoạch tuyển sinh địa phương, phân tuyến/chỉ tiêu, hồ sơ cụ thể, lịch nhận và cách xử lý thiếu/sai hồ sơ. Khảo sát 18 người không có khối hiện trạng tuyển sinh riêng. |
| Điểm, học bạ và đánh giá | [Thông tư 22/2021/TT-BGDĐT](https://vanban.chinhphu.vn/?docid=203926&pageid=27160) cho THCS/THPT, được sửa đổi bởi [Thông tư 89/2026/TT-BGDĐT](https://vanban.chinhphu.vn/?docid=220070&pageid=27160&typegroupid=6), hiệu lực 01/12/2026; bậc tiểu học theo Thông tư 27/2020 và sửa đổi hiện hành | Mô hình phải phân biệt cấp học và kiểu đánh giá tương ứng; không gom mọi cấp vào một quy tắc tính điểm. | Lịch khóa sổ, người nhập/duyệt, cách xử lý sửa điểm và quy trình công bố tại từng đơn vị. |
| Học phí và khoản thu | [Nghị định 238/2025/NĐ-CP](https://vanban.chinhphu.vn/?classid=1&docid=215169&pageid=27160), hiệu lực 03/09/2025 | Dùng làm tham chiếu chính sách học phí, miễn/giảm/hỗ trợ và giá dịch vụ; không suy ra một luồng thanh toán duy nhất cho mọi trường. | Danh mục khoản thu địa phương/đơn vị, người lập-duyệt, kỳ thu, đối soát và ngoại lệ. |
| Dữ liệu, báo cáo và liên thông | [Thông tư 42/2021/TT-BGDĐT về cơ sở dữ liệu giáo dục và đào tạo](https://vanban.chinhphu.vn/?docid=205058&pageid=27160) | Rà trường dữ liệu, phạm vi báo cáo và trách nhiệm cập nhật dữ liệu giáo dục. | Ai nhập, ai kiểm tra, thời điểm chốt và báo cáo nội bộ cụ thể. |
| Liên lạc gia đình/nhà trường | [Thông tư 03/2026/TT-BGDĐT về quy tắc ứng xử của nhà giáo](https://vanban.chinhphu.vn/?docid=216876&pageid=27160&typegroupid=6) | Có thể dùng để rà yêu cầu ứng xử trong giao tiếp giáo dục. | Kênh liên lạc, nội dung được gửi, người chịu trách nhiệm và cách xử lý phản hồi là quy định vận hành của đơn vị. |

**Kết luận nghiên cứu:** có thể hoàn thiện bản đối chiếu quy định và hiện trạng công cụ từ khảo sát. Không có nguồn công khai nào thay thế được quan sát/phỏng vấn để xác nhận thứ tự thao tác, phê duyệt và ngoại lệ của chính đơn vị. Khối tuyển sinh cũng cần xác minh riêng nếu nhóm chọn nó làm luồng chính.

## Cách dùng an toàn

- Chỉ đưa số tổng hợp và nội dung đã ẩn danh vào báo cáo/repository.
- Giữ workbook gốc ở kho nội bộ được phân quyền; không commit workbook gốc.
- Khi trích dẫn phản hồi định tính, bỏ tên người, tên trường, email/điện thoại và chi tiết có thể nhận dạng đơn vị.
- Ghi phương pháp chọn người trả lời, thời gian khảo sát và cách gộp đơn vị nếu dùng kết quả để tính KPI.
