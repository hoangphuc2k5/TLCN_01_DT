# Sơ đồ hệ thống EduMoet dùng cho báo cáo

Bộ hình được đối chiếu mã nguồn ngày **14/12/2026**, trên `origin/Develop` tại commit **388194a**. Có **16 hình thuộc 9 loại**. Mở [bộ hình và ghi chú](index.html) để xem, hoặc [bản Markdown](all-diagrams.md) để đọc trong trình soạn thảo. Ảnh trong `export/` gồm SVG vector và PNG nền trắng để chèn vào Word. Các bản nguồn chỉnh sửa được đặt trong `source/`.

## Đặt vào báo cáo

**ERD tổng thể đầy đủ:** mở [bản tìm kiếm và phóng to](full-erd.html), [SVG vector](export/16-erd-full.svg), [PNG lớn](export/16-erd-full.png) hoặc [bản draw.io chỉnh sửa được](source/16-erd-full.drawio). Đây là **một hình duy nhất**, gồm **58 collection, 933 trường schema, 206 ref khai báo và 10 quan hệ logic**, không phải nhiều hình ghép riêng. Tên collection lấy trực tiếp từ Mongoose; cấu trúc nhúng được ghi trong collection chứa nó. File [schema và index đầy đủ](source/16-erd-full.schema.json) lưu nguồn đối chiếu.

Bản tổng thể lấy toàn bộ model trong `ExpressJS/src/models`, không chỉ các module học vụ. Có cả xác thực, job, audit, gói dịch vụ, mẫu dùng chung, thư viện, thiết bị, tài chính và liên lạc. Các quan hệ logic dùng nét đứt màu cam, gồm `User.role → Role.code`, lịch sử lớp / điểm, câu trả lời → câu hỏi nhúng và `Job.resourceId` theo `kind` (`NOTIFICATION_EMAIL` hoặc `FILE_DELETE`). Không biến một Mixed field thành bảng hay quan hệ không có căn cứ. Ràng buộc required của trường con được hiểu trong phần tử nhúng tương ứng; các quan hệ qua mảng thể hiện nhiều giá trị trên một document gốc.

Chọn một collection để làm rõ các đường nối; nhập tên model, tên collection hoặc thuộc tính vào ô tìm kiếm. Nút **Toàn bộ ERD** đưa về toàn bộ 58 collection trên cùng hình. Tất cả trường vẫn có trong SVG / PNG, không chỉ trong giao diện tìm kiếm. Dùng `node docs/diagrams/tools/full-erd.mjs` với `DIAGRAM_RUNTIME_PACKAGES` đã cấu hình để tái tạo bản tổng, rồi chạy `render.mjs` để cập nhật danh mục.

**Bố cục dễ đọc cập nhật ngày 15/12/2026:** các bảng trung tâm ở cột giữa, học vụ / dạy học ở bên trái, tài chính / tài nguyên / vận hành ở bên phải. Bảng xếp theo chiều cao để giảm khoảng trống; khóa `_id` đặt đầu bảng. Đường nối được định tuyến vuông góc qua khoảng trống, tránh khung bảng và tiêu đề nhóm. Bản đầy đủ giảm từ 9394 xuống 5507 đơn vị chiều cao, giữ nguyên 58 collection, 933 trường và 216 quan hệ.

Giao diện mặc định mở **Tổng quan gọn**, phóng to nhóm học vụ để tên bảng đọc được ngay. Các nút nhóm chỉ thay đổi vùng phóng to trên cùng một sơ đồ, không xóa các collection khác. Bản này hiển thị khóa / trường liên kết và gộp 216 tham chiếu thành 175 đường theo cặp collection; chọn bảng để xem từng tham chiếu và toàn bộ thuộc tính bằng bảng chữ rõ ràng bên cạnh. Chọn **Đầy đủ thuộc tính** để hiện lại cả 933 trường và 216 đường riêng. Nút **Toàn bộ 58 bảng** đưa về toàn cảnh; tùy chọn **Hiện mọi đường nối** tăng độ rõ của các cạnh toàn hệ thống.

Ảnh tổng quan gọn: [SVG](export/16-erd-overview.svg) và [PNG](export/16-erd-overview.png). SVG / PNG đầy đủ và file draw.io cũng đã dùng bố cục mới; không chỉ thay cách hiển thị HTML.

Mẫu `BaoCao-Mau-ThayPhung.docx` được cung cấp có các yêu cầu sau:

- Mục 3.1: quy trình hiện tại **as-is** và đề xuất **to-be**, dùng BPMN hoặc sơ đồ hoạt động UML; chỉ rõ bước tự động hóa.
- Phần hướng dẫn Chương 4: ít nhất **4 loại** sơ đồ thiết kế, ví dụ ngữ cảnh, thành phần, ERD hoặc lớp, tuần tự, triển khai; phải khớp mã nguồn và được dẫn chiếu trong nội dung.
- Các mục 4.1–4.5 lần lượt dành chỗ cho ngữ cảnh, thành phần, dữ liệu, tuần tự, triển khai. Mục 4.7 yêu cầu đối chiếu thiết kế với mã nguồn.

