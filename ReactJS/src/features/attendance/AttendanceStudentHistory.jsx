import { Table, Tag } from 'antd';
import dayjs from 'dayjs';
import { getAttendanceStatusInfo } from './attendance-status';

const AttendanceStudentHistory = ({ rows, loading }) => {
  const records = rows.flatMap((session) => (session.records || []).map((record, index) => ({
    key: `${session._id}-${record.studentId?._id || record.studentId || index}`,
    date: session.date,
    period: session.period,
    className: session.classId?.name || '—',
    subjectName: session.subjectId?.name || '—',
    status: record.status,
    note: record.note,
  }))).sort((a, b) => dayjs(b.date).valueOf() - dayjs(a.date).valueOf());

  return (
    <section aria-label="Lịch sử chuyên cần cá nhân" style={{ marginTop: 24 }}>
      <h2 style={{ marginBottom: 12, fontSize: 18 }}>Lịch sử chuyên cần</h2>
      <Table
        rowKey="key"
        loading={loading}
        dataSource={records}
        pagination={{ pageSize: 10, showSizeChanger: false }}
        locale={{ emptyText: 'Chưa có dữ liệu điểm danh.' }}
        scroll={{ x: 'max-content' }}
        expandable={{ expandedRowRender: record => record.note?.trim() || 'Buổi này không có ghi chú.' }}
        columns={[
          { title: 'Ngày', dataIndex: 'date', render: value => dayjs(value).format('DD/MM/YYYY') },
          { title: 'Tiết', dataIndex: 'period' },
          { title: 'Lớp', dataIndex: 'className' },
          { title: 'Môn', dataIndex: 'subjectName' },
          {
            title: 'Trạng thái',
            dataIndex: 'status',
            render: value => {
              const status = getAttendanceStatusInfo(value);
              return <Tag color={status.color}>{status.label}</Tag>;
            },
          },
        ]}
      />
    </section>
  );
};

export default AttendanceStudentHistory;
