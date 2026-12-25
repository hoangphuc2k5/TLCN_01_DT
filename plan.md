# Kế hoạch xây dựng phân hệ Môn học (LMS) cho EduMoet

- **Dự án** EduMoet — Hệ thống quản lý trường học
- **Mốc khảo sát** `origin/Develop` tại commit `daa99c4` (23/12/2026)
- **Công nghệ** ReactJS, ExpressJS, MongoDB
- **Trạng thái** Đề xuất thiết kế và triển khai

## Cập nhật triển khai trên nhánh `feat/course-learning-hub`

- Đã có `Course`, `CourseSection`, `CourseItem` và API theo phân công. Hoạt động khớp lớp/môn/năm học hiện tự xuất hiện trong Nội dung chung. `CourseItem` lưu vị trí khi giáo viên đưa hoạt động vào chương.
- Bài tập có câu hỏi dùng chung model `Exam`/`ExamAttempt`, với `activityType = HOMEWORK` để sử dụng một trình biên soạn, làm bài, lưu nháp, chấm tự động và chấm tự luận. Bài tập nộp văn bản/tệp dùng `Homework`/`HomeworkSubmission`. Đây là phương án triển khai thay cho việc bổ sung một bộ câu hỏi thứ hai vào `Homework` ở mục 6.3.
- Mỗi loại đều có lịch, lưu/sửa nháp, xem trước, công bố, danh sách học sinh và thao tác chấm. Trang Môn học tổ chức mọi hoạt động trong từng chương. Nhấn vào bài tập hoặc bài kiểm tra mở trực tiếp danh sách học sinh cho giáo viên, thông tin làm bài và kết quả cá nhân cho học sinh. Tiến độ tính trên bài tập/kiểm tra đã nộp. Các tài nguyên chưa đủ thông tin lớp/môn vẫn sử dụng đường dẫn nghiệp vụ cũ.
- Phần mở rộng tiếp theo gồm đánh dấu đọc học liệu, ảnh bìa tùy chỉnh, ngân hàng đề, thao tác quản lý chương/nội dung nâng cao và phân loại các tài nguyên cũ thiếu tham chiếu. Các mục dưới đây tiếp tục là đặc tả kế hoạch.

## 1. Mục tiêu

Xây dựng không gian học tập tập trung theo từng môn của lớp. Giáo viên tổ chức học liệu, bài tập và bài kiểm tra theo chương, chủ đề hoặc tuần học. Học sinh vào môn để đọc tài liệu, nộp bài, thi trực tuyến và xem kết quả.

Trang **Môn học** trở thành điểm truy cập chính cho ba chức năng hiện tại là Học liệu, Bài tập và Thi online. Danh sách sử dụng giao diện thẻ môn học có ảnh bìa, tên môn, lớp, năm học và tiến độ khi phù hợp.

```mermaid
flowchart TD
    A[Môn học của tôi] --> B[Toán - 10A1]
    A --> C[Ngữ văn - 10A1]
    A --> D[Tiếng Anh - 10A1]
    B --> E[Chương 1: Mệnh đề và tập hợp]
    B --> F[Chương 2: Bất phương trình]
    E --> G[Tài liệu học tập]
    E --> H[Bài tập]
    E --> I[Bài kiểm tra trực tuyến]
    H --> J[Chấm và phản hồi]
    I --> J
    J --> K[Sổ điểm nếu được cấu hình]
```

## 2. Phân tích hiện trạng và giải pháp

| Thành phần đã có | Vai trò trong phân hệ Môn học |
| --- | --- |
| `Subject` | Danh mục môn của trường, ví dụ Toán hoặc Tiếng Anh |
| `Class`, `AcademicYear` | Xác định lớp và năm học |
| `TeacherAssignment` | Nguồn xác định giáo viên dạy lớp/môn/năm học |
| `LearningMaterial`, `FileAsset`, `MaterialDownload` | Lưu tài liệu, tệp, quyền chia sẻ và thống kê tải |
| `Homework`, `HomeworkSubmission` | Hiện lưu bài tập dạng văn bản/tệp, thời hạn, bài nộp, điểm và phản hồi. Cần mở rộng thành bộ câu hỏi có nhiều dạng và chấm tự động |
| `Exam`, `ExamAttempt` | Lưu đề, cấu hình kiểm tra, lượt làm, câu trả lời, thời gian và kết quả. Là nguồn tái sử dụng bộ soạn câu hỏi, trình làm bài và logic chấm cho cả hai loại hoạt động |
| `Grade`, `gradeTarget` | Ghi kết quả theo học kỳ và cột điểm |

Đề xuất thêm thực thể `Course` để biểu diễn không gian học tập của một môn tại một lớp trong một năm học. `CourseSection` và `CourseItem` tổ chức vị trí nội dung theo chương bằng tham chiếu tới tài liệu, bài tập và đề thi gốc. Các nghiệp vụ tạo nội dung, tải tệp, nộp bài, chấm điểm và ghi sổ tiếp tục sử dụng service hiện có.

| Môn học | Lớp | Năm học | Giáo viên |
| --- | --- | --- | --- |
| Toán | 10A1 | 2026–2027 | Giáo viên A |
| Toán | 10A2 | 2026–2027 | Giáo viên A |
| Ngữ văn | 10A1 | 2026–2027 | Giáo viên B |

Lớp 10A1 và 10A2 có không gian Toán riêng dù cùng giáo viên. Mỗi lớp có nội dung, thời hạn và kết quả riêng. Một môn gồm các chương/tuần của học kỳ 1 và học kỳ 2 để phù hợp với phân công giảng dạy đang quản lý theo năm học.

## 3. Giao diện

### 3.1 Trang Môn học của tôi (`/courses`)

```text
Môn học của tôi
┌──────────────────────────────────────────────────────────┐
│ Năm học 2026–2027 ▾   Tìm môn học...   Lớp ▾  Sắp xếp ▾  │
└──────────────────────────────────────────────────────────┘
┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐
│     Ảnh bìa     │ │     Ảnh bìa     │ │     Ảnh bìa     │
│ Toán - 10A1     │ │ Ngữ văn - 10A1  │ │ Tiếng Anh - 10A1│
│ GV: Nguyễn A    │ │ GV: Trần B      │ │ GV: Phạm C      │
│ ▰▰▰▱▱ 60%       │ │ ▰▰▱▱▱ 40%       │ │ ▰▱▱▱▱ 20%       │
│ 2 bài sắp đến hạn│ │ 1 bài chưa nộp  │ │ Xem môn học     │
└─────────────────┘ └─────────────────┘ └─────────────────┘
```

- Thẻ có ảnh bìa, tên môn, lớp, năm học và giáo viên phụ trách.
- Tìm theo tên môn/lớp, lọc năm học, sắp xếp theo tên hoặc hoạt động cần làm. Giáo viên có thêm lọc lớp được phân công.
- Khi có dữ liệu tiến độ, thẻ học sinh hiển thị phần trăm hoàn thành và bài sắp đến hạn. Thẻ giáo viên có thể hiển thị số bài cần chấm.
- Toàn bộ thẻ mở được bằng chuột, cảm ứng và bàn phím. Giao diện tự điều chỉnh số cột theo kích thước màn hình.
- Dùng ảnh bìa mặc định theo môn, cho phép tùy chỉnh ảnh ở giai đoạn P1 nếu cần.

