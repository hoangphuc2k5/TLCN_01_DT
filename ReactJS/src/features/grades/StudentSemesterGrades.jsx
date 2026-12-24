import { Card, Typography } from 'antd';
import { conductRatingLabels } from '../conduct/conduct-ratings';
import GradeClassificationTag from './GradeClassificationTag';
import GradeResultsTable from './GradeResultsTable';
import { summarizeGradeAverages } from './grade-summary';

const formatScore = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

export default function StudentSemesterGrades({ yearName, semester, grades, conduct, conductUnavailable }) {
  const { average, classification } = summarizeGradeAverages(grades.map(row => row.average));
  const conductLabel = conductUnavailable ? 'Chưa tải được' : conductRatingLabels[conduct?.rating] || 'Chưa có';

  return <section aria-label={`Học kỳ ${semester} · ${yearName}`}>
    <Card size="small" title={<Typography.Title level={3} className="student-grade-heading">Học kỳ {semester}</Typography.Title>}>
      <GradeResultsTable rows={grades} studentView />
      <dl className="student-grade-summary" aria-label="Tổng kết học kỳ">
        <div>
          <dt>Điểm TB học kỳ</dt>
          <dd>{average == null ? '—' : formatScore.format(average)}</dd>
        </div>
        <div>
          <dt>Hạnh kiểm</dt>
          <dd>{conductLabel}</dd>
        </div>
        <div>
          <dt>Xếp loại học lực</dt>
          <dd><GradeClassificationTag classification={classification} /></dd>
        </div>
      </dl>
    </Card>
  </section>;
}
