import { memo, useMemo } from 'react';
import { Button, Space, Table, Tag } from 'antd';
import dayjs from 'dayjs';
import { gradeTargetLabel } from '../../components/GradeTargetField';

const dateLabel = value => value ? dayjs(value).format('DD/MM/YYYY HH:mm') : '—';
const statusLabel = exam => {
  if (exam.status === 'DRAFT') return 'Bản nháp';
  if (exam.status === 'CLOSED' || (exam.endAt && new Date(exam.endAt) <= new Date())) return 'Đã kết thúc';
  if (exam.startAt && new Date(exam.startAt) > new Date()) return 'Chưa tới giờ';
  return 'Đã mở';
};

const ExamListTable = ({ exams, loading, isStudent, canPublish, onStartExam, onPublishExam, onEditExam, onRoster, onUpdateState, onCorrectAnswers }) => {
  const columns = useMemo(() => [
    { title: 'Đề thi / Bài tập', dataIndex: 'title' },
    { title: 'Môn', render: (_, exam) => exam.subjectId?.name || '—' },
    { title: 'Lớp', render: (_, exam) => exam.classId?.name || '—' },
    { title: 'Cột điểm', render: (_, exam) => exam.gradeTarget ? gradeTargetLabel(exam.gradeTarget) + ' · HK' + exam.gradeTarget.semester : 'Không ghi tự động' },
    { title: 'Số câu', render: (_, exam) => (exam.questionCount ?? exam.questions?.length ?? 0) + ' câu' },
    { title: 'Lịch làm bài', render: (_, exam) => <Space direction="vertical" size={0}><span>Bắt đầu: {dateLabel(exam.startAt)}</span><span>Kết thúc: {dateLabel(exam.endAt)}</span>{exam.activityType !== 'HOMEWORK' && <span>{exam.durationMinutes || 45} phút/lượt</span>}</Space> },
    { title: 'Trạng thái', render: (_, exam) => <Tag color={statusLabel(exam) === 'Đã mở' ? 'green' : undefined}>{statusLabel(exam)}</Tag> },
    {
      title: 'Thao tác',
      render: (_, exam) => (
        <Space wrap>
          {isStudent && exam.status === 'PUBLISHED' && statusLabel(exam) === 'Đã mở' && <Button size="small" type="primary" onClick={() => onStartExam(exam._id)}>Làm bài</Button>}
          {canPublish && exam.status === 'DRAFT' && <>
            <Button size="small" onClick={() => onEditExam(exam)}>Xem / sửa đề</Button>
            <Button size="small" type="primary" onClick={() => onPublishExam(exam)}>Mở đề</Button>
          </>}
          {canPublish && exam.status !== 'DRAFT' && <>
            <Button size="small" onClick={() => onRoster(exam)}>Học sinh / Chấm bài</Button>
            <Button size="small" onClick={() => onCorrectAnswers(exam)}>Sửa đáp án / chấm lại</Button>
            {!exam.showResults && <Button size="small" onClick={() => onUpdateState(exam, { showResults: true })}>Công bố kết quả</Button>}
            {exam.status === 'PUBLISHED' && <Button size="small" onClick={() => onUpdateState(exam, { status: 'CLOSED' })}>Đóng đề</Button>}
          </>}
        </Space>
      ),
    },
  ], [isStudent, canPublish, onStartExam, onPublishExam, onEditExam, onRoster, onUpdateState, onCorrectAnswers]);

  return <Table rowKey="_id" loading={loading} dataSource={exams} columns={columns} pagination={{ pageSize: 10 }} scroll={{ x: 'max-content' }} locale={{ emptyText: 'Chưa có hoạt động nào.' }} />;
};
export default memo(ExamListTable);
