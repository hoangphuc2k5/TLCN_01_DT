import { Table, Typography } from 'antd';
import GradeClassificationTag from './GradeClassificationTag';
import GradeScoreDetails from './GradeScoreDetails';
import { GRADE_COLUMNS, createGridRow, scoreNumber } from './grade-grid';

const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

export default function GradeResultsTable({ rows, studentView = false }) {
  const data = rows.map(grade => ({ ...grade, grid: createGridRow(grade.studentId || {}, grade) }));
  const identityColumns = studentView ? [{
    title: 'Môn học', key: 'subject', width: 170, render: (_, row) => <>
      <Typography.Text strong>{row.subjectId?.name || '—'}</Typography.Text>
      {row.classId?.name && <Typography.Text type="secondary" style={{ display: 'block', fontSize: 12 }}>{row.classId.name}</Typography.Text>}
      <GradeScoreDetails row={row.grid} />
    </>,
  }] : [
    { title: 'Học sinh', key: 'student', render: (_, row) => <><span>{row.studentId?.name || '—'}</span><GradeScoreDetails row={row.grid} /></> },
    { title: 'Lớp', key: 'class', render: (_, row) => row.classId?.name },
    { title: 'Môn', key: 'subject', render: (_, row) => row.subjectId?.name },
  ];
  const columns = [
    ...identityColumns,
    ...(!studentView ? [{ title: 'HK', dataIndex: 'semester' }] : []),
    ...GRADE_COLUMNS.map(column => ({
      title: column.label, key: column.key, render: (_, row) => {
        const score = scoreNumber(row.grid.values[column.key]);
        return Number.isFinite(score) ? numberFormat.format(score) : '—';
      },
    })),
    { title: studentView ? 'Điểm TB' : 'ĐTB', dataIndex: 'average', render: value => value == null ? '—' : numberFormat.format(value) },
    { title: 'Xếp loại', dataIndex: 'classification', render: value => <GradeClassificationTag classification={value} /> },
  ];
  return <Table rowKey="_id" dataSource={data} columns={columns}
    scroll={{ x: studentView ? 845 : 1450 }} pagination={studentView ? false : undefined}
    locale={studentView ? { emptyText: 'Chưa có điểm môn học' } : undefined} />;
}