### 3.2 Trang chi tiết môn học (`/courses/:courseId`)

```text
‹ Môn học của tôi
Toán - 10A1                         Năm học 2026–2027
Giáo viên: Nguyễn A

 [+ Thêm chương]
─────────────────────────────────────────────────────
 HỌC KỲ 1
 ▾ Chương 1: Mệnh đề và tập hợp    [+ Thêm hoạt động]
     Học liệu        Bài giảng chương 1.pdf
     Học liệu        Video hướng dẫn
     Bài tập         Bài tập về tập hợp     Hạn 15/09
     Bài kiểm tra    Kiểm tra 15 phút       20/09

 ▾ Chương 2: Bất phương trình     [+ Thêm hoạt động]
     Học liệu        Giáo trình chương 2.pdf
     Bài tập         Luyện tập chương 2
     Bài kiểm tra    Kiểm tra cuối chương

 HỌC KỲ 2
 ▸ Ôn tập và kiểm tra học kỳ
```

Trang chi tiết hiển thị các chương/tuần và hoạt động được sắp xếp trong từng chương. Giáo viên thêm hoạt động ngay tại chương và mở trực tiếp bài tập hoặc bài kiểm tra để xem danh sách học sinh, số đã nộp/chưa nộp, lọc trạng thái, chỉnh sửa đề nháp, công bố và chấm bài. Học sinh nhấn vào hoạt động để mở thông tin và làm bài, trạng thái nộp và điểm đã công bố hiển thị ngay tại hoạt động trong chương.

### 3.3 Luồng sử dụng

**Giáo viên**

1. Mở môn đang được phân công, cập nhật mô tả nếu có quyền.
2. Tạo chương hoặc tuần học và sắp xếp nội dung.
3. Chọn **Thêm hoạt động** trong chương, với ba lựa chọn là tài liệu, bài tập hoặc bài kiểm tra.
4. Tạo nội dung từ form hiện có hoặc chọn nội dung đã có phù hợp phạm vi. Lớp/môn/năm học được lấy từ môn đang mở.
5. Giao bài, mở kiểm tra, theo dõi bài nộp và kết quả cần chấm.

**Học sinh**

1. Mở Môn học của tôi và chọn môn theo lớp đang học.
2. Theo dõi chương, đọc tài liệu, mở liên kết hoặc tải file.
3. Mở bài tập, nộp văn bản/tệp và xem phản hồi.
4. Mở bài kiểm tra, bắt đầu hoặc tiếp tục lượt đang làm, nộp và xem kết quả đã công bố.
5. Theo dõi hoạt động đã hoàn thành và điểm của môn.

### 3.4 Trải nghiệm riêng của học sinh

**Danh sách môn học**

Ví dụ học sinh thuộc lớp 10A1 năm học 2026–2027 được hệ thống cấp quyền vào các môn của lớp từ phân công giảng dạy. Trang mặc định hiển thị năm học hiện tại và có thể tìm kiếm theo tên môn. Thông tin trên mỗi thẻ gồm tên môn, giáo viên, ảnh bìa và trạng thái bài cần làm khi có dữ liệu. Khi giáo viên bổ sung hoạt động mới, nội dung xuất hiện trong môn của học sinh sau khi được chia sẻ hoặc giao bài.

```text
Môn học của em                    Lớp 10A1 · 2026–2027
┌───────────────────┐ ┌───────────────────┐ ┌───────────────────┐
│ Toán              │ │ Ngữ văn           │ │ Tiếng Anh         │
│ GV Nguyễn A       │ │ GV Trần B         │ │ GV Phạm C         │
│ 2 bài cần làm     │ │ 1 bài cần làm     │ │ Đã hoàn thành     │
│     Vào môn       │ │     Vào môn       │ │     Vào môn       │
└───────────────────┘ └───────────────────┘ └───────────────────┘

Toán — 10A1
Danh sách chương và hoạt động

▾ Chương 1: Mệnh đề và tập hợp
  Bài giảng.pdf          Đã đọc               [Xem tài liệu]
  Bài tập số 1           Chưa nộp · Hạn 15/09  [Làm bài]
  Kiểm tra 15 phút       Mở lúc 08:00 20/09   [Xem lịch]
  Bài tập ôn tập         Đã chấm · 8/10       [Xem kết quả]
```

Các trạng thái và hành động được xác định từ dữ liệu của chính học sinh. Danh sách và chi tiết môn sử dụng phiên bản giao diện dành cho người học, chỉ cung cấp các thao tác đọc, tải, nộp bài, làm kiểm tra và xem kết quả đã công bố theo quyền.

| Loại nội dung | Học sinh nhìn thấy | Hành động |
| --- | --- | --- |
| Học liệu | Tiêu đề, mô tả, loại tệp, thời điểm đăng | Xem trước, mở link, tải xuống, đánh dấu đã đọc (P1) |
| Bài tập chưa tới giờ | Hướng dẫn chung và thời gian bắt đầu/kết thúc | Xem lịch và thông tin bài tập |
| Bài tập đang mở | Bộ câu hỏi hoặc yêu cầu nộp văn bản/tệp, hạn nộp, điểm tối đa và trạng thái bài của mình | Bắt đầu/tiếp tục, trả lời từng câu, nộp bài hoặc nộp lại theo chính sách, xem phản hồi |
| Kiểm tra chưa tới giờ | Thời gian mở/đóng, thời lượng, số lượt được phép | Xem lịch và hướng dẫn |
| Kiểm tra đang mở | Số lượt còn lại và trạng thái lượt hiện tại | Bắt đầu hoặc tiếp tục làm bài |
| Kiểm tra đã hết giờ/hết lượt | Trạng thái đã đóng, đã nộp hoặc quá hạn | Xem trạng thái và kết quả khi được công bố |
| Kết quả | Điểm, phản hồi, trạng thái chờ chấm hoặc công bố | Xem kết quả cá nhân và đối chiếu điểm đã ghi vào sổ |

**Luồng làm bài tập và bài kiểm tra có bộ câu hỏi**

1. Học sinh chọn hoạt động trong chương, xem cấu hình và xác nhận bắt đầu. Backend kiểm tra quyền, giờ mở/đóng và số lượt còn lại đối với hoạt động có giới hạn lượt.
2. Màn hình làm bài sử dụng trình làm bài hiện có với câu hỏi, điều hướng, đồng hồ đếm ngược và trạng thái lưu nháp.
3. Nếu tải lại hoặc mất kết nối, hệ thống phục hồi lượt và câu trả lời đã lưu, tiếp tục theo hạn nộp từ backend.
4. Nộp thủ công hoặc tự chốt theo hạn nộp. Hiển thị xác nhận đã nộp và trạng thái chờ chấm/công bố.
5. Sau khi có quyền xem kết quả, học sinh xem trạng thái và điểm đã công bố ngay tại hoạt động trong chương hoặc mở chi tiết bài làm.

**Trạng thái bài tập và bài kiểm tra trong chương**

Hoạt động trong mỗi chương hiển thị hạn nộp, trạng thái cá nhân và kết quả được công bố. Trạng thái quá hạn được xác định từ lịch và chính sách hiện hành. Các thao tác nộp/thi được quyết định lại bởi backend khi học sinh thực hiện.