Đây là hướng dẫn từ mẫu báo cáo, không phải minh chứng đã được GVHD phê duyệt riêng cho đề tài. Các ví dụ đặt phòng, Spring Boot và PostgreSQL trong mẫu không được đưa sang sơ đồ EduMoet.

| Vị trí | Hình đề xuất | Vai trò trong báo cáo |
| --- | --- | --- |
| 3.1 | 08, 10, 14 | Quy trình to-be: thi, chuyển lớp, tuyển sinh; `[Hệ thống]` đánh dấu bước tự động |
| 3.2 / phụ lục SRS | 13 | Use case tổng quan theo 9 nhóm người dùng |
| 4.1 | 01 | Ngữ cảnh hệ thống |
| 4.2 | 02 | Kiến trúc và thành phần |
| 4.3 | 03, 04, 05 | ERD trọng tâm: tenant, học vụ, bài tập và thi |
| 4.3 / phụ lục | 15 | ERD hỗ trợ: học phí, thanh toán, thư viện |
| 4.3 / phụ lục dữ liệu tổng thể | 16 | Một ERD đầy đủ 58 collection; bản SVG / draw.io và bản tìm kiếm |
| 4.3 / phụ lục | 06 | Các lớp JavaScript thực tế và Strategy tính điểm |
| 4.4 | 07, 11 | Tuần tự thi và chuyển trường |
| 4.4 / phụ lục | 09 | Trạng thái lượt thi |
| 4.5 | 12 | Triển khai Docker local, cần giữ đúng chú thích môi trường |
| 4.7 | `catalog.json` và các đường dẫn nguồn | Bảng truy vết từng hình đến file triển khai |

Không cần đưa cả 16 hình vào phần thân nếu báo cáo quá dài. Bản 16 là ERD tổng thể đầy đủ; các hình 03–05 và 15 chỉ là góc nhìn phân nhóm bổ sung để giải thích chi tiết. Có thể đưa ERD tổng thể dạng SVG vào phụ lục dữ liệu và dẫn chiếu từ Mục 4.3. Số hình ở tên file là số thứ tự trong bộ tài liệu, chưa phải số hình cuối cùng trong Word.

## Phần còn cần thông tin thực tế

**Chưa vẽ as-is từ suy đoán.** Chưa có biên bản khảo sát quy trình hiện tại của trường: ai lập danh sách / đề thi / kết quả, dùng biểu mẫu nào, ai phê duyệt, và ngoại lệ xử lý ra sao. Cần bổ sung thông tin đó trước khi vẽ as-is ở Mục 3.1. Các hình 08, 10, 14 chỉ mô tả to-be đã có code.

**Triển khai chưa phải staging công khai.** Riêng hình 12 mô tả Docker local đang chạy, đối chiếu `docker-compose.yml` ở commit **33665e7**, nhánh `fix/homework-grade-sync-and-compose`, cùng override local không mở cổng Mongo ra host. Nhánh này chưa merge vào Develop. Compose ở baseline 388194a chưa có worker / volume file dùng chung / alias `api`; không được lấy hình 12 để khẳng định baseline đó đã có cấu hình triển khai hoàn chỉnh. Khi duyệt MR hoặc đổi môi trường, phải cập nhật hình và mốc code tương ứng.

## Các quy ước và điểm dễ vẽ sai

