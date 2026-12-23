import { GRADE_COLUMNS, otherScores } from './grade-grid';

const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
export default function GradeScoreDetails({ row }) {
  const scores = otherScores(row);
  if (!scores.length) return null;
  return <details className="grade-score-details">
    <summary>Xem thêm {scores.length} điểm</summary>
    <ul>{scores.map((score, index) => {
      const column = GRADE_COLUMNS.find(item => item.type === score.type);
      const label = score.type === 'ORAL' ? `Miệng${score.oralSlot ? ` ${score.oralSlot}` : ''}` : column?.label || score.type;
      return <li key={score._id || index}>
        <span>{label}: <strong>{numberFormat.format(score.score)}</strong> · Hệ số {score.weight || column?.weight || 1}</span>
        {score.note && <small>{score.note}</small>}
      </li>;
    })}</ul>
  </details>;
}