**Tiến độ (P1)**

Mỗi học sinh có tiến độ riêng tính từ tài liệu đã đánh dấu đọc, bài đã nộp và kiểm tra đã hoàn tất theo mục 5.2. Hai học sinh cùng một lớp có thể nhìn thấy cùng nội dung được giao và các trạng thái thực hiện khác nhau. Tiến độ cập nhật sau khi hoạt động hoàn thành và khi giáo viên thay đổi nội dung được giao.

## 4. Nghiệp vụ và phân quyền

### 4.1 Hình thành môn học

- Khi có `TeacherAssignment` hợp lệ, hệ thống tự tạo hoặc tìm lại `Course` theo bộ `schoolId`, `academicYearId`, `classId`, `subjectId`.
- Nhiều giáo viên được phân công cho cùng một lớp/môn/năm học truy cập cùng `Course`. Thay giáo viên hoặc tạo lại phân công phải tái sử dụng ID môn đã có.
- Quyền quản lý lấy từ phân công hiện tại và RBAC. Gỡ phân công thì thu hồi quyền thao tác, đồng thời bảo toàn nội dung và kết quả học sinh.
- Học sinh thấy môn của lớp mình. Phụ huynh xem theo lớp và kết quả của con em đã liên kết. Quản trị quản lý trong phạm vi được cấp.
- Môn của năm học cũ được lưu trữ. Chốt chính sách xem lịch sử cho học sinh chuyển lớp/năm học trước khi mở tính năng lịch sử. Thi và nộp bài tiếp tục theo phạm vi và thời hạn backend.

### 4.2 Ma trận quyền đề xuất

| Tác nhân | Xem môn/nội dung | Quản lý nội dung | Làm bài | Chấm và công bố |
| --- | --- | --- | --- | --- |
| Giáo viên bộ môn | Theo phân công và quyền đọc | Theo phân công, quyền và chủ sở hữu | — | Theo phân công và quyền hiện có |
| Giáo viên chủ nhiệm | Theo phân công và quyền theo dõi lớp | Theo phân công giảng dạy | — | Theo phân công và quyền hiện có |
| Học sinh | Môn của lớp và nội dung được chia sẻ/mở | — | Bài của bản thân | Xem kết quả được công bố |
| Phụ huynh | Môn của con em theo quyền | — | — | Xem kết quả con em |
| Giáo vụ/quản trị | Theo phạm vi trường/cụm | Theo RBAC | — | Theo RBAC |

Backend phải kiểm tra quyền ở cả cấp môn và cấp từng tài nguyên, bao gồm sử dụng ID trực tiếp, tải file, sắp xếp, nộp bài, chấm và ghi điểm. Tài liệu riêng tư, đề nháp và bài tập chưa giao chỉ xuất hiện với người có quyền. Việc có quyền mở một môn không tự cấp quyền sửa/chấm nội dung của giáo viên khác.

## 5. Mô hình dữ liệu

```mermaid
erDiagram
    SUBJECT ||--o{ COURSE : mon
    CLASS ||--o{ COURSE : lop
    ACADEMIC_YEAR ||--o{ COURSE : nam_hoc
    COURSE ||--o{ COURSE_SECTION : chuong
    COURSE_SECTION ||--o{ COURSE_ITEM : hoat_dong
    COURSE_ITEM }o--o| LEARNING_MATERIAL : MATERIAL
    COURSE_ITEM }o--o| HOMEWORK : ASSIGNMENT
    COURSE_ITEM }o--o| EXAM : EXAM
    HOMEWORK ||--o{ HOMEWORK_SUBMISSION : bai_nop
    EXAM ||--o{ EXAM_ATTEMPT : luot_lam
```

| Model đề xuất | Trường chính | Quy tắc |
| --- | --- | --- |
| `Course` | `schoolId`, `classId`, `subjectId`, `academicYearId`, `description`, `coverFileAssetId` tùy chọn | Unique index theo trường/lớp/môn/năm học. Giáo viên và học sinh lấy từ phân công và dữ liệu lớp |
| `CourseSection` | `schoolId`, `courseId`, `title`, `description`, `semester` tùy chọn, `order` | Chương/tuần thuộc một môn. Có chương mặc định Nội dung chung |
| `CourseItem` | `schoolId`, `courseId`, `sectionId`, `type`, `resourceId`, `order` | `type` là `MATERIAL`, `ASSIGNMENT` hoặc `EXAM`. Mỗi item tham chiếu một tài nguyên hợp lệ |
| `CourseItemCompletion` (P1) | `schoolId`, `courseItemId`, `studentId`, `completedAt` | Unique theo item và học sinh, phục vụ đánh dấu đã đọc tài liệu |

`CourseItem` lưu vị trí và thứ tự hiển thị. Tiêu đề, thời hạn, trạng thái, câu hỏi, đáp án, bài làm và điểm lấy từ tài nguyên gốc. Dùng unique index `(courseId, type, resourceId)` để mỗi tài nguyên có tối đa một vị trí trong cùng một môn ở MVP.

### 5.1 Quy tắc liên kết nội dung

- Bài tập và đề thi gắn vào môn khi trường, lớp, môn và năm học khớp. Giao sang lớp khác bằng cách tạo tài nguyên mới với ID và cấu hình đích riêng.
- Học liệu của lớp gắn vào lớp/môn tương ứng. Tài liệu dùng chung có thể được tham chiếu vào nhiều môn nếu phạm vi chia sẻ và môn phù hợp.
- Nguồn trạng thái hiển thị là `isShared` của học liệu, trạng thái và thời gian của bài tập hoặc đề thi. Chương phục vụ tổ chức nội dung. Sắp xếp hoặc di chuyển chương không tự mở bài hay đổi thời gian làm bài.
- Gỡ item khỏi môn chỉ hủy liên kết vị trí. Xóa tài nguyên thật sử dụng chính sách của từng phân hệ và xử lý các liên kết tương ứng. Xóa chương đang có hoạt động cần chuyển nội dung sang chương khác hoặc gỡ liên kết có chủ đích.
- Ghi tài nguyên mới và liên kết môn nhất quán, kiểm tra quyền trước khi upload/giữ quota. Xử lý lỗi một phần và cho phép thử lại an toàn. Khi thao tác tệp ngoài MongoDB, cần cơ chế cleanup nếu ghi dữ liệu thất bại.

### 5.2 Tiến độ học tập (P1)

Khi triển khai phần trăm hoàn thành trên thẻ môn, tính `số hoạt động đã hoàn thành / số hoạt động được giao và nhìn thấy × 100%` cho từng học sinh.

| Hoạt động | Điều kiện hoàn thành đề xuất |
| --- | --- |
| Tài liệu | Học sinh đánh dấu đã đọc |
| Bài tập | Có bài nộp hợp lệ đã hoàn tất trả lời/nộp văn bản hoặc upload tùy loại |
| Bài kiểm tra | Có ít nhất một lượt đã nộp hợp lệ |

Tiến độ tài liệu dùng hành động đánh dấu riêng và thống kê tải vẫn sử dụng dữ liệu hiện có. Chỉ tính nội dung học sinh được xem để bảo vệ thông tin nháp/riêng tư. Nếu chưa có hoạt động áp dụng, hiển thị trạng thái chưa có nội dung.

## 6. Tích hợp các chức năng hiện có

