# Rà soát báo cáo và hồ sơ bàn giao

Ngày rà 30/12/2026. Nguồn đã đọc: `289_23110287_23110358_BaoCao.docx`, báo cáo EduMoet nhóm cung cấp trên Desktop. SHA-256 bản nguồn: `30562b05dd3df2320a98615d7cf96d376c9d37a0cd8f10f3ec50b60f6b81ae9c`.

## Tài liệu tham khảo

Rà phần văn bản OOXML cho thấy 38 mục tham khảo, trong đó 20 mục thuộc nhóm tài liệu nước ngoài `[19]–[38]`. Có đủ mã dẫn `[1]–[38]` ngoài danh mục; không tìm thấy mã dẫn đơn bị thiếu định nghĩa hoặc mục không được dẫn bằng dạng `[n]`. Đây là kiểm tra cấu trúc, không tự chứng minh nội dung mỗi câu được nguồn hỗ trợ hay định dạng trang đã đúng.

Các nguồn kỹ thuật chính thức có trong danh mục gồm [React Quick Start](https://react.dev/learn), [Express Error Handling](https://expressjs.com/en/guide/error-handling/), [Mongoose Transactions](https://mongoosejs.com/docs/transactions.html), [Docker Compose](https://docs.docker.com/compose/) và [RFC 7519](https://www.rfc-editor.org/rfc/rfc7519). Các URL này truy cập được khi rà. React/Mongoose/Express hiện hiển thị tài liệu phiên bản mới, nên khi mô tả API cần đối chiếu phiên bản thực tế trong lockfile dự án. Chưa xác minh toàn bộ 38 URL hoặc mọi câu trích dẫn.

Không cần thêm tài liệu chỉ để đủ số lượng. Khi sửa nội dung cần giữ chuẩn dẫn, mô tả phần đã vận dụng và ghi ngày truy cập thật. Không tự sửa toàn bộ DOCX gốc khi chưa chốt lại bố cục và trang.

## Nội dung cần đồng bộ khi chốt phiên bản

| Nội dung | Phát hiện | Cách xử lý |
| --- | --- | --- |
| Kiểm thử/CI | Báo cáo chứa mốc lịch sử `07448acf` và `be4d33f`, bộ test nhỏ hơn mốc `3679163`. | Giữ rõ các mốc lịch sử; thêm hoặc thay mục kết quả hiện hành bằng [Test Plan](test-plan.md) và [sổ CI/CD](../deployment/ci-cd-evidence.md) nếu bản nộp chọn `3679163`. |
| UAT | Báo cáo ghi SUS 85,00 và tỷ lệ tự báo 29/30, phù hợp workbook. Chưa có lượt sau cải tiến. | Giữ nhãn tự báo; chưa điền điểm lượt sau. Dùng [phiếu thu thập](uat-session.html) và [biên bản](user-evaluation-retest-template.md). |
| AS-IS | Báo cáo đã giới hạn sơ đồ ở công cụ/kênh người tham gia khai báo, không khẳng định trình tự phê duyệt. | Giữ giới hạn này; dùng [luồng sản phẩm](school-workflows.md) cho phần to-be/đặc tả, không chuyển thành trình tự nội bộ trường đã xác nhận. |
| Ngày khảo sát | Workbook UAT không có timestamp từng dòng. | Mốc 01–10/12 là khoảng nhóm đề nghị ước lượng, chưa kiểm chứng. Không dùng nó để chứng minh quan hệ nhân quả với commit hoặc ngày nghiệm thu. |
| Đơn vị khảo sát | Dữ liệu có 10 chuỗi tên thô nhưng 9 tên khi bỏ khoảng trắng đầu/cuối. | Dùng số đã chuẩn hóa, ghi là tên đơn vị tự khai; chưa xác minh định danh. Sửa số 10 cũ nếu báo cáo dùng cùng cách đếm. |
| Trùng lặp | Phụ lục I ghi chưa có báo cáo chính thức. | Chưa có tỷ lệ để ghi vào rubric. Cần chạy bản luận văn cuối trên hệ thống trường cho phép. |

## Chốt báo cáo trùng lặp

Đã bổ sung [so sánh văn bản với ba mẫu cục bộ](assistant-acceptance-review.md#rà-văn-bản-với-mẫu-cục-bộ). Phép so xác định các chuỗi nguyên văn với mẫu; chưa có kho đối chiếu luận văn/bài báo bên ngoài và không đưa ra tỷ lệ chính thức.

1. Khóa bản DOCX/PDF cuối cùng và lưu SHA-256 để xác định đúng tài liệu được đo.
2. Dùng hệ thống kiểm tra được Khoa/GVHD chấp nhận. Lưu ngày chạy, tên công cụ, quy tắc loại trừ và bản báo cáo đầy đủ trong kho nhóm.
3. Rà từng đoạn trùng, kiểm tra trích dẫn và sửa diễn đạt khi cần; chạy lại nếu sửa bản nộp.
4. Ghi tỷ lệ và quy tắc loại trừ đúng kết quả cuối; gắn báo cáo vào Phụ lục I. Công cụ so trùng nội bộ hay tìm kiếm web không thay cho báo cáo này.

## Quyền đọc repository

GitHub REST API cho `hoangphuc2k5/TLCN_01_DT` trả `visibility: public`, `private: false` khi kiểm tra ngày 30/12/2026. Người chấm có thể đọc mã đã push tại [repository](https://github.com/hoangphuc2k5/TLCN_01_DT) mà không cần lời mời. Nhánh hồ sơ local chưa push nên chưa có trên đó. Trạng thái công khai này không cấp quyền vào Vercel preview hay artifact riêng. Nếu đổi repo sang riêng, chủ repo cần username/email đúng của GVHD/người chấm để mời đọc và xác nhận người nhận đã chấp nhận.

## Trạng thái có thể bàn giao

Các tài liệu kỹ thuật, phân tích khảo sát, luồng sản phẩm và bộ thu thập UAT đã được chuẩn bị. Lượt UAT thật sau cải tiến, kết quả kiểm tra trùng lặp chính thức và xác nhận quyền truy cập của người chấm còn phụ thuộc người dùng/công cụ/tài khoản thực. Giấy tờ ký được nhóm loại khỏi đợt xử lý này; điều đó không thay đổi danh mục rubric.

Phiếu HTML được kiểm tra bằng Chromium headless ở màn hình desktop và 360 px: chặn xuất khi chưa có dữ liệu, chặn mã người trùng, tính SUS 50 khi cả 10 câu chọn 3 và 100 cho lựa chọn tối đa hợp lệ, xuất đúng cờ không hoàn thành/cần hỗ trợ. Kiểm tra dùng dữ liệu tổng hợp tạm trong phiên trình duyệt, không đưa vào kết quả UAT. Script khảo sát đã chạy trên hai workbook thật và kết quả lưu ở [survey-metrics.json](survey-metrics.json). Liên kết nội bộ trong bộ hồ sơ đã được kiểm tra tồn tại.

Kiểm chứng local đợt hoàn thiện này dùng Node.js 22.24.0, MongoDB 7.0.14 tạm cho backend: 623/623 test backend và 49/49 frontend pass, không skip. Vite production build và ngân sách JavaScript đạt (29.240 byte entry, 497.063 byte entry cộng modulepreload). Các số này là kiểm tra kỹ thuật tại máy, không phải UAT hoặc kết quả CI mới cho nhánh tài liệu chưa push.
