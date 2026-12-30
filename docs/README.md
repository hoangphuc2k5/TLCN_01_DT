# Tài liệu dự án

- `architecture/`: kiến trúc và quy ước tổ chức mã nguồn.
- `deployment/`: CI/CD, backup, file storage, job queue và cấu hình tích hợp.
- [`diagrams/`](diagrams/README.md): bộ sơ đồ báo cáo, ảnh SVG/PNG, bản nguồn và đối chiếu với code.
- `features/`: đặc tả và ghi chú theo chức năng nghiệp vụ.
- `planning/`: kế hoạch triển khai và lịch sử tiến độ.
- `quality/`: QA, review, regression và checklist sẵn sàng demo.

## Hồ sơ minh chứng kiểm thử và triển khai

- [Test Plan và bộ ca kiểm thử](quality/test-plan.md)
- [Danh sách lỗi và trạng thái kiểm tra lại](quality/defect-register.md)
- [Báo cáo phân tích mã và quét secret](quality/static-analysis-and-secret-scan.md)
- [Lịch sử CI/CD và Vercel preview](deployment/ci-cd-evidence.md)
- [Kết quả khảo sát sử dụng EduMoet](quality/user-evaluation-2026-12.md)
- [Khảo sát thực trạng tại đơn vị giáo dục](quality/school-context-survey.md)
- [Mẫu lượt UAT sau cải tiến](quality/user-evaluation-retest-template.md)
- [Trạng thái 12 hồ sơ rubric](quality/rubric-evidence-status.md)
- [Luồng nghiệp vụ chính và truy vết test](quality/school-workflows.md)
- [Phiếu ghi nhận UAT chạy tại máy](quality/uat-session.html)
- [Rà soát báo cáo và chốt hồ sơ](quality/final-report-review.md)
- [Lượt kiểm tra kỹ thuật do trợ lý và so mẫu cục bộ](quality/assistant-acceptance-review.md)

Tài liệu mới cần được đặt theo mục đích sử dụng thay vì theo thời điểm tạo.

Xem [cấu trúc repository](architecture/project-structure.md) để biết trách nhiệm của từng thư mục.

Đợt khắc phục báo cáo: [kết quả kiểm chứng](quality/report-remediation.md) và [số liệu có metadata phiên bản](quality/report-remediation-validation.json).
