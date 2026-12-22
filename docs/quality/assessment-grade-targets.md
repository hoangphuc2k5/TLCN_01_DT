# Gán kết quả bài tập và bài kiểm tra vào sổ điểm

Khi giao bài tập, tạo đề hoặc import đề Excel, chọn **Ghi kết quả vào sổ điểm** và **Học kỳ nhận kết quả**. Có các lựa chọn Miệng 1–3 (hệ số 1), 15 phút (1), Giữa kỳ (2), Cuối kỳ (3). Mặc định **Không ghi vào sổ điểm** để bài luyện tập không làm thay đổi điểm môn học.

- Bài tập: sau khi giáo viên chấm xong, kết quả tự được quy về thang 10 và ghi vào cột đã chọn.
- Bài kiểm tra: chỉ tự ghi sau khi hoàn tất chấm tự luận và kết quả được công bố. Nếu công bố sau lúc nộp bài, thao tác công bố sẽ đồng bộ các kết quả đã hoàn tất. Với nhiều lượt làm, dùng lượt cuối đã hoàn tất; một đề chỉ tạo một điểm cho mỗi học sinh.
- Cột đã có điểm nhập tay hoặc kết quả từ bài khác: giữ nguyên điểm cũ và báo lỗi. Kết quả chấm bài vẫn được lưu, có trạng thái và nút thử ghi lại sau khi giáo viên kiểm tra xung đột.
- Đồng bộ lại cùng bài làm cập nhật liên kết hiện có, không cộng thêm điểm hoặc ghi lặp. Điểm và học sinh được xác định từ dữ liệu bài làm đã lưu, không nhận số điểm do trình duyệt tự gửi vào API đồng bộ.
- Các điểm này xuất hiện ngay tại cột đã chọn trên bảng nhập trực tiếp. Ô được đánh dấu chỉ xem và không nhận dán đè từ Excel; nhập tay các ô khác vẫn giữ nguyên điểm liên kết. Điểm đồng bộ cũ và các điểm bổ sung nằm trong phần **Xem thêm … điểm** dưới tên học sinh, không còn cột **Điểm khác**. Những điểm này vẫn tính vào ĐTB và được giữ nguyên khi lưu.
- Quyền ghi sổ điểm, phân công môn/lớp/năm học, trường và trạng thái giáo viên được kiểm tra lại khi đồng bộ. Bảng điểm đã chuyển lớp không bị ghi đè từ bài làm của lớp cũ.

## Thay đổi cấu hình

Bài tập chỉ sửa được khi còn nháp. Đề không được đổi cột điểm, lớp hoặc môn sau khi đã có bài làm. Việc này tránh chuyển ngầm điểm đã ghi sang cột khác. Chọn loại điểm trước khi giao/mở bài. Khi cột đích đã có dữ liệu, giáo viên cần rà soát điểm cũ trước khi thử ghi lại; hệ thống không tự xóa hoặc thay thế điểm của bài khác.

## API và dữ liệu

`gradeTarget` tùy chọn: `{semester: 1|2, type: 'ORAL'|'QUIZ_15'|'MIDTERM'|'FINAL', oralSlot?: 1|2|3}`. `oralSlot` bắt buộc với ORAL. Metadata import Excel mã hóa trường này bằng JSON.

Bài nộp và lượt kiểm tra lưu `gradeSyncStatus` (`NOT_REQUESTED`, `SYNCED`, `FAILED`) và thông báo lỗi. Điểm giữ `sourceSubmissionId` hoặc `sourceExamId` + `sourceAttemptId` cùng dấu `targeted` để hiển thị đúng cột và bảo vệ nguồn dữ liệu. Phần ghi sổ điểm và cập nhật trạng thái thành công cùng nằm trong giao dịch khóa theo học sinh; chấm bài và ghi sổ điểm là hai giai đoạn, nên lỗi ghi sổ không làm mất bài đã chấm.

API thử lại: `POST /assignment-submissions/:submissionId/sync-grade` (cấu hình có sẵn lấy từ bài tập; bài cũ vẫn hỗ trợ học kỳ và cột 15 phút), `POST /exam-attempts/:attemptId/sync-grade` (lấy cấu hình từ đề). Cả hai yêu cầu quyền ghi điểm và phạm vi nguồn tương ứng. Không cần reset hoặc seed lại dữ liệu.

Kiểm tra: sáu loại cột, quy đổi thang 10, điểm 0, cột đã có điểm, thử lại, chống trùng, nhiều lượt thi, chưa công bố, chờ tự luận, quyền bị thu hồi, nhập tay giữ nguồn, import Excel, thao tác giao/chấm bài và ba kích thước 360/768/1280px.
