import { useRef, useState } from 'react';
import { Alert, Button, Form, Input, InputNumber, Modal, Popconfirm, Radio, Select, Space, Table, Tag, Typography, message } from 'antd';
import useTeachingScope from '../../hooks/useTeachingScope';
import ActivityFormSurface from '../../components/layout/ActivityFormSurface';
import GradeTargetField, { gradeTargetLabel } from '../../components/GradeTargetField';
import { homeworkSubmissionError, parseHomeworkScore } from './homework-input';
import { createHomeworkApi, updateHomeworkApi, submitHomeworkApi, uploadHomeworkAttachmentApi, getHomeworkSubmissionsApi, gradeHomeworkApi, downloadHomeworkAttachmentApi, syncHomeworkGradeApi, createRetakeRequestApi } from '../../services/api/learning.api';

const RosterSurface = ({ inline, open, children, ...props }) => inline ? (open ? <div className="assignment-roster">{children}</div> : null) : <Modal open={open} {...props}>{children}</Modal>;

const AssignmentDialogs = ({ editing, course, standalone, workPage, onWorkDone, inlineRoster, rosterLoading, roster, onCreated, onCancelCreate, open, createTitle, setOpen, form, classes, subjects, years, teachers, isTeacher, canGrade, canSyncGrades, loadHomeworks, submitTarget, setSubmitTarget, submitFile, setSubmitFile, submitForm, submissionMode, gradeTarget, setGradeTarget, submissions, setSubmissions, gradeForm, retakeOpen, setRetakeOpen, retakeForm, loadRetakes, formatDate, modeLabels, requestTypeLabels }) => {
  const teaching = useTeachingScope({ form, classes, subjects, years, enabled: open, course });
  const [preview, setPreview] = useState(null);
  const [submittingWork, setSubmittingWork] = useState(false);
  const submitLock = useRef(false);
  const [syncSemester, setSyncSemester] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [gradingRow, setGradingRow] = useState(null);
  const [gradingSaving, setGradingSaving] = useState(false);
  const gradeLock = useRef(false);
  const openGrading = row => {
    gradeForm.resetFields();
    gradeForm.setFieldsValue({ score: row.score ?? undefined, feedback: row.feedback || '' });
    setGradingRow(row);
  };
  const closeGrading = () => {
    if (gradeLock.current) return;
    setGradingRow(null);
    gradeForm.resetFields();
  };
  const saveGrading = async values => {
    if (!gradingRow || gradeLock.current) return;
    gradeLock.current = true;
    setGradingSaving(true);
    try {
      const result = await gradeHomeworkApi(gradingRow._id, { ...values, score: parseHomeworkScore(values.score), ...(gradingRow.updatedAt ? { expectedUpdatedAt: gradingRow.updatedAt } : {}) });
      if (result?.EC !== 0) return message.error(result?.EM || 'Không lưu được điểm');
      const updated = result.data;
      setSubmissions(current => current.map(row => String(row._id) === String(gradingRow._id) ? { ...row, ...updated, studentId: row.studentId, attachmentIds: row.attachmentIds } : row));
      setGradingRow(null);
      gradeForm.resetFields();
      if (updated?.gradeSyncStatus === 'FAILED') message.warning('Đã lưu điểm; chưa ghi được sổ điểm: ' + updated.gradeSyncError);
      else message.success(result.EM || 'Đã lưu điểm');
      loadHomeworks();
      try {
        const refreshed = await getHomeworkSubmissionsApi(gradeTarget._id);
        if (refreshed?.EC === 0) setSubmissions(refreshed.data || []);
        else message.warning('Đã lưu điểm. Không tải lại được danh sách bài nộp.');
      } catch { message.warning('Đã lưu điểm. Không tải lại được danh sách bài nộp.'); }
    } catch (error) { message.error(error.message || 'Không lưu được điểm'); }
    finally { gradeLock.current = false; setGradingSaving(false); }
  };
  const submittedIds = new Set(submissions.map(item => String(item.studentId?._id || item.studentId)));
  const rosterRows = [...submissions, ...(roster || []).filter(row => !submittedIds.has(String(row.student._id))).map(row => ({ _id: String(row.student._id), studentId: row.student, status: row.submission?.status || 'NOT_STARTED' }))];
  const filteredRoster = rosterRows.filter(row => statusFilter === 'ALL' || (statusFilter === 'SUBMITTED' ? ['SUBMITTED', 'GRADED'].includes(row.status) : statusFilter === 'NONE' ? ['NOT_STARTED', 'UPLOADING'].includes(row.status) : statusFilter === 'PENDING' ? row.status === 'SUBMITTED' : row.status === statusFilter));
  const configuredTarget = gradeTarget?.gradeTarget;
  const activeSemester = configuredTarget?.semester || syncSemester;
  const columnLabel = configuredTarget ? gradeTargetLabel(configuredTarget) : '15p';
  const syncScores = async items => {
    if (!activeSemester || !canSyncGrades || syncing) return;
    if (!items.length) return message.warning('Chưa có bài nào được chấm điểm');
    setSyncing(true);
    let success = 0;
    const errors = [];
    try {
      const BATCH_SIZE = 5;
      for (let i = 0; i < items.length; i += BATCH_SIZE) {
        const chunk = items.slice(i, i + BATCH_SIZE);
        const results = await Promise.allSettled(chunk.map(item => syncHomeworkGradeApi(item._id, activeSemester)));
        for (const r of results) {
          if (r.status === 'fulfilled' && r.value?.EC === 0) success += 1;
          else if (r.status === 'fulfilled') errors.push(r.value?.EM || 'Không thể đồng bộ điểm');
          else errors.push('Mất kết nối khi đồng bộ điểm');
        }
      }
      if (errors.length) message.warning(`Đã đồng bộ ${success}/${items.length} bài. ${errors[0]}`);
      else message.success(`Đã đồng bộ ${success}/${items.length} bài vào học kỳ ${activeSemester} (thang 10)`);
      const refreshed = await getHomeworkSubmissionsApi(gradeTarget._id);
      if (refreshed?.EC === 0) setSubmissions(refreshed.data || []);
    } finally { setSyncing(false); }
  };
  return (
  <>
    <ActivityFormSurface inline={standalone} open={open} title={editing ? 'Chỉnh sửa bài tập' : createTitle} onCancel={() => { setOpen(false); if (!editing) onCancelCreate?.(); }} onOk={() => form.submit()} okButtonProps={{ disabled: teaching.blocked }} width={640}>
      <Form form={form} name="homework-editor" layout="vertical" onFinish={async values => { const payload = { ...values, ...(course ? { schoolId: course.schoolId, classId: course.classId, subjectId: course.subjectId, academicYearId: course.academicYearId } : {}), dueAt: new Date(values.dueAt).toISOString(), availableFrom: new Date(values.availableFrom).toISOString(), lateUntil: values.lateUntil ? new Date(values.lateUntil).toISOString() : null }; const result = editing ? await updateHomeworkApi(editing._id, payload) : await createHomeworkApi(payload); if (result?.EC === 0) { message.success(result.EM); setOpen(false); if (!editing) await onCreated?.(result.data?._id); loadHomeworks(); } else message.error(result?.EM); }}>
        <Form.Item name="title" label="Tiêu đề" rules={[{ required: true }]}><Input maxLength={200} /></Form.Item>
        <Form.Item name="instructions" label="Đề bài / hướng dẫn"><Input.TextArea rows={5} maxLength={10000} /></Form.Item>
        {teaching.notice && <Alert type="warning" showIcon message={teaching.notice} />}
        <Form.Item name="classId" label="Lớp" rules={[{ required: true }, { validator: teaching.validator('classId') }]}><Select allowClear showSearch optionFilterProp="label" loading={teaching.loading} disabled={!!course || teaching.blocked} onChange={teaching.changeClass} options={teaching.classes.map(item => ({ value: item._id, label: item.name }))} /></Form.Item>
        <Form.Item name="subjectId" label="Môn" rules={[{ required: true }, { validator: teaching.validator('subjectId') }]}><Select allowClear showSearch optionFilterProp="label" loading={teaching.loading} disabled={!!course || teaching.blocked} options={teaching.subjects.map(item => ({ value: item._id, label: item.name }))} /></Form.Item>
        <Form.Item name="academicYearId" label="Năm học" rules={[{ required: true }, { validator: teaching.validator('academicYearId') }]}><Select allowClear loading={teaching.loading} disabled={!!course || teaching.blocked} onChange={teaching.changeYear} options={teaching.years.map(item => ({ value: item._id, label: item.name }))} /></Form.Item>
        <GradeTargetField />
        {!isTeacher && (
          <Form.Item name="teacherId" label="Giáo viên phụ trách" rules={[{ required: true, message: 'Vui lòng chọn giáo viên' }]}>
            <Select
              placeholder="Chọn giáo viên đứng lớp"
              options={teachers.map(t => ({ value: t._id, label: `${t.name} (${t.email})` }))}
            />
          </Form.Item>
        )}
        <Form.Item name="availableFrom" label="Thời gian bắt đầu" rules={[{ required: true }]}><Input type="datetime-local" /></Form.Item>
        <Form.Item name="dueAt" label="Thời gian kết thúc / Hạn nộp" rules={[{ required: true }]}><Input type="datetime-local" /></Form.Item>
        <Form.Item name="maxScore" label="Điểm tối đa" initialValue={10} rules={[{ required: true }]}><InputNumber min={0.1} max={100} /></Form.Item>
        <Form.Item name="allowLate" label="Cho phép nộp trễ" valuePropName="checked"><input type="checkbox" /></Form.Item>
        <Form.Item name="lateUntil" label="Hạn cuối nộp trễ"><Input type="datetime-local" /></Form.Item>
        <Button onClick={() => setPreview(form.getFieldsValue())}>Xem trước đề</Button>
      </Form>
    </ActivityFormSurface>

    <ActivityFormSurface inline={standalone} open={!!preview} title={'Xem trước · ' + (preview?.title || '')} onCancel={() => setPreview(null)} onOk={() => setPreview(null)} zIndex={1100}><Typography.Paragraph style={{ whiteSpace: 'pre-wrap' }}>{preview?.instructions || 'Chưa có hướng dẫn'}</Typography.Paragraph><Typography.Paragraph>Bắt đầu: {formatDate(preview?.availableFrom)} · Hạn: {formatDate(preview?.dueAt)}</Typography.Paragraph><Typography.Paragraph>Điểm tối đa: {preview?.maxScore}</Typography.Paragraph><Input.TextArea rows={5} placeholder="Nội dung bài làm" /><Typography.Paragraph>Nộp file hoặc nội dung trực tuyến</Typography.Paragraph></ActivityFormSurface>
    <ActivityFormSurface inline={workPage} open={!!submitTarget} title={`Nộp bài: ${submitTarget?.title || ''}`} onCancel={() => { setSubmitTarget(null); setSubmitFile(null); if (workPage) onWorkDone?.(); }} onOk={() => submitForm.submit()} okText={workPage ? 'Nộp bài' : 'Đồng ý'} confirmLoading={submittingWork} cancelButtonProps={{ disabled: submittingWork }}>
      <Typography.Paragraph style={{ whiteSpace: 'pre-wrap' }}>{submitTarget?.instructions}</Typography.Paragraph>
      {submitTarget?.submission && <Alert showIcon type="warning" message="Nộp lại sẽ thay thế nội dung văn bản của bài đã nộp." style={{ marginBottom: 12 }} />}
      <Form form={submitForm} name="homework-submission" layout="vertical" initialValues={{ submissionMode: 'WEB' }} onFinish={async values => {
        if (submitLock.current) return;
        if (values.submissionMode === 'FILE' && !submitFile) return message.error('Hãy chọn file bài làm');
        submitLock.current = true;
        setSubmittingWork(true);
        try {
          const unavailable = homeworkSubmissionError(submitTarget);
          if (unavailable) return message.error(unavailable);
          const result = await submitHomeworkApi(submitTarget._id, values);
          if (result?.EC !== 0) return message.error(result?.EM);
          if (values.submissionMode === 'FILE') {
            const uploaded = await uploadHomeworkAttachmentApi(submitTarget._id, submitFile);
            if (uploaded?.EC !== 0) {
              message.error('Chưa hoàn tất nộp bài: ' + (uploaded?.EM || 'Không tải được file'));
              await loadHomeworks();
              return;
            }
          }
          message.success(values.submissionMode === 'FILE' ? 'Đã nộp file bài làm' : 'Đã nộp bài trực tuyến');
          setSubmitTarget(null);
          setSubmitFile(null);
          await loadHomeworks();
          if (workPage) onWorkDone?.();
        } catch (error) { message.error(error.message || 'Không nộp được bài'); }
        finally { submitLock.current = false; setSubmittingWork(false); }
      }}>
        <Form.Item name="submissionMode" label="Hình thức nộp" rules={[{ required: true }]}>
          <Radio.Group options={[{ value: 'WEB', label: 'Làm trực tuyến' }, { value: 'FILE', label: 'Nộp file' }]} />
        </Form.Item>
        <Form.Item name="answerText" label={submissionMode === 'WEB' ? 'Nội dung bài làm' : 'Ghi chú'} rules={submissionMode === 'WEB' ? [{ required: true, whitespace: true }] : []}>
          <Input.TextArea rows={submissionMode === 'WEB' ? 10 : 4} maxLength={20000} showCount />
        </Form.Item>
        {submissionMode === 'FILE' && <Form.Item label="File bài làm" required>
          <input aria-label="File bài làm" type="file" accept=".pdf,.png,.jpg,.jpeg,.txt,.docx,.xlsx,.pptx" onChange={event => setSubmitFile(event.target.files?.[0] || null)} />
        </Form.Item>}
      </Form>
    </ActivityFormSurface>

    <RosterSurface inline={inlineRoster} open={!!gradeTarget} title={`Bài nộp: ${gradeTarget?.title || ''}`} onCancel={() => { if (!syncing) { setGradeTarget(null); setSyncSemester(null); setStatusFilter('ALL'); } }} footer={null} width={920}>
      <Space wrap style={{ marginBottom: 12 }}>
        {canSyncGrades && <><Select
          aria-label="Học kỳ đồng bộ điểm"
          placeholder="Chọn học kỳ"
          value={activeSemester}
          onChange={setSyncSemester}
          disabled={syncing || !!configuredTarget}
          style={{ width: 160 }}
          options={[{ value: 1, label: 'Học kỳ 1' }, { value: 2, label: 'Học kỳ 2' }]}
        /><Button
          size="small"
          type="primary"
          aria-label={`Đồng bộ tất cả bài đã chấm vào sổ điểm (cột ${columnLabel})`}
          aria-busy={syncing}
          disabled={!activeSemester || syncing}
          loading={syncing}
          onClick={() => syncScores(submissions.filter(item => item.status === 'GRADED' && item.score != null))}
        >
          Đồng bộ tất cả bài đã chấm
        </Button><span>Điểm được quy đổi về thang 10.{configuredTarget ? ` Tự ghi vào ${columnLabel} khi chấm xong.` : ''}</span></>}
      </Space>
      <Space wrap style={{ marginBottom: 12 }}>
        <Tag>Tổng số học sinh: {rosterRows.length}</Tag>
        <Tag color="green">Đã nộp: {submissions.length}</Tag>
        <Tag color="gold">Chưa nộp: {rosterRows.length - submissions.length}</Tag>
        <Tag color="blue">Chờ chấm: {submissions.filter(row => row.status === 'SUBMITTED').length}</Tag>
        <Select aria-label="Lọc trạng thái" value={statusFilter} onChange={setStatusFilter} options={[{ value: 'ALL', label: 'Tất cả' }, { value: 'SUBMITTED', label: 'Đã nộp' }, { value: 'NONE', label: 'Chưa nộp' }, { value: 'PENDING', label: 'Chờ chấm' }, { value: 'GRADED', label: 'Đã chấm' }]} />
      </Space>
      <Table size="small" rowKey="_id" scroll={{ x: 'max-content' }} dataSource={filteredRoster} loading={rosterLoading} columns={[
        { title: 'Học sinh', render: (_, row) => <Space direction="vertical" size={0}><Typography.Text strong>{row.studentId?.name || ''}</Typography.Text><Typography.Text type="secondary">{row.studentId?.code || ''}</Typography.Text></Space> },
        { title: 'Hình thức', dataIndex: 'submissionMode', render: value => modeLabels[value] || value },
        { title: 'Trạng thái', render: (_, row) => <Tag color={row.status === 'GRADED' ? 'green' : row.status === 'SUBMITTED' ? 'orange' : undefined}>{({ NOT_STARTED: 'Chưa nộp', UPLOADING: 'Đang tải file', SUBMITTED: 'Đã nộp · Chờ chấm', GRADED: 'Đã chấm' }[row.status] || row.status)}</Tag> },
        { title: 'Nội dung', dataIndex: 'answerText', render: value => <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', maxWidth: 240 }}>{value || '—'}</Typography.Paragraph> },
        { title: 'File', render: (_, row) => <Space direction="vertical">{(row.attachmentIds || []).map(file => <Button type="link" size="small" key={file._id} onClick={() => downloadHomeworkAttachmentApi(file._id, file.originalName)}>{file.originalName}</Button>)}</Space> },
        { title: 'Thời gian nộp', dataIndex: 'submittedAt', render: formatDate },
        { title: 'Trễ', dataIndex: 'late', render: value => value ? 'Có' : 'Không' },
        { title: 'Điểm', dataIndex: 'score', render: value => value == null ? 'Chưa chấm' : value },
        ...(canSyncGrades ? [{ title: 'Sổ điểm', render: (_, row) => row.gradeSyncStatus === 'SYNCED' ? 'Đã ghi' : row.gradeSyncStatus === 'FAILED' ? <span style={{ color: '#b42318' }}>{row.gradeSyncError || 'Chưa ghi được'}</span> : 'Chưa ghi' }] : []),
        {
          title: 'Thao tác',
          render: (_, row) => (
            <Space>
              {canGrade && ['SUBMITTED', 'GRADED'].includes(row.status) && <Button size="small" onClick={() => openGrading(row)}>{row.status === 'GRADED' ? 'Sửa điểm' : 'Chấm bài'}</Button>}
              {canSyncGrades && row.status === 'GRADED' && row.score != null && (
                <Popconfirm
                  title={`Đồng bộ điểm vào học kỳ ${activeSemester} (cột ${columnLabel}, thang 10)?`}
                  okText="Đồng ý"
                  cancelText="Hủy"
                  disabled={!activeSemester || syncing}
                  onConfirm={() => syncScores([row])}
                >
                  <Button size="small" type="link" disabled={!activeSemester || syncing}>{row.gradeSyncStatus === 'FAILED' ? 'Thử ghi lại' : 'Vào sổ điểm'}</Button>
                </Popconfirm>
              )}
            </Space>
          ),
        },
      ]} />
    </RosterSurface>

    <Modal open={!!gradingRow} title={(gradingRow?.status === 'GRADED' ? 'Sửa điểm' : 'Chấm bài') + ' · ' + (gradingRow?.studentId?.name || '')}
      width={760} onCancel={closeGrading} onOk={() => gradeForm.submit()} okText="Lưu" cancelText="Hủy"
      confirmLoading={gradingSaving} closable={!gradingSaving} maskClosable={!gradingSaving} keyboard={!gradingSaving} cancelButtonProps={{ disabled: gradingSaving }} destroyOnHidden>
      {gradingRow && <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Space wrap>
          <Typography.Text type="secondary">{gradingRow.studentId?.code}</Typography.Text>
          <Typography.Text type="secondary">Nộp {formatDate(gradingRow.submittedAt)}</Typography.Text>
          {gradingRow.late && <Tag color="orange">Nộp trễ</Tag>}
          {gradingRow.status === 'GRADED' && <Tag color="green">Điểm hiện tại {gradingRow.score}/{gradeTarget?.maxScore}</Tag>}
        </Space>
        <div>
          <Typography.Text strong>Nội dung bài làm</Typography.Text>
          <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: '32vh', overflow: 'auto', padding: 12, marginTop: 8, borderRadius: 8, background: '#f5f7f8' }}>
            {gradingRow.answerText || 'Không có nội dung văn bản'}
          </div>
          <Space wrap>{(gradingRow.attachmentIds || []).map(file => <Button type="link" key={file._id} onClick={() => downloadHomeworkAttachmentApi(file._id, file.originalName)}>{file.originalName}</Button>)}</Space>
        </div>
        <Form form={gradeForm} layout="vertical" onFinish={saveGrading} disabled={gradingSaving}>
          <Form.Item name="score" label="Điểm" rules={[{ validator: async (_, input) => {
            const score = parseHomeworkScore(input);
            if (!Number.isFinite(score) || score < 0 || score > gradeTarget?.maxScore) {
              throw new Error('Nhập điểm từ 0 đến ' + gradeTarget?.maxScore);
            }
          } }]}>
            <Input inputMode="decimal" addonAfter={'/ ' + gradeTarget?.maxScore} />
          </Form.Item>
          <Form.Item name="feedback" label="Nhận xét"><Input.TextArea rows={3} maxLength={10000} showCount /></Form.Item>
        </Form>
      </Space>}
    </Modal>

    <Modal open={retakeOpen} title="Yêu cầu thi lại / học lại" onCancel={() => setRetakeOpen(false)} onOk={() => retakeForm.submit()}>
      <Form form={retakeForm} layout="vertical" onFinish={async values => { const result = await createRetakeRequestApi(values); if (result?.EC === 0) { message.success(result.EM); setRetakeOpen(false); retakeForm.resetFields(); loadRetakes(); } else message.error(result?.EM); }}>
        <Form.Item name="requestType" label="Loại yêu cầu" rules={[{ required: true }]}><Select options={Object.entries(requestTypeLabels).map(([value, label]) => ({ value, label }))} /></Form.Item>
        <Form.Item name="subjectId" label="Môn" rules={[{ required: true }]}><Select options={subjects.map(item => ({ value: item._id, label: item.name }))} /></Form.Item>
        <Form.Item name="academicYearId" label="Năm học" rules={[{ required: true }]}><Select options={years.map(item => ({ value: item._id, label: item.name }))} /></Form.Item>
        <Form.Item name="reason" label="Lý do" rules={[{ required: true, whitespace: true }]}><Input.TextArea maxLength={2000} showCount /></Form.Item>
      </Form>
    </Modal>
  </>
  );
};

export default AssignmentDialogs;