- ERD là mô hình dữ liệu logic MongoDB, không phải DDL quan hệ. `_id` là khóa chính; `UK` là thuộc tính duy nhất đơn. Index ghép không được hiểu là mỗi thuộc tính riêng đều duy nhất. Quan hệ ObjectId không có khóa ngoại do MongoDB cưỡng chế; nhiều ràng buộc do service kiểm tra.
- Các ERD phân nhóm 03–05 và 15 chọn những trường cần giải thích và chia theo nhóm để đọc được khi in. Đây chưa phải từ điển toàn bộ collection / toàn bộ trường của hệ thống. Các module hỗ trợ khác cần tra cứu model tương ứng khi bổ sung vào phụ lục.
- `User.role` là chuỗi mã nối logic với `Role.code`, không phải ObjectId `roleId`; `permissions` là mảng nhúng trong Role. Một User không có mảng nhiều vai trò trong schema hiện tại.
- `User.classId` là lớp hiện tại; `classHistory` và `Grade.transferHistory` là lịch sử nhúng. Mỗi Class thuộc một năm học, không tái sử dụng nguyên Class qua nhiều năm học.
- Câu hỏi thuộc `Exam.questions`; câu trả lời thuộc `ExamAttempt.answers`. Không tạo Question / Answer collection giả. Các dạng câu hỏi thực tế là `MCQ`, `ESSAY`, `TRUE_FALSE_4`, `MCQ_MULTI`, `SHORT_ANSWER`.
- Sau nộp bài, code đặt `SUBMITTED` dù đã tự chấm câu khách quan. `GRADED` được đặt trong `gradeEssay` khi hết câu chờ chấm; không vẽ tự động đổi trạng thái khác code.
- Hạn thi do server quyết định. Lượt quá hạn được chốt khi có request start / draft / submit / list liên quan; sơ đồ không khẳng định có cron liên tục quét mọi bài thi.
- Chuyển lớp hiện tại có transaction, lịch sử và mang điểm theo học kỳ / năm học đã chọn. Chưa có xét lên lớp / lưu ban / tốt nghiệp hoặc nâng cả lớp hàng loạt; không vẽ các chức năng đó như đã triển khai.
- Chuyển trường dùng quy trình hai phía riêng. Lớp tiếp nhận phải cùng khối, năm học phù hợp; giữ nguyên tài khoản, bàn giao snapshot và thu hồi phiên cũ. Không đổi trường sở hữu các bản ghi điểm, học phí hay tệp cũ.
- Tuyển sinh `ACCEPTED` chưa tự tạo User: thao tác `enroll` riêng mới tạo / trả lại học sinh. Không coi tuyển sinh là một bộ máy tự động chuyển cấp học sinh hiện hữu.
- Use case là bản tổng quan trách nhiệm mặc định, không phải ma trận quyền cuối cùng. Vai trò động còn chịu kiểm tra resource, action và phạm vi dữ liệu.
- Google, SMS, SSO, email và cổng thanh toán trong hình ngữ cảnh là khả năng tích hợp theo cấu hình. Không khẳng định có tích hợp sản xuất chính thức, kiểm thử tải lớn hoặc đánh giá bảo mật chuyên sâu.

## Nguồn chỉnh sửa và cách xuất lại

- File `.mmd`: Mermaid; giữ nguyên mã nguồn đi kèm ảnh để chỉnh được nhãn và luồng.
- File `.dot`: Graphviz, dùng ellipse cho use case và hộp `«actor»` cho tác nhân. Đây là nguồn có cấu trúc, không phải ảnh vẽ tay.
- `catalog.json`: tiêu đề, vị trí trong báo cáo, file code đối chiếu và giới hạn của từng hình.
- `tools/render.mjs`: xuất SVG / PNG và tạo trang danh mục. Dependency renderer nằm riêng, không thêm vào package của ứng dụng.

Thiết lập `DIAGRAM_CLI_ROOT` trỏ tới thư mục có package `@mermaid-js/mermaid-cli` (12.2.0, Node từ 22.13), `DIAGRAM_RUNTIME_PACKAGES` tới thư mục có `sharp` và `@viz-js/viz`, `DIAGRAM_CHROMIUM` tới Chromium local; sau đó chạy:

```powershell
node docs/diagrams/tools/render.mjs
```

Gói ZIP phát hành kèm chứa danh mục, bản nguồn, ảnh và các ghi chú này. Không chứa tài khoản, file `.env`, dữ liệu demo cá nhân hoặc secret.

## Kiểm chứng

- Backend baseline: `npm test` **324/324 đạt**, không bỏ qua test.
- Frontend baseline: `npm test` **22/22 đạt**, `npm run lint` và `npm run build` đạt.
- Renderer phải phân tích được mọi bản nguồn, kiểm tra mọi file code tham chiếu tồn tại, và tạo đủ SVG / PNG. Kết quả kích thước ảnh ở `render-metrics.json`.
- `node docs/diagrams/tools/verify.mjs`: **16 hình / 9 loại**, **32 ảnh chính**, **160 thuộc tính ở các ERD phân nhóm** và **933 trường ở bản tổng thể** đã đối chiếu tên trường với schema Mongoose thực tế. Công cụ này kiểm tra cấu trúc, không tự xác nhận mọi quy tắc nghiệp vụ.
- Kiểm tra ảnh xuất: tiếng Việt, nhãn, mũi tên, bố cục và khả năng đọc. Không dùng kết quả build để thay thế việc đối chiếu nghiệp vụ.
- Không phát hành / push / tạo PR hoặc tự merge trong công việc tài liệu này.
- ERD tổng: đủ **58 model/collection, 933 trường, 206 ref và 10 quan hệ logic**, không còn trường ObjectId tham chiếu chưa được phân loại. XML draw.io có đủ **58 bảng và 216 cạnh**; tên trường / đích ref khớp schema hiện tại.
- Bản HTML tổng đã kiểm tra logic bằng DOM giả lập: hiển thị đủ model / trường / cạnh, tìm kiếm, chọn bảng, làm rõ cạnh, phóng to bằng nút và đặt lại toàn bộ. Công cụ xem tự động không mở được URL `file:` nên chưa kiểm tra thao tác kéo / cuộn trên trình duyệt thật trong lượt này.
