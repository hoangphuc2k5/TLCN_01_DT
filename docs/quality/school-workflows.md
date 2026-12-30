# Các luồng nghiệp vụ chính EduMoet

Phiên bản tài liệu 30/12/2026, đối chiếu baseline `3679163`. Dùng cùng [khảo sát 18 người](school-context-survey.md) và [Test Plan](test-plan.md). Đây là đặc tả luồng của sản phẩm và mô hình tham chiếu cho báo cáo. Khảo sát chỉ xác nhận cách làm/công cụ, chưa xác nhận thứ tự các bước nội bộ của từng trường.

## Căn cứ và cách sử dụng

Khối 3 khảo sát cho biết 11 người chỉ tự theo dõi điểm danh, 6 dùng Excel/ứng dụng nội bộ. Khối 4 có 17 người dùng phần mềm điểm/học bạ. Khối 5 đề cập nhóm chat/email và học liệu trực tuyến. Khối 7 chia giữa kênh thanh toán tích hợp và đối soát Excel. Không coi mọi trường đều đang xử lý bằng giấy.

Nguồn quy định công khai và ngày hiệu lực được ghi ở [bảng đối chiếu](school-context-survey.md#đối-chiếu-quy-định-công-khai). Từng bước dưới đây được mô tả từ implementation/test của EduMoet; không gọi là quy trình nhà trường đã nghiệm thu. Luồng tuyển sinh không có khối khảo sát riêng.

## WF-01 Tiếp nhận hồ sơ và ghi danh

**Tác nhân:** người nộp hồ sơ, nhân viên có quyền tuyển sinh của trường. **Đầu vào:** trường tiếp nhận, hồ sơ, nguyện vọng khối/lớp. **Đầu ra:** mã tra cứu, quyết định xử lý và học sinh được liên kết khi ghi danh.

1. Người nộp gửi hồ sơ tại trang tuyển sinh của trường; hệ thống cấp mã tra cứu.
2. Nhân viên mở hồ sơ đúng trường, rà thông tin và cập nhật trạng thái xử lý.
3. Khi hồ sơ được chấp nhận, nhân viên chọn lớp và thực hiện thao tác ghi danh riêng.
4. Server kiểm tra trường, khối, năm học, trạng thái lớp và sĩ số; tạo học sinh và liên kết hồ sơ trong transaction.
5. Người nộp tra cứu trạng thái qua mã; dữ liệu nội bộ của người duyệt không xuất hiện trong phản hồi công khai.

**Ngoại lệ/AC:** gửi lại ghi danh trả học sinh đã liên kết; lớp đầy/sai trường/sai khối không tạo tài khoản dở dang. Việc chấp nhận không tự động tạo học sinh. **Truy vết:** [tài liệu tuyển sinh](../features/phase2-online-admissions.md), [API regression](../../ExpressJS/src/tests/admin/online-admission.integration.test.js), KT-TS-01/02.

## WF-02 Điểm danh và tra cứu của phụ huynh

**Tác nhân:** giáo viên được phân công, phụ huynh có liên kết với học sinh. **Đầu vào:** lịch/tiết được phép điểm danh, lớp/môn/ngày và danh sách học sinh. **Đầu ra:** bản ghi chuyên cần đúng phạm vi.

1. Giáo viên chọn lớp, môn, ngày và tiết trong phạm vi được phân công.
2. Hệ thống tải danh sách và bản ghi đã có; giáo viên chọn trạng thái từng học sinh.
3. Giáo viên kiểm tra rồi lưu; hệ thống kiểm tra quyền và lịch hợp lệ.
4. Phụ huynh mở lịch sử điểm danh của con đã liên kết.

**Ngoại lệ/AC:** học sinh chưa được chọn trạng thái phải được xử lý trước khi lưu; ngoài lịch/phân công bị từ chối; phụ huynh không xem dữ liệu học sinh ngoài liên kết. **Truy vết:** [service](../../ExpressJS/src/services/teacher/attendance.service.js), [E2E](../../ReactJS/e2e/attendance-parent-flow.spec.js), KT-DD-01/02/03.

## WF-03 Nhập điểm và tra cứu kết quả

**Tác nhân:** giáo viên có quyền trên lớp/môn, học sinh/phụ huynh có quyền tra cứu. **Đầu vào:** học kỳ, năm học, danh sách và các cột điểm hợp lệ. **Đầu ra:** dữ liệu điểm được lưu và kết quả tra cứu đúng phạm vi.

1. Giáo viên chọn lớp, môn và học kỳ; mở bảng điểm.
2. Nhập từng ô hoặc dán vùng dữ liệu, kiểm tra giá trị và giới hạn cột.
3. Server xác thực quyền và dữ liệu, lưu điểm.
4. Học sinh hoặc phụ huynh tra cứu phần dữ liệu được phép xem.

**Ngoại lệ/AC:** điểm 0 khác ô trống; giá trị ngoài khoảng bị chặn; đồng bộ từ bài tập đã chấm phải dùng nguồn bài nộp và tránh nhân đôi. Không suy ra rằng đã có bước phê duyệt/công bố điểm bắt buộc cho mọi trường. **Truy vết:** [service](../../ExpressJS/src/services/teacher/grade.service.js), [đồng bộ điểm](../features/homework-grade-sync.md), KT-DIEM-01/02.

## WF-04 Giao, nộp và chấm bài tập

**Tác nhân:** giáo viên được phân công, học sinh của lớp. **Đầu vào:** nội dung, lịch phát hành/hạn nộp, tệp/câu trả lời. **Đầu ra:** bài nộp, điểm và nhận xét.

1. Giáo viên tạo bài trong đúng lớp/môn, kiểm tra thời gian và phát hành.
2. Học sinh mở bài trong môn học; nộp nội dung/tệp theo chế độ đã cấu hình.
3. Server kiểm tra thời gian, phạm vi và trạng thái trước khi nhận bài.
4. Giáo viên xem bài nộp, chấm và nhận xét; đồng bộ vào sổ điểm bằng thao tác riêng khi phù hợp.

**Ngoại lệ/AC:** chưa phát hành hoặc đóng/hết hạn không cho nộp nếu cấu hình không cho muộn; đồng bộ bài chưa chấm bị từ chối; gửi lặp đồng bộ không tạo cột trùng. **Truy vết:** [service](../../ExpressJS/src/services/common/academics/homework.service.js), [E2E](../../ReactJS/e2e/online-assignments.spec.js), KT-BT-01/02.

## WF-05 Khoản thu, thanh toán và công nợ

**Tác nhân:** kế toán có quyền; học sinh/phụ huynh trong phạm vi. **Đầu vào:** khoản thu hợp lệ, học sinh, kỳ thu, hạn và khoản đã thanh toán. **Đầu ra:** hóa đơn, trạng thái thanh toán và công nợ.

1. Nhân viên lập khoản thu/hóa đơn trong trường được cấp quyền.
2. Người có quyền tra cứu danh sách, bộ lọc và phân trang; phụ huynh tra cứu khoản của con.
3. Hệ thống xử lý giao dịch hoặc ghi nhận thanh toán theo phương thức cấu hình.
4. Đối chiếu số phải thu/đã thu/còn nợ; xử lý quá hạn và nhắc nợ.

**Ngoại lệ/AC:** trả một phần đã quá hạn phải khớp danh sách/dashboard; phân trang giữ bộ lọc; giao dịch gửi lặp cần xử lý theo cơ chế thanh toán. Không khẳng định có thanh toán thật/đối soát ngân hàng chỉ từ test sandbox. **Truy vết:** [service](../../ExpressJS/src/services/finance/fee.service.js), [tài liệu khoản thu](../features/phase3-fee-line-items.md), KT-HP-01/02.

## Sơ đồ tham chiếu tổng quát

```mermaid
flowchart LR
 A[Người có quyền chọn nghiệp vụ] --> B[Nhập hoặc chọn dữ liệu]
 B --> C{Kiểm tra quyền, phạm vi và điều kiện}
 C -->|Không hợp lệ| D[Thông báo lý do để sửa hoặc dừng]
 D --> B
 C -->|Hợp lệ| E[Lưu hoặc chuyển trạng thái]
 E --> F[Tra cứu kết quả trong phạm vi quyền]
```

Sơ đồ mô tả mẫu kiểm tra của sản phẩm; không đại diện cho quy trình phê duyệt thực tế của một trường. Các sơ đồ to-be chuyên biệt đã có trong [bộ thiết kế](../diagrams/README.md). Để chuyển thành as-is của đơn vị, cần chốt người thực hiện/duyệt, tài liệu bàn giao và ngoại lệ mà bảng khảo sát không hỏi chi tiết.
