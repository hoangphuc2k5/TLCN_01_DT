# Trạng thái hồ sơ minh chứng theo rubric

**Đối chiếu theo danh mục 12 hồ sơ trong Rubric Đồ án môn học CNPM v2 · Cập nhật 30/12/2026**

| STT | Hồ sơ rubric | Hiện có | Còn cần chốt | Phụ trách |
| ---: | --- | --- | --- | --- |
| 1 | Phiếu đăng ký của giảng viên/sinh viên và phân công thành viên | Chưa có bản ký trong repo | Xin bản chính thức và phân công đúng thực tế | Nhóm/GVHD/Bộ môn |
| 2 | Sổ theo dõi tiến độ hằng tuần có xác nhận GVHD | Có một số báo cáo tuần trong repo | Gom đủ tuần và xin xác nhận GVHD | Nhóm/GVHD |
| 3 | Cam kết sản phẩm cuối cùng và bộ metric có chữ ký | Có ghi chú kế hoạch/rubric trong repo, chưa có bản ký xác nhận | Xin bản đã thống nhất; không ký lùi ngày | Nhóm/GVHD/Bộ môn |
| 4 | Repository, lịch sử commit và quyền hội đồng | API GitHub xác nhận repo công khai ngày 30/12; mã đã push đọc được không cần lời mời | Nhánh hồ sơ hiện chưa push; preview Vercel có quyền riêng | Nhóm |
| 5 | AI Usage Log hoặc cam kết không dùng AI | Có [AI Usage Log](ai-usage-log.md) | Thành viên rà lại tính đúng của từng mục và liên kết commit | Nhóm |
| 6 | SRS/SDD và sơ đồ thiết kế | Có sơ đồ, ánh xạ 10 khối, nguồn quy định và [5 luồng sản phẩm kèm AC/test](school-workflows.md) | Luồng sản phẩm chưa thay xác nhận as-is của trường; đặc tả chưa bao phủ mọi module/NFR đã thống nhất | Nhóm/GVHD/đơn vị khảo sát |
| 7 | Phân tích tĩnh, secret scan, coding convention | Có [báo cáo](static-analysis-and-secret-scan.md) và [coding convention](../engineering/code-quality.md) | Nếu cần khẳng định 0 Blocker/Critical theo rubric, bổ sung công cụ/báo cáo phân loại tương ứng | Nhóm |
| 8 | Test Plan, test case, test code, coverage và defect | Có [Test Plan](test-plan.md), mã test, [defect register](defect-register.md) và báo cáo coverage ở các mốc đã ghi | Chốt coverage mô-đun cốt lõi và tỷ lệ tự động hóa trên danh mục có mẫu số tại SHA nộp; rà backlog lỗi hiện tại | Nhóm |
| 9 | Pipeline, lịch sử triển khai và môi trường | Có [bằng chứng CI/CD](../deployment/ci-cd-evidence.md), link preview và health/smoke checks | Cửa sổ đã kiểm tra là 5/7 CI pass và 4 deploy; bổ sung lượt chạy toàn kỳ, rollback và giám sát/cảnh báo nếu có | Nhóm |
| 10 | Thực nghiệm người dùng và cải tiến theo phản hồi | Có 30 phản hồi đầu, SUS 85,0, roster ẩn danh; đã tìm các commit sau đó có chủ đề gần nhưng chưa có truy vết trực tiếp | Chọn thay đổi thật, nối với góp ý bằng issue/biên bản nếu có, rồi dùng [mẫu retest](user-evaluation-retest-template.md) đo lại với người dùng mục tiêu | Nhóm/người dùng mục tiêu |
| 11 | Báo cáo trùng lặp và tài liệu tham khảo | Đã tìm/đọc DOCX EduMoet trên Desktop; [rà 38 tham khảo, 20 nguồn ngoại ngữ](final-report-review.md) | Phụ lục I ghi chưa có báo cáo trùng lặp chính thức; cần kết quả từ hệ thống trường chấp nhận | Nhóm |
| 12 | Minh chứng kết quả nổi bật | Chưa có minh chứng được nộp trong repo | Chỉ bổ sung giải thưởng/bài báo/xác nhận đơn vị nếu nhóm thực sự có; nếu không, không khai kết quả nổi bật | Nhóm |

## Phần đã chuẩn bị trong repository

- [Test Plan](test-plan.md), [defect register](defect-register.md), [static analysis và secret scan](static-analysis-and-secret-scan.md), [CI/CD evidence](../deployment/ci-cd-evidence.md).
- [Khảo sát thực trạng](school-context-survey.md), [UAT đầu](user-evaluation-2026-12.md), [roster ẩn danh](user-evaluation-participants.csv) và [mẫu retest](user-evaluation-retest-template.md).
- Đây là bản tổng hợp kỹ thuật. Phiếu có chữ ký, xác nhận nghiệp vụ của trường, lượt retest thật và quyền repository do nhóm/GVHD/đơn vị thực hiện.