### 6.1 Tài liệu học tập

- [ ] Tái sử dụng form đăng link/tệp, chủ đề, mô tả, xem trước, tải, thống kê lượt tải. Điền phạm vi lớp/môn từ `Course`.
- [ ] Bổ sung chọn học liệu đã có phù hợp phạm vi và quản lý vị trí trong chương.
- [ ] Kiểm thử tài liệu riêng tư, liên kết ngoài phạm vi, lỗi upload, dung lượng, xóa tệp và thu hồi chia sẻ.
- [ ] P1 bổ sung chỉnh sửa metadata, tìm kiếm và lọc tài liệu nếu cần.

### 6.2 Thiết kế chung cho bài tập và bài kiểm tra (P0)

Bài tập và bài kiểm tra phải có cùng khả năng soạn bộ câu hỏi, cấu hình lịch, xem trước, chỉnh sửa bản nháp, công bố, theo dõi học sinh và chấm điểm. Tái sử dụng bộ câu hỏi, validation, trình làm bài và hàm chấm hiện có của `Exam` cho bài tập. Bài tập đồng thời hỗ trợ dạng giao nhiệm vụ nộp văn bản/tệp phục vụ thực hành, báo cáo và bài tự luận dài.

| Chức năng yêu cầu | Bài tập | Bài kiểm tra |
| --- | --- | --- |
| Trắc nghiệm một đáp án (`MCQ`) | Có | Có |
| Trắc nghiệm nhiều đáp án (`MCQ_MULTI`) | Có | Có |
| Đúng/Sai bốn ý (`TRUE_FALSE_4`) | Có | Có |
| Trả lời ngắn (`SHORT_ANSWER`) | Có | Có |
| Tự luận nhiều câu (`ESSAY`) | Có | Có |
| Giao đề mở và nộp văn bản/tệp | Có | Theo câu hỏi tự luận trực tuyến |
| Giờ bắt đầu và giờ kết thúc | Bắt buộc khi công bố bài mới | Bắt buộc khi công bố đề mới |
| Soạn đề, thêm/sửa/xóa/sắp xếp phần và câu | Có | Có |
| Nhập bộ câu hỏi Excel | Có, tái sử dụng parser | Có |
| Xem trước và chỉnh sửa toàn bộ chi tiết khi còn nháp | Có | Có |
| Danh sách toàn bộ học sinh, lọc trạng thái | Có | Có |
| Chấm tự động câu khách quan, chấm tự luận thủ công | Có | Có |
| Công bố kết quả và cấu hình ghi sổ điểm | Có | Có |
| Thời lượng và số lượt làm | Cấu hình hạn nộp, nộp lại theo chính sách bài tập | Thời lượng riêng và số lượt giới hạn hiện có |

#### 6.2.1 Màn hình soạn và quản lý dành cho giáo viên

```text
Môn Toán 10A1 > Chương 1 > Bài tập số 1       Bản nháp

 Thông tin chung         Câu hỏi           Cấu hình
 Tiêu đề: Bài tập về tập hợp
 Bắt đầu: 08:00 15/09           Kết thúc: 22:00 18/09
 Phần 1: Trắc nghiệm           [+ Thêm câu hỏi]
   Câu 1. Chọn đáp án đúng                        1đ
   Câu 2. Đúng/Sai                               1đ
 Phần 2: Tự luận                                    8đ

 [Lưu nháp]     [Xem trước đề]     [Công bố]
```

- Cùng một trình biên soạn cho hai loại hoạt động, mở từ chương của môn. Có thông tin chung, cấu hình thời gian, bộ câu hỏi/điểm, đáp án và thiết lập công bố kết quả.
- Giáo viên có thể mở lại bản nháp từ danh sách để xem chi tiết, chỉnh sửa cả câu hỏi, đáp án, điểm, thời gian, tiêu đề và hướng dẫn trước khi công bố.
- Chức năng **Xem trước đề** dùng trình hiển thị/làm bài của học sinh với dữ liệu bản nháp hoặc form chưa lưu, cho phép thử các dạng câu. Lượt xem trước chỉ phục vụ biên soạn, không tạo bài nộp/lượt thi hoặc điểm sổ. Chỉ người có quyền biên soạn được mở đáp án và xem trước đề nháp.
- Khi công bố, chạy validation bắt buộc cho thời gian, phân công, cấu trúc câu và tổng điểm. Sau khi công bố, khóa nội dung đề và cấu hình quyết định điểm, đặc biệt khi đã có bài làm. Đóng bài, công bố kết quả hoặc sao chép thành bản nháp mới là các thao tác riêng.

#### 6.2.2 Lịch và vòng đời hoạt động

```mermaid
flowchart LR
    A[Bản nháp] --> B[Xem trước và chỉnh sửa]
    B --> A
    A --> C[Công bố]
    C --> D[Chưa tới giờ]
    D --> E[Đang mở]
    C --> E
    E --> F[Đã kết thúc]
    F --> G[Hoàn tất chấm]
    G --> H[Công bố kết quả]
```

Mỗi đề/bài mới phải có thời điểm bắt đầu nhỏ hơn kết thúc khi công bố. Dùng `Homework.availableFrom` và `dueAt` cho bài tập, `Exam.startAt` và `endAt` cho kiểm tra. Nhập thời gian theo giờ địa phương của người dùng và so sánh thời gian tại backend. Trạng thái lịch chưa tới giờ/đang mở/đã kết thúc được tính từ thời gian và `DRAFT/PUBLISHED/CLOSED`, tránh lưu các cờ dễ sai lệch. Giáo viên công bố sớm để học sinh thấy thông tin và lịch, bộ câu hỏi và thao tác làm bài chỉ được mở đúng giờ. Bản nháp chỉ giáo viên có quyền được xem.

- Bài tập kết thúc nhận bài tại hạn nộp. Nếu bật nộp trễ theo nghiệp vụ hiện tại, giới hạn cuối là `lateUntil` và hiển thị rõ bài nộp trễ.
- Bài kiểm tra có thời lượng mỗi lượt từ 1–1.440 phút và tối đa 1–10 lượt theo cấu hình. Hạn kết thúc lượt là mốc sớm hơn giữa hết thời lượng và `endAt`.
- Khi hết hạn, chốt lượt kiểm tra và bài tập dạng câu hỏi đang làm theo dữ liệu nháp hợp lệ đã lưu. Bài tập nộp file/văn bản tuân thủ chính sách đã chọn. Kiểm thử lưu nháp, hết giờ, nộp trùng, mạng gián đoạn và job chốt quá hạn khi không có trình duyệt truy cập.

#### 6.2.3 Theo dõi học sinh và chấm bài

Sau khi mở bất kỳ bài tập hoặc bài kiểm tra nào, giáo viên có màn hình chi tiết theo dõi và xem bài làm của từng học sinh.

| Học sinh | Trạng thái | Thời gian nộp | Điểm | Thao tác |
| --- | --- | --- | --- | --- |
| Nguyễn An | Chưa làm | — | — | Xem trạng thái |
| Trần Bình | Đang làm | — | — | Xem trạng thái |
| Lê Chi | Đã nộp, chờ chấm | 15/09 09:20 | Chờ chấm | Xem bài / Chấm bài |
| Phạm Dũng | Đã chấm | 15/09 09:35 | 8/10 | Xem chi tiết |

