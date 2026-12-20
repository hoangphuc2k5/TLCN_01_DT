const clampPercent = value => Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));

export function getAttendanceChartLayout(trend, width) {
  if (!trend.length) return null;

  const chartWidth = Math.max(220, Math.min(720, width));
  const height = 226;
  const left = 55;
  const right = chartWidth - 23;
  const top = 14;
  const bottom = 191;
  const values = trend.map(entry => clampPercent(entry.total ? ((entry.present + entry.late) / entry.total) * 100 : 0));
  const floor = Math.max(0, Math.floor(Math.min(...values) / 5) * 5 - 5);
  const ceiling = Math.min(100, Math.max(95, Math.ceil(Math.max(...values) / 5) * 5));
  const grid = Array.from({ length: 5 }, (_, index) => ({
    value: ceiling - ((ceiling - floor) * index) / 4,
    y: top + ((bottom - top) * index) / 4,
  }));
  const points = values.map((value, index) => ({
    x: trend.length === 1 ? (left + right) / 2 : left + (index * (right - left)) / (trend.length - 1),
    y: bottom - ((value - floor) / (ceiling - floor)) * (bottom - top),
    value,
    date: trend[index].date,
    showDate: chartWidth >= 430 || index === 0 || index === trend.length - 1 || (index % 2 === 0 && index < trend.length - 2),
  }));

  return { width: chartWidth, height, left, right, bottom, grid, points };
}
