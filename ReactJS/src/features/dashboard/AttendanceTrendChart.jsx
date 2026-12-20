import { useEffect, useRef, useState } from 'react';
import { getAttendanceChartLayout } from './attendance-chart';

const percentFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const formatDate = date => new Date(`${date}T00:00:00`).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });

export default function AttendanceTrendChart({ trend }) {
  const container = useRef(null);
  const [width, setWidth] = useState(600);

  useEffect(() => {
    const element = container.current;
    if (!element) return undefined;
    const measure = () => setWidth(element.clientWidth || 600);
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const layout = getAttendanceChartLayout(trend, width);
  if (!layout) return null;
  const { left, right, bottom, points, grid, height } = layout;
  return (
    <div className="dashboard-trend" ref={container}>
      <svg className="dashboard-attendance-chart" viewBox={`0 0 ${layout.width} ${height}`} role="img" aria-label="Biểu đồ tỷ lệ chuyên cần theo ngày">
        {grid.map(({ value, y }) => <g key={value}><line x1={left} y1={y} x2={right} y2={y} /><text x={left - 6} y={y + 4} textAnchor="end">{percentFormat.format(value)}%</text></g>)}
        <polyline points={points.map(point => `${point.x},${point.y}`).join(' ')} />
        {points.map(point => <g key={point.date}><circle cx={point.x} cy={point.y} r="4" />{point.showDate && <text className="dashboard-chart-date" x={point.x} y={bottom + 24} textAnchor="middle">{formatDate(point.date)}</text>}</g>)}
      </svg>
      <details className="dashboard-trend-data">
        <summary>Xem số liệu chuyên cần theo ngày</summary>
        <dl>{points.map(point => <div key={point.date}><dt>{formatDate(point.date)}</dt><dd>{percentFormat.format(point.value)}%</dd></div>)}</dl>
      </details>
    </div>
  );
}