- Danh sách lấy từ học sinh thuộc lớp đúng phạm vi và bài làm hợp lệ đã ghi nhận, bao gồm người chưa làm. Có tổng số học sinh, đã bắt đầu, đã nộp, chưa nộp, chờ chấm và đã chấm. Kiểm tra quyền khi lớp chuyển học sinh hoặc thay phân công.
- Cho tìm học sinh và lọc trạng thái, xem thời gian bắt đầu/nộp, nộp trễ, số lượt nếu là kiểm tra và điểm. Bài đang upload chưa được tính là đã nộp hoàn chỉnh.
- Màn hình chấm hiển thị đề, câu trả lời từng câu, đáp án, điểm tự động và điểm tối đa. Giáo viên chấm câu tự luận, thêm nhận xét và chấm thủ công bài văn bản/tệp. Bảo vệ quyền xem bài và giới hạn điểm ở backend.
- Nếu còn câu tự luận chờ chấm, tổng điểm cuối cùng ở trạng thái chờ hoàn tất. Sau khi chấm xong, giáo viên công bố kết quả theo thiết lập, học sinh nhận điểm/nhận xét của mình. Đồng bộ sổ điểm theo mục 6.4.

### 6.3 Mở rộng bài tập và hoàn thiện bài kiểm tra

**Bài tập hiện có** chỉ có `instructions` và `HomeworkSubmission.answerText`/`attachmentIds`, hai lựa chọn nộp trên web hoặc file, chấm tổng điểm thủ công. Backend có `availableFrom`/`dueAt` và API sửa bản nháp nhưng form cần bổ sung giờ bắt đầu, thao tác sửa và xem trước. Để đạt chức năng mới:

- [ ] Bổ sung bộ câu hỏi tùy chọn `questions`/`sections` cho `Homework`, dùng chung cấu trúc câu và validation của `Exam`. Khi có bộ câu hỏi, `HomeworkSubmission` lưu câu trả lời theo `questionId`, điểm từng câu, số câu chờ chấm và trạng thái làm bài. Với bài giao nhiệm vụ, dùng trường nội dung/tệp hiện tại.
- [ ] Giữ một bài nộp cho mỗi học sinh của một bài tập và hỗ trợ lưu nháp, tiếp tục, nộp bài hoặc nộp lại khi chính sách còn cho phép. Tính lại điểm tự động từ câu trả lời được gửi hợp lệ, chấm tự luận theo câu và bảo toàn bài đã chấm. Nếu cần cho nộp lại nhiều phiên có lịch sử, chốt nghiệp vụ trước khi mở rộng schema.
- [ ] Dùng chung trình soạn đề, xem trước, trình hiển thị câu hỏi, nhập Excel và chấm tự luận. Bài tập có câu hỏi tính điểm theo tổng điểm bộ câu hỏi; bài nộp văn bản/tệp tiếp tục dùng điểm tối đa do giáo viên đặt. Rà soát quy đổi điểm khi đồng bộ sang sổ điểm.
- [ ] Hiện model bài tập hỗ trợ `UPLOADING`, `SUBMITTED`, `GRADED`. Bổ sung trạng thái nháp/đang làm cho bộ câu hỏi, thông tin đã chấm tự động/chờ tự luận và công bố kết quả. Học sinh mở lại bài làm đúng quyền. Bài nháp hoặc đang upload chỉ hiện trong thống kê tiến độ tương ứng và chưa được chấm.

**Bài kiểm tra** đã có năm loại câu hỏi, cấu trúc theo phần, hai mẫu `CUSTOM`/`THPT_2025`, trộn câu, lưu nháp, resume và chấm tự động. Backend có `startAt`/`endAt` và API sửa đề, cần đưa đầy đủ lịch, sửa nháp và xem trước thành thao tác thực tế trong giao diện.

- [ ] Hoàn thiện form chung với hai mốc thời gian, chuyển trạng thái, sửa và xem trước đề nháp. Giữ cấu hình thời lượng, trộn câu, số lượt, tùy chọn kết quả hiện có.
- [ ] Bổ sung danh sách theo dõi đủ học sinh trong lớp, gồm cả em chưa bắt đầu. Tái sử dụng `ExamAttempt` và thông tin chấm theo câu, hiển thị chi tiết các lượt cho giáo viên.
- [ ] Kiểm chứng tổng điểm theo mẫu đề, bảo mật đáp án, dữ liệu nháp, hết giờ, công bố kết quả và chấm đúng phạm vi.
- [ ] P1 sao chép bộ đề cho lớp khác hoặc đợt đánh giá khác thành bản nháp mới. P2 đánh giá ngân hàng đề/câu hỏi độc lập khi có nhu cầu.

### 6.4 Kết quả và sổ điểm

- Hiển thị kết quả đã công bố của bài tập và kiểm tra trong môn. Giáo viên xem những bài cần chấm theo quyền.
- Tiếp tục sử dụng `gradeTarget` khi người tạo chọn ghi điểm vào Miệng 1–3, 15 phút, Giữa kỳ hoặc Cuối kỳ và chọn học kỳ. Mặc định bài luyện tập không ghi vào sổ điểm.
- Quy đổi điểm bằng điểm đạt chia điểm tối đa nhân 10 và làm tròn theo logic hiện có. Bài tập dạng câu hỏi và bài kiểm tra chỉ ghi điểm sau khi hoàn tất chấm và đủ điều kiện công bố. Bài tập nộp văn bản/tệp cũ tiếp tục áp dụng chính sách trả điểm hiện hành.
- Kiểm chứng xung đột cột điểm, điểm 0, nhiều lượt thi, chuyển lớp, đồng bộ nhiều lần và lỗi ghi điểm. Bảo toàn nguồn bài làm và điểm đã chấm để thử đồng bộ lại an toàn.

## 7. Kế hoạch kỹ thuật

### 7.1 API môn học đề xuất

Đường dẫn dùng tiền tố `/v1/api`.

| API | Mục đích |
| --- | --- |
| `GET /courses` | Danh sách môn theo người dùng, trường, lớp, năm học, tìm kiếm và phân trang |
| `GET /courses/:id` | Chi tiết môn và quyền thao tác |
| `PATCH /courses/:id` | Cập nhật mô tả và ảnh bìa |
| `GET /courses/:id/sections` | Chương và hoạt động đã lọc theo quyền và trạng thái tài nguyên |
| `POST /courses/:id/sections`, `PATCH /courses/:id/sections/:sectionId`, `DELETE /courses/:id/sections/:sectionId` | Quản lý chương |
| `POST /courses/:id/sections/:sectionId/items` | Gắn tài nguyên đã có theo loại và ID, kiểm tra phạm vi và quyền |
| `PATCH /courses/:id/items/:itemId`, `DELETE /courses/:id/items/:itemId` | Chuyển vị trí và gỡ liên kết |
| `PATCH /courses/:id/order` | Sắp xếp chương/hoạt động, xác thực tất cả ID thuộc môn trước khi ghi |
| `PUT /courses/:id/items/:itemId/completion`, `GET /courses/:id/progress` | P1: cập nhật hoàn thành tài liệu và xem tiến độ |

