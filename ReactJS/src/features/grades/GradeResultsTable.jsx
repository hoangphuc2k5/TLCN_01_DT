import { Table, Typography } from 'antd';
import GradeClassificationTag from './GradeClassificationTag';
import GradeScoreDetails from './GradeScoreDetails';
import { GRADE_COLUMNS, createGridRow, scoreNumber } from './grade-grid';

const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

export default function GradeResultsTable({ rows, studentView = false, yearNames, loading }) {
  const data = rows.map(grade => ({ ...grade, grid: createGridRow(grade.studentId || {}, grade) }));
  const identityColumns = studentView ? [{
    title: 'Môn học', key: 'subject', width: 170, render: (_, row) => {
      const year = yearNames.get(String(row.academicYearId?._id ?? row.academicYearId));
      const context = [row.classId?.name, year].filter(Boolean).join(' · ');
      return <>
        <Typography.Text strong>{row.subjectId?.name || '—'}</Typography.Text>
        {context && <Typography.Text type="secondary" style={{ display: 'block', fontSize: 12 }}>{context}</Typography.Text>}
        <GradeScoreDetails row={row.grid} />
      </>;
    },
  }] : [
    { title: 'Học sinh', key: 'student', render: (_, row) => <><span>{row.studentId?.name || '—'}</span><GradeScoreDetails row={row.grid} /></> },
    { title: 'Lớp', key: 'class', render: (_, row) => row.classId?.name },
    { title: 'Môn', key: 'subject', render: (_, row) => row.subjectId?.name },
  ];
  const columns = [
    ...identityColumns,
    { title: studentView ? 'Học kỳ' : 'HK', dataIndex: 'semester' },
    ...GRADE_COLUMNS.map(column => ({
      title: column.label, key: column.key, render: (_, row) => {
        const score = scoreNumber(row.grid.values[column.key]);
        return Number.isFinite(score) ? numberFormat.format(score) : '—';
      },
    })),
    { title: studentView ? 'Điểm TB' : 'ĐTB', dataIndex: 'average', render: value => value == null ? '—' : numberFormat.format(value) },
    { title: 'Xếp loại', dataIndex: 'classification', render: value => <GradeClassificationTag classification={value} /> },
  ];
  return <Table rowKey="_id" loading={loading} dataSource={data} columns={columns}
    scroll={{ x: studentView ? 945 : 1450 }}
    locale={studentView ? { emptyText: 'Chưa có điểm trong kỳ đã chọn' } : undefined} />;
}
