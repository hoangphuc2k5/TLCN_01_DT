import { Alert, Space, Table, Tag } from 'antd';

export default function TransferResult({ report, done = false }) {
  return <Space direction="vertical" size="middle" style={{ width: '100%' }}>
    <Alert showIcon
      type={report.failed ? 'warning' : 'success'}
      message={`${report.results.length} hồ sơ · ${report.succeeded} ${done ? 'đã xử lý' : 'hợp lệ'} · ${report.failed} ${done ? 'chưa xử lý' : 'không hợp lệ'}`}
      description={report.failed && !done ? 'Chỉ các hồ sơ hợp lệ được xử lý khi bạn xác nhận.' : undefined}
    />
    <Table size="small" rowKey={row => row.studentId || row._id} dataSource={report.results} scroll={{ x: 400 }}
      pagination={{ pageSize: 10, hideOnSinglePage: true }} columns={[
        { title: 'Học sinh', render: (_, row) => row.studentName || '—' },
        { title: 'Kết quả', render: (_, row) => <Tag color={row.ok ? 'success' : 'error'}>{done
          ? row.ok ? 'Thành công' : 'Thất bại'
          : row.ok ? 'Hợp lệ' : 'Không hợp lệ'}</Tag> },
        { title: 'Lý do', render: (_, row) => row.reason || '—' },
      ]}
    />
  </Space>;
}
