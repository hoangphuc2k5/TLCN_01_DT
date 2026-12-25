import { Space, Table, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { getAttendanceNoteRows, summarizeAttendanceRecords } from './attendance-history';

const AttendanceHistoryTable = ({ rows }) => (
  <>
      <Space style={{ marginBottom: 8 }}>
        <strong>Lịch sử điểm danh</strong>
      </Space>
      <Table
        rowKey="_id"
        dataSource={rows}
        scroll={{ x: 'max-content' }}
        columns={[
          {
            title: 'Ngày',
            dataIndex: 'date',
            render: (v) => dayjs(v).format('DD/MM/YYYY'),
          },
          { title: 'Tiết', dataIndex: 'period' },
          { title: 'Lớp', render: (_, r) => r.classId?.name },
          { title: 'Môn', render: (_, r) => r.subjectId?.name || '—' },
          { title: 'GV', render: (_, r) => r.teacherId?.name },
          {
            title: 'Trạng thái điểm danh',
            render: (_, r) => {
              const status = summarizeAttendanceRecords(r.records);
              return <Tag color={status.color}>{status.label}</Tag>;
            },
          },
        ]}
        expandable={{
          expandedRowRender: (r) => (
            getAttendanceNoteRows(r.records).length ? (
              <Table
                size="small"
                pagination={false}
                rowKey={(x) => x.studentId?._id || x.studentId}
                dataSource={getAttendanceNoteRows(r.records)}
                columns={[
                  { title: 'Học sinh', render: (_, x) => x.studentId?.name || x.studentId },
                  { title: 'Ghi chú', dataIndex: 'note' },
                ]}
              />
            ) : <Typography.Text type="secondary">Buổi này không có ghi chú.</Typography.Text>
          ),
        }}
      />
  </>
);

export default AttendanceHistoryTable;
