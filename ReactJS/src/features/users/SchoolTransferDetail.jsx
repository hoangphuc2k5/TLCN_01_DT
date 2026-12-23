import { Alert, Button, Descriptions, Modal, Space, Table } from 'antd';
import { educationLevelLabel } from '../../utils/education-levels';
import { actionLabels } from './SchoolTransferDecision';
import { idOf, sourceEducationLevel, targetEducationLevel, transferStatus } from './school-transfer-options';

const formatDate = date => date ? new Date(date).toLocaleDateString('vi-VN') : '—';
const referenceLabel = value => value?.name || String(idOf(value) || '—');
const historyLabels = {
  CREATE: 'Tạo hồ sơ', SUBMIT: 'Gửi hồ sơ', START: 'Bắt đầu xử lý', APPROVE: 'Duyệt chuyển đi',
  ACCEPT: 'Tiếp nhận', REJECT: 'Từ chối', CANCEL: 'Hủy', ASSIGN: 'Phân lớp',
};

export default function SchoolTransferDetail({ detail, error, loading, actions, onClose, onDecide }) {
  const summary = detail && [
    ['Học sinh', detail.studentName],
    ['Mã học sinh', detail.handover?.code],
    ['Ngày sinh', formatDate(detail.handover?.dateOfBirth)],
    ['Trạng thái', transferStatus(detail).label],
    ['Người gửi', referenceLabel(detail.createdBy)],
    ['Người phê duyệt', referenceLabel(detail.approvedBy)],
    ['Trường đi', detail.fromSchoolId?.name],
    ['Lớp đi', detail.fromClassId?.name],
    ['Cấp học nguồn', educationLevelLabel(sourceEducationLevel(detail))],
    ['Khối nguồn', detail.gradeLevel],
    ['Trường tiếp nhận', detail.toSchoolId?.name],
    ...(detail.requestedEducationLevel && detail.requestedEducationLevel !== targetEducationLevel(detail)
      ? [['Cấp học dự kiến', educationLevelLabel(detail.requestedEducationLevel)]]
      : []),
    ['Cấp học tiếp nhận', educationLevelLabel(targetEducationLevel(detail))],
    ['Khối tiếp nhận', detail.toGradeLevel],
    ['Năm học tiếp nhận', detail.toAcademicYearId?.name],
    ['Lớp tiếp nhận', detail.toClassId?.name || (detail.status === 'ACCEPTED' && !detail.placementClosedAt ? 'Chưa phân lớp' : undefined)],
    ['Ngày dự kiến chuyển', formatDate(detail.requestedDate)],
    ['Lý do chuyển trường', detail.reason],
  ].map(([label, children]) => ({ key: label, label, children: children || '—' }));

  return <Modal open title="Hồ sơ chuyển trường" onCancel={onClose} width={850} loading={loading}
    footer={detail ? <Space wrap>{actions.map(action => <Button key={action} type={action === 'accept' ? 'primary' : 'default'}
      danger={action === 'reject'} onClick={() => onDecide(action)}>{actionLabels[action]}</Button>)}</Space> : null}>
    {error && <Alert type="error" showIcon role="alert" message={error} />}
    {detail && <>
      <Descriptions size="small" column={{ xs: 1, sm: 2 }} items={summary} />
      <h3>Lịch sử xử lý</h3>
      <Table rowKey={row => row._id || `${row.action}-${row.at}`} size="small" dataSource={detail.history || []}
        scroll={{ x: 530 }} pagination={{ pageSize: 10, hideOnSinglePage: true }} columns={[
          { title: 'Thời gian', render: (_, row) => row.at ? new Date(row.at).toLocaleString('vi-VN') : '—' },
          { title: 'Thao tác', render: (_, row) => historyLabels[row.action] || row.action },
          { title: 'Người thực hiện', render: (_, row) => referenceLabel(row.actorId) },
          { title: 'Ghi chú', render: (_, row) => row.note || '—' },
        ]} />
      {detail.handover && <>
        {detail.handover.schoolHistory?.length > 0 && <>
          <h3>Lịch sử chuyển trường trước đó</h3>
          <Table rowKey="_id" size="small" dataSource={detail.handover.schoolHistory} scroll={{ x: 600 }}
            pagination={{ pageSize: 10, hideOnSinglePage: true }} columns={[
              { title: 'Ngày tiếp nhận', render: (_, row) => formatDate(row.completedAt) },
              { title: 'Trường đi', render: (_, row) => row.fromSchoolName || referenceLabel(row.fromSchoolId) },
              { title: 'Trường đến', render: (_, row) => row.toSchoolName || referenceLabel(row.toSchoolId) },
              { title: 'Cấp học nguồn', render: (_, row) => educationLevelLabel(sourceEducationLevel(row)) },
              { title: 'Cấp học tiếp nhận', render: (_, row) => educationLevelLabel(targetEducationLevel(row)) },
              { title: 'Khối tiếp nhận', render: (_, row) => row.toGradeLevel || '—' },
            ]} />
        </>}
        <h3>Lịch sử lớp học</h3>
        <Table rowKey={row => row._id || `${row.effectiveAt}-${row.toClassId}`} size="small"
          dataSource={detail.handover.classHistory || []} scroll={{ x: 530 }}
          pagination={{ pageSize: 10, hideOnSinglePage: true }} columns={[
            { title: 'Ngày hiệu lực', render: (_, row) => formatDate(row.effectiveAt) },
            { title: 'Năm học', dataIndex: 'academicYearName' },
            { title: 'Lớp cũ', dataIndex: 'fromClassName' },
            { title: 'Lớp mới', dataIndex: 'toClassName' },
          ]} />
        <h3>Điểm bàn giao</h3>
        <Table rowKey="_id" size="small" dataSource={detail.handover.grades || []} scroll={{ x: 640 }}
          pagination={{ pageSize: 10, hideOnSinglePage: true }} columns={[
            { title: 'Năm học', render: (_, row) => row.academicYearId?.name },
            { title: 'Lớp', render: (_, row) => row.classId?.name },
            { title: 'Môn', render: (_, row) => row.subjectId?.name },
            { title: 'Học kỳ', dataIndex: 'semester' },
            { title: 'Trung bình', dataIndex: 'average' },
            { title: 'Điểm', render: (_, row) => (row.scores || []).map(score => `${score.type}: ${score.score}`).join(', ') },
          ]} />
      </>}
    </>}
  </Modal>;
}