Đối với form tạo mới, bổ sung ngữ cảnh `courseId`/`sectionId` vào luồng tạo tài nguyên hoặc endpoint phối hợp gọi service nghiệp vụ. Dùng giao dịch phù hợp để ghi tài nguyên và liên kết, xử lý lỗi lưu trữ, thao tác trùng và thử lại an toàn. Backend xác định lớp/môn/năm học từ `Course` và từ chối dữ liệu mâu thuẫn.

### 7.2 API nghiệp vụ tái sử dụng

| Nhóm | API hiện có |
| --- | --- |
| Học liệu | `GET /materials`, `POST /materials`, `POST /materials/upload`, `GET /files/:id/download`, `GET /materials/:id/downloads`, `DELETE /materials/:id` |
| Bài tập | `POST /homeworks`, `PUT /homeworks/:id`, `PATCH /homeworks/:id/publish`, `PATCH /homeworks/:id/close`, `POST /homeworks/:id/submissions`, `PATCH /assignment-submissions/:id/grade` |
| Đề | `GET /exams`, `GET /exams/:id`, `POST /exams`, `PUT /exams/:id`, `POST /import/exams/parse`, `POST /import/exams` |
| Lượt thi | `POST /exams/:id/attempts`, `PATCH /exam-attempts/:id/draft`, `POST /exam-attempts/:id/submit`, `GET /exam-attempts`, `POST /exam-attempts/:id/grade` |
| Điểm | `POST /exam-attempts/:id/sync-grade`, `POST /assignment-submissions/:id/sync-grade` |

### 7.3 API cần mở rộng cho trải nghiệm soạn và đánh giá chung

| API / chức năng | Kế hoạch |
| --- | --- |
| `POST /homeworks`, `PUT /homeworks/:id`, `PATCH /homeworks/:id/publish` | Thêm nội dung bộ câu hỏi, lịch bắt đầu/kết thúc, cấu hình điểm và validation. Hỗ trợ sửa đầy đủ bản nháp và kiểm tra lúc công bố |
| `POST /exams`, `PUT /exams/:id` | Chuẩn hóa lịch với bài tập và khóa nội dung sau công bố. Giữ các cấu hình thi chuyên biệt |
| `GET /homeworks/:id`, `GET /exams/:id` | Trả nội dung đề đầy đủ cho người có quyền biên soạn, phục vụ xem lại/sửa nháp. Lọc đáp án và nội dung chưa tới giờ đối với học sinh/phụ huynh |
| `POST /homeworks/:id/draft`, `PATCH /homeworks/:id/draft` | Đề xuất bắt đầu/khôi phục và lưu nháp bài tập dạng câu hỏi của học sinh, giới hạn theo lịch và trạng thái |
| `POST /homeworks/:id/submissions` | Mở rộng nhận câu trả lời theo câu hỏi, chấm tự động và trạng thái chờ chấm tự luận. Duy trì payload văn bản/tệp đang dùng |
| `GET /homeworks/:id/roster`, `GET /exams/:id/roster` | Đề xuất danh sách theo dõi đủ học sinh trong lớp, ghép trạng thái bài nộp/lượt thi và điểm, lọc theo quyền |
| `PATCH /assignment-submissions/:id/grade`, `POST /exam-attempts/:id/grade` | Chấm theo câu, phản hồi và điểm tổng hợp, kiểm tra khoảng điểm, khóa bài nộp và bảo vệ nguồn |
| `PATCH /homeworks/:id/results`, `PUT /exams/:id` với `showResults` | Đề xuất công bố kết quả bài tập và tái sử dụng công bố điểm thi. Chỉ đủ điều kiện mới đồng bộ điểm |

Xem trước đề dùng component làm bài với dữ liệu form/bản nháp đã được cấp quyền, không gọi API bắt đầu hoặc nộp bài của học sinh. Cân nhắc endpoint nhập câu hỏi dùng chung hoặc tái sử dụng parser hiện tại với xác thực đúng quyền cho cả bài tập và bài kiểm tra.

### 7.4 Khu vực mã nguồn

| Khu vực | Đường dẫn / hướng bổ sung |
| --- | --- |
| Dữ liệu nền | [teacher-assignment.model.js](ExpressJS/src/models/admin/teacher-assignment.model.js), [subject.model.js](ExpressJS/src/models/admin/subject.model.js), [class.model.js](ExpressJS/src/models/admin/class.model.js) |
| Backend môn học | Bổ sung model, repository, service, DTO, controller, routes cho môn/chương/item theo cấu trúc dependency injection hiện có |
| Phân quyền | [data-scope.service.js](ExpressJS/src/services/common/access-control/data-scope.service.js), [write-scope.service.js](ExpressJS/src/services/common/access-control/write-scope.service.js) và middleware RBAC |
| Backend nội dung | [resource.service.js](ExpressJS/src/services/common/platform/resource.service.js), [homework.service.js](ExpressJS/src/services/common/academics/homework.service.js), [exam.service.js](ExpressJS/src/services/common/academics/exam.service.js), [grade.service.js](ExpressJS/src/services/teacher/grade.service.js) |
| Frontend môn học | Tạo `ReactJS/src/features/courses/` gồm danh sách thẻ, trang chi tiết, chương, danh sách hoạt động, modal chọn loại nội dung |
| Frontend tái sử dụng | [MaterialsDialogs.jsx](ReactJS/src/features/library/MaterialsDialogs.jsx), [AssignmentDialogs.jsx](ReactJS/src/features/assignments/AssignmentDialogs.jsx), [ExamBuilderModal.jsx](ReactJS/src/features/exams/ExamBuilderModal.jsx), [ExamAttemptModal.jsx](ReactJS/src/features/exams/ExamAttemptModal.jsx), [EssayGradingModal.jsx](ReactJS/src/features/exams/EssayGradingModal.jsx). Trích xuất phần soạn/hiển thị/chấm câu hỏi chung theo nhu cầu để dùng cho hai loại hoạt động |
| Backend bộ câu hỏi/chấm | [exam.model.js](ExpressJS/src/models/common/academics/exam.model.js), [exam-attempt.model.js](ExpressJS/src/models/common/academics/exam-attempt.model.js), [homework.model.js](ExpressJS/src/models/common/academics/homework.model.js), [homework-submission.model.js](ExpressJS/src/models/common/academics/homework-submission.model.js), [exam-question.util.js](ExpressJS/src/utils/common/academics/exam-question.util.js). Tái sử dụng cấu trúc câu, xử lý đáp án và chấm tự động |
| API và điều hướng | [learning.api.js](ReactJS/src/services/api/learning.api.js), [files.api.js](ReactJS/src/services/api/files.api.js), [AppLayout.jsx](ReactJS/src/layouts/AppLayout.jsx), [page-metadata.js](ReactJS/src/constants/page-metadata.js) |

## 8. Chuyển dữ liệu và điều hướng

