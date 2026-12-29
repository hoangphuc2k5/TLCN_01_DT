import { Space, Table, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { getAttendanceStatusInfo } from './attendance-status';

const AttendanceHistoryTable = ({ rows, loading }) => (
  <>
      <Space style={{ marginBottom: 8 }}>
        <strong>Lịch sử điểm danh</strong>
      </Space>
      <Table
        rowKey="_id"
        loading={loading}
        dataSource={rows}
        pagination={{ pageSize: 10, showSizeChanger: false }}
        locale={{ emptyText: 'Chưa có lịch sử điểm danh.' }}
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
        ]}
        expandable={{
          expandedRowRender: (r) => {
            const records = r.records || [];
            return records.length ? (
              <Table
                size="small"
                pagination={false}
                rowKey={(x) => x.studentId?._id || x.studentId}
                dataSource={records}
                columns={[
                  { title: 'Học sinh', render: (_, x) => x.studentId?.name || x.studentId },
                  {
                    title: 'Trạng thái',
                    render: (_, x) => {
                      const status = getAttendanceStatusInfo(x.status);
                      return <Tag color={status.color}>{status.label}</Tag>;
                    },
                  },
                  { title: 'Ghi chú', render: (_, x) => x.note?.trim() || '—' },
                ]}
              />
            ) : <Typography.Text type="secondary">Buổi này chưa có dữ liệu điểm danh.</Typography.Text>;
          },
        }}
      />
  </>
);

export default AttendanceHistoryTable;
