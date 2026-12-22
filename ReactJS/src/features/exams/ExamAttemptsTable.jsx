import { memo, useMemo } from 'react';
import { Button, Space, Table } from 'antd';
import { gradeTargetLabel } from '../../components/GradeTargetField';

const scoreTenFormatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

const ExamAttemptsTable = ({ attempts, loading, canGrade, onGradeAttempt, canSync, onSyncAttempt }) => {
  const columns = useMemo(() => [
    { title: 'Đề', render: (_, attempt) => attempt.examId?.title || '—' },
    { title: 'Học sinh', render: (_, attempt) => attempt.studentId?.name || '—' },
    {
      title: 'Điểm',
      render: (_, attempt) => (
        attempt.pendingManualGrading
          ? 'Chờ chấm tự luận'
          : attempt.score == null
            ? 'Chưa công bố'
            : `${attempt.score}/${attempt.maxScore}${attempt.scoreOutOfTen != null ? ` · ${scoreTenFormatter.format(attempt.scoreOutOfTen)}/10` : ''}`
      ),
    },
    { title: 'Trạng thái', dataIndex: 'status' },
    ...(canSync ? [{ title: 'Sổ điểm', render: (_, attempt) => !attempt.examId?.gradeTarget ? 'Không ghi tự động' : <Space direction="vertical"><span>{gradeTargetLabel(attempt.examId.gradeTarget)} · HK{attempt.examId.gradeTarget.semester}</span><span style={attempt.gradeSyncStatus === 'FAILED' ? { color: '#b42318' } : undefined}>{attempt.gradeSyncStatus === 'SYNCED' ? 'Đã ghi (lượt cuối hoàn tất)' : attempt.gradeSyncStatus === 'FAILED' ? attempt.gradeSyncError : 'Chờ kết quả hoàn tất / công bố'}</span>{!attempt.pendingManualGrading && ['SUBMITTED', 'GRADED'].includes(attempt.status) && attempt.examId.showResults && <Button size="small" onClick={() => onSyncAttempt(attempt)}>{attempt.gradeSyncStatus === 'FAILED' ? 'Thử ghi lại' : 'Ghi vào sổ điểm'}</Button>}</Space> }] : []),
    {
      title: 'Thao tác',
      render: (_, attempt) => canGrade && (attempt.pendingManualGrading > 0 || attempt.status === 'GRADED')
        ? <Button size="small" onClick={() => onGradeAttempt(attempt)}>{attempt.status === 'GRADED' ? 'Xem / sửa điểm' : 'Chấm tự luận'}</Button>
        : null,
    },
  ], [canGrade, onGradeAttempt, canSync, onSyncAttempt]);

  return (
    <Table
      rowKey="_id"
      loading={loading}
      dataSource={attempts}
      columns={columns}
      pagination={{ pageSize: 10 }}
      scroll={{ x: 'max-content' }}
      locale={{ emptyText: 'Chưa có bài làm nào.' }}
    />
  );
};

export default memo(ExamAttemptsTable);
