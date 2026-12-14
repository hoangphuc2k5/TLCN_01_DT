# Sơ đồ EduMoet

## Ngữ cảnh hệ thống EduMoet

Mục báo cáo: 4.1.

![Ngữ cảnh hệ thống EduMoet](export/01-context.png)

Nhóm chức năng theo vai trò; dịch vụ ngoài chỉ thể hiện khả năng tích hợp theo cấu hình.

## Kiến trúc và các thành phần ứng dụng

Mục báo cáo: 4.2.

![Kiến trúc và các thành phần ứng dụng](export/02-components.png)

Các module cùng chạy trong backend Express; không phải các microservice độc lập. Luồng middleware minh họa API cần xác thực; endpoint công khai có ngoại lệ trong auth middleware.

## ERD cụm trường, trường, người dùng và lớp

Mục báo cáo: 4.3.

![ERD cụm trường, trường, người dùng và lớp](export/03-erd-tenant.png)

User.role liên kết logic với Role.code bằng chuỗi; không có user_role hay permission collection riêng. parentOf và classHistory là mảng trong User.

## ERD phân công, thời khóa biểu, điểm và chuyên cần

Mục báo cáo: 4.3.

![ERD phân công, thời khóa biểu, điểm và chuyên cần](export/04-erd-academics.png)

Mỗi Class thuộc một AcademicYear. Timetable duy nhất theo schoolId, classId, academicYearId; service kiểm tra năm học khớp lớp. records, scores và slots là dữ liệu nhúng, không phải collection riêng.

## ERD bài tập, bài nộp, tệp và thi online

Mục báo cáo: 4.3.

![ERD bài tập, bài nộp, tệp và thi online](export/05-erd-learning.png)

Câu hỏi, section và câu trả lời nằm nhúng trong Exam / ExamAttempt. Không có Question collection riêng. FileAsset chỉ lưu metadata và khóa storage.

## Sơ đồ lớp Strategy tính điểm

Mục báo cáo: 4.3 hoặc phụ lục thiết kế.

![Sơ đồ lớp Strategy tính điểm](export/06-class-grade-strategy.png)

Các lớp JavaScript, kế thừa và phương thức có thật trong code. Đây là phần bổ sung minh họa thiết kế hướng đối tượng; ERD vẫn là mô hình dữ liệu chính.

## Tuần tự bắt đầu, lưu nháp và nộp bài thi

Mục báo cáo: 4.4.

![Tuần tự bắt đầu, lưu nháp và nộp bài thi](export/07-sequence-exam.png)

Hạn nộp cố định lúc tạo lượt. Request muộn chỉ dùng answers đã lưu. Chấm tự động khi nộp giữ trạng thái SUBMITTED; showResults kiểm soát dữ liệu trả về.

## Quy trình thi online đề xuất đã triển khai

Mục báo cáo: 3.1 to-be.

![Quy trình thi online đề xuất đã triển khai](export/08-activity-exam.png)

Các bước tự động có tiền tố [Hệ thống]. Lượt đang làm được tiếp tục trước khi kiểm tra giới hạn lượt mới. Không thể hiện bộ lập lịch server chốt bài liên tục vì code chốt quá hạn khi có request liên quan.

## Máy trạng thái lượt làm bài thi

Mục báo cáo: 4.4 hoặc phụ lục thiết kế.

![Máy trạng thái lượt làm bài thi](export/09-state-exam-attempt.png)

Không vẽ bước SUBMITTED tự động sang GRADED khi không có tự luận: code hiện chỉ cập nhật GRADED trong gradeEssay.

## Quy trình chuyển lớp trong cùng trường

Mục báo cáo: 3.1 to-be.

![Quy trình chuyển lớp trong cùng trường](export/10-activity-class-transfer.png)

Chỉ mang điểm năm học và học kỳ đã chọn sang lớp đích, có snapshot và transaction. Không suy diễn thành xét lên lớp, lưu ban hay tốt nghiệp hàng loạt.

## Tuần tự chuyển trường và tiếp nhận học sinh

Mục báo cáo: 4.4.

![Tuần tự chuyển trường và tiếp nhận học sinh](export/11-sequence-school-transfer.png)

Hai phía quản trị xử lý; trường đến phải chọn lớp cùng khối và năm học giao nhau. Thông báo lưu trong transaction, sự kiện chỉ phát sau commit. Không chuyển quyền sở hữu dữ liệu học phí, điểm gốc hay tệp cũ.

## Triển khai Docker local đã kiểm tra

Mục báo cáo: 4.5.

![Triển khai Docker local đã kiểm tra](export/12-deployment-local.png)

RIÊNG hình này dựa trên Compose tại commit 33665e7, nhánh local fix/homework-grade-sync-and-compose, chưa merge Develop: thêm worker, volume private_files và alias api. Override local không công khai cổng Mongo ra host. Không ghi staging công khai hoặc volume backup vì chưa có minh chứng tương ứng.

## Use case tổng quan theo nhóm người dùng

Mục báo cáo: 3.2 hoặc phụ lục SRS.

![Use case tổng quan theo nhóm người dùng](export/13-use-case-overview.png)

Các ellipse là nhóm use case để tránh sơ đồ quá dày. Quan hệ actor minh họa trách nhiệm chính của vai trò mặc định, không thay thế bảng phân quyền động theo resource/action và data scope.

## Quy trình tuyển sinh và tạo học sinh từ hồ sơ

Mục báo cáo: 3.1 to-be.

![Quy trình tuyển sinh và tạo học sinh từ hồ sơ](export/14-activity-admission.png)

Phân biệt kết quả ACCEPTED với thao tác enroll tạo tài khoản. enrolledStudentId / admissionApplicationId chống tạo tài khoản trùng. Không coi tuyển sinh là chuyển cấp tự động cho học sinh hiện hữu.

## ERD học phí, thanh toán và thư viện

Mục báo cáo: 4.3 hoặc phụ lục dữ liệu.

![ERD học phí, thanh toán và thư viện](export/15-erd-finance-library.png)

Hình bổ sung cho chức năng hỗ trợ. School và AcademicYear được thể hiện bằng thuộc tính tham chiếu để giữ hình gọn. Thanh toán thực tế có thể có nhiều lần thu / nhiều yêu cầu online cho một hóa đơn.

## ERD tổng thể đầy đủ toàn bộ collection

Mục báo cáo: 4.3 / phụ lục dữ liệu tổng thể.

![ERD tổng thể đầy đủ toàn bộ collection](export/16-erd-overview.png)

Một ERD đủ 58 collection, 933 trường, 206 ref và 10 quan hệ logic. Bố cục ba cột theo cụm, bảng trung tâm ở giữa, đường nối tránh bảng. Bản tổng quan gọn mở trước; chế độ đầy đủ giữ mọi trường và 216 quan hệ. Mở full-erd.html để tìm kiếm, chọn nhóm và xem chi tiết.
