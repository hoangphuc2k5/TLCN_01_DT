import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getAttendanceChartLayout } from '../../src/features/dashboard/attendance-chart.js';
import { getPageMetadata } from '../../src/constants/page-metadata.js';

test('attendance grid labels use the same linear scale as plotted values', () => {
  const chart = getAttendanceChartLayout([
    { date: '2026-12-01', total: 100, present: 95, late: 0 },
    { date: '2026-12-02', total: 100, present: 98, late: 2 },
  ], 320);
  assert.deepEqual(chart.grid.map(tick => tick.value), [100, 97.5, 95, 92.5, 90]);
  assert.equal(chart.points[0].y, chart.grid[2].y);
  assert.equal(chart.points[1].y, chart.grid[0].y);
  assert.ok(chart.grid.every((tick, index) => !index || tick.value < chart.grid[index - 1].value));
});

test('empty and single-day charts stay within bounds', () => {
  assert.equal(getAttendanceChartLayout([], 320), null);
  const chart = getAttendanceChartLayout([{ date: '2026-12-01', total: 0, present: 0, late: 0 }], 320);
  assert.equal(chart.points[0].value, 0);
  assert.equal(chart.points[0].y, chart.bottom);
  assert.equal(chart.points[0].x, (chart.left + chart.right) / 2);
});

test('exam page uses its local heading', () => {
  assert.equal(getPageMetadata('/exams'), null);
  assert.deepEqual(getPageMetadata('/fees'), { title: 'Học phí' });
});
