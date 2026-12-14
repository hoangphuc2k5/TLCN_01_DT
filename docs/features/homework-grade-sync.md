# Đồng bộ điểm bài tập vào sổ điểm

Giáo viên mở **Bài tập → Bài nộp**, chọn học kỳ 1 hoặc 2 rồi chọn **Vào sổ điểm** cho một học sinh hoặc **Đồng bộ tất cả bài đã chấm**. Điểm được ghi vào cột `QUIZ_15`, hệ số 1, quy đổi từ điểm tối đa của bài tập về thang 10 và làm tròn hai chữ số thập phân. Ví dụ 15/20 thành 7,5/10. Giáo viên phải có quyền xem bài tập và tạo/cập nhật điểm; backend vẫn kiểm tra trường, lớp/môn được phân công và phạm vi bài tập.

API: `POST /v1/api/assignment-submissions/:submissionId/sync-grade`, body `{ "semester": 2 }`. Server lấy học sinh, môn, lớp, năm học, điểm đã chấm và điểm tối đa từ dữ liệu lưu; không nhận điểm do client khai báo. Bài chưa chấm hoặc không còn thuộc phạm vi sẽ bị từ chối.

Mỗi điểm được gắn `sourceSubmissionId` trong `Grade.scores`. Đồng bộ lại cùng bài nộp và học kỳ cập nhật điểm đã liên kết, giữ nguyên ID và các điểm khác; hai request đồng thời dùng transaction/khóa học sinh nên không tạo cột trùng. Bài nộp đã được đồng bộ vào học kỳ khác bị từ chối để tránh ghi nhầm hai học kỳ. Nếu bảng điểm đã bàn giao sang lớp khác, không tự đưa điểm từ lớp cũ vào bảng điểm mới. Không thay thế quy trình chuyển lớp.

Nhập điểm thủ công qua `POST /grades` chỉ thay các cột nhập tay và giữ các cột bài tập đã liên kết. Cột bài tập lấy điểm từ bài nộp đã chấm; client nhập tay không được tự gán nguồn bài nộp. Sau khi nhập tay, đồng bộ lại vẫn nhận ra cột cũ và không tạo bản sao.

Đồng bộ hàng loạt xử lý từng bài nộp độc lập và báo số thành công cùng lỗi đầu tiên nếu có bài thất bại; có thể chạy lại an toàn cho những bài đã thành công. Cần MongoDB replica set.

Các điểm nhập bằng luồng cũ không có `sourceSubmissionId`; hệ thống không tự suy đoán liên kết từ ghi chú/tên bài. Nhà trường cần đối chiếu các điểm đó trước khi đồng bộ lại để tránh giữ đồng thời điểm cũ chưa liên kết và điểm mới.

Minh chứng kiểm thử: `ExpressJS/src/tests/common/academics/homework.integration.test.js` bao phủ bảo toàn điểm, quy đổi thang điểm, học kỳ, idempotency/concurrency, phân quyền và bảng điểm chuyển lớp; `ReactJS/e2e/online-assignments.spec.js` kiểm tra chọn học kỳ và đồng bộ lại sau reload.