1. Tạo `Course` từ bộ phân công lớp/môn/năm học hợp lệ bằng upsert có unique index, chạy được nhiều lần và an toàn khi nhiều request đồng thời.
2. Tạo chương mặc định **Nội dung chung**, liên kết `Homework` và `Exam` hiện có khi bộ tham chiếu trường/lớp/môn/năm học khớp. Dùng unique index của `CourseItem` chống trùng. Bảo toàn ID bài tập, đề, bài làm và điểm.
3. `LearningMaterial` hiện chưa có `academicYearId`. Chỉ gắn tự động khi xác định được chính xác năm học và môn từ dữ liệu lớp/phân công. Nội dung thiếu thông tin đưa vào danh sách chưa gắn môn để giáo viên hoặc quản trị phân loại. Tài liệu chung và đề chưa gắn lớp/môn tiếp tục truy cập theo phạm vi hiện có.
4. Chạy thử migration trên database cô lập. Thống kê số môn, item, tài nguyên chưa xác định, trùng và liên kết lỗi. Đối chiếu số bài nộp, lượt thi và điểm trước/sau.
5. Khi luồng Môn học đạt nghiệm thu, hợp nhất các mục Học liệu, Bài tập, Thi online trong menu học tập thành **Môn học**. Giữ route cũ trong giai đoạn chuyển đổi, hỗ trợ liên kết từ dashboard/thông báo và trang tổng hợp cho nội dung chưa gắn môn hoặc vai trò quản lý.
6. Kiểm thử quyền khi truy cập URL cũ, thay đổi phân công, chuyển lớp, thu hồi chia sẻ và mở học liệu được gắn từ nhiều môn.
7. Bài tập cũ không có bộ câu hỏi tiếp tục dùng đường dẫn nộp văn bản/tệp và điểm cũ. Đề thi cũ có `startAt`/`endAt` rỗng vẫn dùng được theo quy tắc lịch cũ, đề/bài mới yêu cầu đủ hai mốc khi công bố. Xác định mặc định công bố kết quả tương thích với dữ liệu lịch sử. Migration hoặc nâng cấp schema không được làm mất bài nộp/lượt thi, ID câu hỏi và liên kết điểm.

## 9. Tiến độ đề xuất

P0 là MVP của chức năng hợp nhất, P1 cải thiện trải nghiệm và P2 mở rộng khi có nhu cầu.

| Giai đoạn | Ưu tiên | Công việc | Dự kiến |
| --- | --- | --- | --- |
| 1 | P0 | Chốt định danh môn, phân quyền, schema/index và backfill từ phân công | 1–2 ngày |
| 2 | P0 | API danh sách và chương, trang thẻ môn, trang chi tiết và điều hướng | 2–3 ngày |
| 3 | P0 | Tích hợp học liệu, gắn nội dung và quản lý chương/thứ tự | 2 ngày |
| 4 | P0 | Dùng chung bộ câu hỏi, mở rộng bài tập, lưu nháp/nộp, chấm tự động và tự luận | 4–5 ngày |
| 5 | P0 | Form lịch, sửa chi tiết, preview, công bố, danh sách theo dõi, chấm và sổ điểm cho cả hai loại | 4–5 ngày |
| 6 | P0 | Migration thử, E2E, phân quyền, regression, UAT và chỉnh menu | 3–4 ngày |
| 7 | P1 | Tiến độ học sinh, bài sắp đến hạn, ảnh bìa tùy chỉnh, bộ lọc và sao chép đề | 2–3 ngày |

Tổng dự kiến **16–21 ngày làm việc cho MVP**, thêm 2–3 ngày cho P1. Ước lượng giả định một người phát triển và tái sử dụng service/component hiện có, bao gồm mở rộng bài tập thành dạng đánh giá có bộ câu hỏi và hoàn thiện màn hình quản lý chung. P2 có thể bổ sung ngân hàng câu hỏi, sao chép chương giữa các lớp, điều kiện hoàn thành nâng cao và báo cáo học tập nếu nhà trường cần.

Mỗi nhóm thay đổi triển khai trên nhánh riêng từ `origin/Develop` theo `AGENTS.md` và review thủ công theo quy trình dự án.

## 10. Kiểm thử và nghiệm thu

| Mã | Kịch bản | Kết quả mong đợi |
| --- | --- | --- |
| CO-01 | Hai lớp học cùng môn, một giáo viên phụ trách nhiều lớp | Đúng môn theo lớp/năm học, dữ liệu từng lớp độc lập |
| CO-02 | Tạo lại phân công, request đồng thời và nhiều giáo viên cùng phân công | Một môn duy nhất theo khóa định danh |
| CO-03 | Học sinh, phụ huynh, giáo viên ngoài trường/lớp/môn mở URL trực tiếp | Chỉ nhận dữ liệu thuộc phạm vi quyền |
| CO-04 | Gỡ phân công, chuyển giáo viên, chuyển lớp/năm học | Quyền cập nhật theo phân công mới, nội dung và bài làm được bảo toàn |
| CO-05 | Tạo chương, gắn hoạt động, sắp xếp, gỡ item, thử lại request | Thứ tự đúng, không gắn sai phạm vi, không mất tài nguyên gốc |
| CO-06 | Tài liệu riêng tư, đề nháp và bài tập chưa giao | Học sinh không thấy tên, metadata, số lượng hoặc điểm của nội dung chưa được xem |
| CO-07 | Gắn tài liệu dùng chung vào hai môn rồi thu hồi chia sẻ | Cả hai môn tuân thủ quyền mới, không trùng tệp hoặc sai quota |
| CO-08 | Tạo/import đề và giao bài tập từ môn | Đúng lớp/môn/năm học và xuất hiện ở đúng chương |
| CO-09 | Đọc tài liệu, nộp bài, thi, mất mạng, tiếp tục và nộp hết giờ | Luồng hoàn chỉnh, dữ liệu lượt làm và hạn nộp chính xác |
| CO-10 | Chấm tự luận, công bố, ghi sổ và thử lại | Điểm đúng nguồn/cột/học kỳ, không trùng hoặc ghi đè sai |
| CO-11 | Migration nhiều lần, link cũ, nội dung thiếu tham chiếu năm học | Bảo toàn dữ liệu, truy cập hợp lệ, báo cáo rõ nội dung cần phân loại |
| CO-12 | P1: đánh dấu đọc, nộp bài, giao hoặc thu hồi hoạt động | Tiến độ tính đúng theo nội dung được xem, không đếm trùng |
| CO-13 | Danh sách môn và chi tiết ở 360/768/1280px | Thẻ, chương và form dễ sử dụng |
| CO-14 | Hai học sinh cùng lớp, một em đã nộp bài hoặc thi và một em chưa làm | Cùng danh sách hoạt động được giao, trạng thái, bài làm, lượt còn lại và kết quả riêng cho từng em |
| CO-15 | Đề sắp mở, đang mở, đang làm, hết giờ và chờ công bố | Hiển thị hành động phù hợp từng trạng thái, mở lại đúng lượt, kiểm soát hạn nộp tại backend |
| AS-01 | Tạo bài tập và đề thi đủ năm dạng câu hỏi, nhập Excel, điểm/tổng điểm sai | Dữ liệu hợp lệ được lưu, lỗi chi tiết khi câu hỏi/cấu hình không hợp lệ |
| AS-02 | Giáo viên mở lại nháp, sửa từng câu, lịch, điểm, xem trước | Preview khớp đề đang soạn, không sinh lượt làm/bài nộp/điểm, bản nháp bảo mật |
| AS-03 | Công bố thiếu mốc giờ hoặc bắt đầu sau kết thúc, bắt đầu/nộp ngoài khung giờ | Cả hai loại hoạt động áp dụng thời gian và quyền backend, lịch công bố rõ ràng |
| AS-04 | Học sinh truy vấn URL đề nháp, đề chưa tới giờ, bài của bạn khác | Từ chối nội dung/đáp án/bài làm không thuộc quyền xem |
| AS-05 | Lưu nháp, mất mạng, nộp đồng thời hoặc hết giờ với bài tập có câu hỏi | Khôi phục câu trả lời hợp lệ, chốt đúng một bài nộp, không nhận dữ liệu sửa quá hạn |
| AS-06 | Danh sách lớp gồm em chưa làm, đang làm, đã nộp, chờ chấm, đã chấm | Giáo viên thấy đủ học sinh và lọc đúng trạng thái, thống kê cá nhân chính xác |
| AS-07 | Bài tập có câu khách quan và tự luận, chấm tự động, nhập điểm tự luận, công bố | Tổng điểm và phản hồi chính xác, chỉ ghi sổ khi đủ điều kiện |
| AS-08 | Nộp bài tập file/văn bản cũ, xem điểm đã chấm, đề thi cũ thiếu giờ | Luồng và dữ liệu lịch sử tương thích |

### Bộ kiểm thử

- Bổ sung integration test cho Course, CourseSection, CourseItem và migration. Dữ liệu gồm ít nhất hai trường, hai lớp cùng môn, giáo viên được/không được phân công và phụ huynh liên kết.
- Tái sử dụng `material-permissions.integration.test.js`, `homework.integration.test.js`, `exam-lifecycle.integration.test.js`, `exam-question.unit.test.js`, `import-exam.unit.test.js`, `assessment-grade-targets.integration.test.js`.
- Bổ sung Playwright cho luồng môn học hoàn chỉnh, giữ các bộ `material-teaching-permissions.spec.js`, `online-assignments.spec.js`, `exam-import.spec.js`, `exam-question-types.spec.js`, `assessment-grade-targets.spec.js`.
- Bổ sung integration và E2E cho bài tập có năm loại câu, lịch của cả hai loại, chỉnh sửa nháp và preview phía giáo viên, danh sách theo dõi học sinh, chấm tự động/thủ công và công bố kết quả. Tái sử dụng ca kiểm thử câu hỏi hiện tại làm bộ dữ liệu hồi quy chung.

```powershell
# ExpressJS
npm test
npm run lint

# ReactJS
npm test
npm run lint
npm run build
npm run test:e2e
```

### Checklist hoàn thành MVP

- [ ] Giáo viên và học sinh mở được danh sách môn đúng lớp/năm học/phân công.
- [ ] Mỗi môn có trang chi tiết, chương/tuần và chức năng thêm tài liệu, bài tập, bài kiểm tra.
- [ ] Học sinh từ môn có thể học, nộp bài, thi và xem kết quả đã công bố.
- [ ] Các thẻ và danh sách hoạt động phía học sinh hiển thị trạng thái riêng của từng em, hỗ trợ truy cập trực tiếp hành động từ chương tương ứng.
- [ ] Giáo viên quản lý nội dung, chấm bài và đồng bộ điểm từ môn học.
- [ ] Bài tập và bài kiểm tra đều hỗ trợ năm loại câu hỏi, thời gian bắt đầu/kết thúc, chỉnh sửa chi tiết khi còn nháp, xem trước và công bố.
- [ ] Cả hai loại đều có danh sách toàn bộ học sinh theo trạng thái thực hiện, mở chi tiết bài làm, chấm tự động/thủ công và công bố kết quả.
- [ ] Dữ liệu cũ được liên kết hoặc phân loại an toàn, đường dẫn cũ phục vụ đối tượng có quyền.
- [ ] Kiểm thử phân quyền cấp môn và tài nguyên, lỗi lưu trữ, đồng thời và toàn bộ luồng tích hợp.
- [ ] Backend/Frontend test, lint, build và E2E liên quan đạt trên môi trường kiểm thử.

## 11. Tham chiếu nội bộ

- [Phân quyền tạo học liệu](docs/quality/material-teaching-permissions.md)
- [Thống kê lượt tải học liệu](docs/features/phase3-material-download-audit.md)
- [Bài tập trực tuyến](docs/features/phase2-online-assignments.md)
- [Vòng đời thi online](docs/features/phase4-exam-lifecycle.md)
- [Gán kết quả bài tập và bài kiểm tra vào sổ điểm](docs/quality/assessment-grade-targets.md)
- [Đồng bộ điểm bài tập](docs/features/homework-grade-sync.md)

## 12. Tích hợp điểm danh và sổ điểm vào môn học

- Mỗi môn gắn với trường, lớp, môn và năm học theo phân công. Trang chi tiết có mục Học vụ gồm Điểm danh và Sổ điểm, tiếp theo là các chương chứa học liệu, bài tập nộp file, bài tập câu hỏi và bài kiểm tra.
- Giáo viên điểm danh theo tiết dạy được duyệt, xem danh sách học sinh trong lớp, lịch sử chuyên cần và nhập/xuất Excel của môn đang mở. Sổ điểm sử dụng bảng nhập trực tiếp theo học kỳ, hỗ trợ điểm đồng bộ từ bài làm và nhập/xuất Excel theo môn.
- Học sinh và phụ huynh mở môn học để xem chuyên cần và kết quả học tập trong phạm vi tài khoản. Các thao tác của giáo viên tuân thủ quyền hiện hành và phân công giảng dạy.
- Menu học vụ của giáo viên, học sinh và phụ huynh dùng Môn học làm điểm truy cập chung. Nội dung dùng chung và báo cáo tổng hợp vẫn truy cập được từ danh sách môn. Quản trị nhà trường tiếp tục có các chức năng nghiệp vụ theo quyền.
- Danh sách học sinh nằm trong bảng điểm danh, sổ điểm và danh sách nộp bài. Sổ liên lạc là chức năng độc lập bên ngoài môn học.

## 13. Trang chi tiết hoạt động và trang làm bài

- Các học liệu, bài tập và bài kiểm tra trong từng chương mở một trang riêng theo địa chỉ của môn và hoạt động. Trang tạo và chỉnh sửa dùng biểu mẫu trực tiếp trong nội dung trang. Giáo viên xem thông tin đề, lịch, bài nộp, danh sách học sinh và chấm điểm tại trang chi tiết.
- Giáo viên cập nhật thông tin học liệu và liên kết, quản lý bản nháp của bài tập/kiểm tra, công bố hoặc đóng hoạt động. Chỉ xóa bài tập/đề kiểm tra đang nháp để giữ lịch sử bài làm đã công bố.
- Học sinh mở đề bài hoặc học liệu trong trang riêng. Bài nộp file/văn bản mở trang nộp bài. Bài kiểm tra và bài tập câu hỏi mở trang làm bài với đồng hồ, câu hiện tại, danh sách câu và nút chuyển câu.
- Danh sách câu phân biệt đã làm, chưa làm, chưa hoàn thành (Đúng/Sai trả lời thiếu ý) và đánh dấu xem lại. Câu trả lời cùng danh sách đánh dấu được lưu tự động theo lượt làm bài, hỗ trợ lưu và thoát, tiếp tục sau khi tải lại, xác nhận nộp và xử lý hết giờ.
- Các API kiểm tra quyền theo vai trò và phạm vi hoạt động. Địa chỉ trang làm bài gắn với lượt làm thực tế, giúp việc tải lại trang dùng đúng bài đã bắt đầu.
