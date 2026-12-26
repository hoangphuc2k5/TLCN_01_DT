import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Card, Form, Modal, Popconfirm, Skeleton, Space, Tag, Typography, message } from 'antd';
import dayjs from 'dayjs';
import { useSelector } from 'react-redux';
import {
  closeHomeworkApi, downloadHomeworkAttachmentApi,
  getAcademicYearsApi, getClassesApi, getHomeworkSubmissionsApi, getHomeworksApi,
  getRetakeRequestsApi, getSubjectsApi, getUserDirectoryApi, publishHomeworkApi,
  reviewRetakeRequestApi, } from '../../services/api.service';
import { ROLES } from '../../constants/roles';
import { enumLabel } from '../../utils/enum-labels';
import { can } from '../../utils/permissions';
import { deleteHomeworkApi, getHomeworkRosterApi } from '../../services/api/learning.api';
import AssignmentDialogs from './AssignmentDialogs';
import { gradeTargetLabel } from '../../components/GradeTargetField';
import ScrollableAssignmentTable from './ScrollableAssignmentTable';
import { homeworkSubmissionError } from './homework-input';

const teacherRoles = [ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER];
const formatDate = value => value ? dayjs(value).format('DD/MM/YYYY HH:mm') : '-';
const modeLabels = { WEB: 'Làm trực tuyến', FILE: 'Nộp file', MIXED: 'Trực tuyến + file' };
const requestTypeLabels = { RETAKE_EXAM: 'Xin thi lại', REPEAT_COURSE: 'Xin học lại' };

export default function AssignmentsPage({ course, selectedId, activityOnly = false, onChanged, createRequest, onCreated, onCancelCreate, standalone = false, workPage = false, onStartWork, onWorkDone, onDeleted } = {}) {
  const user = useSelector(state => state.auth.user);
  const manage = can(user, 'assignments', 'execute');
  const grade = can(user, 'assignments', 'update');
  const student = user?.role === ROLES.STUDENT;
  const reviewRetake = can(user, 'retakes', 'execute');
  const seeRetakes = !course && (student || can(user, 'retakes'));
  const isTeacher = teacherRoles.includes(user?.role);
  const createTitle = useMemo(() => isTeacher ? 'Giao bài tập' : 'Tạo bài tập', [isTeacher]);

  const [rows, setRows] = useState([]);
  const [viewedSubmission, setViewedSubmission] = useState(null);
  const [retakesLoading, setRetakesLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [classes, setClasses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [years, setYears] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [retakes, setRetakes] = useState([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [roster, setRoster] = useState([]);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [rosterError, setRosterError] = useState('');
  const [submitTarget, setSubmitTarget] = useState(null);
  const [submitFile, setSubmitFile] = useState(null);
  const [gradeTarget, setGradeTarget] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [retakeOpen, setRetakeOpen] = useState(false);
  const [form] = Form.useForm();
  const [submitForm] = Form.useForm();
  const [gradeForm] = Form.useForm();
  const [retakeForm] = Form.useForm();
  const seenCreation = useRef(null);
  useEffect(() => {
    if (course && createRequest && seenCreation.current !== createRequest) {
      seenCreation.current = createRequest;
      setEditing(null);
      form.resetFields();
      form.setFieldsValue({ availableFrom: dayjs().format('YYYY-MM-DDTHH:mm'), dueAt: dayjs().add(1, 'day').format('YYYY-MM-DDTHH:mm'), classId: course.classId, subjectId: course.subjectId, academicYearId: course.academicYearId });
      setOpen(true);
    }
  }, [course, createRequest, form]);
  const submissionMode = Form.useWatch('submissionMode', submitForm) || 'WEB';

  const loadHomeworks = useCallback(async () => {
    try {
      const result = await getHomeworksApi(course ? { classId: course.classId, subjectId: course.subjectId, academicYearId: course.academicYearId } : undefined);
      if (result?.EC === 0) setRows(result.data || []);
      else message.error(result?.EM || 'Không tải được bài tập');
    } catch { message.error('Không tải được bài tập'); }
    finally { setLoading(false); }
  }, [course]);
  const loadRetakes = useCallback(async () => {
    if (!seeRetakes) return;
    try {
      const result = await getRetakeRequestsApi();
      if (result?.EC === 0) setRetakes(result.data || []);
      else message.error(result?.EM || 'Không tải được yêu cầu thi lại');
    } catch { message.error('Không tải được yêu cầu thi lại'); }
    finally { setRetakesLoading(false); }
  }, [seeRetakes]);

  useEffect(() => {
    const requests = [loadHomeworks(), loadRetakes()];
    if (manage) {
      if (!course) requests.push(getClassesApi().then(result => setClasses(result?.data || [])));
      if (!isTeacher) {
        requests.push(
          Promise.all([
            getUserDirectoryApi({ role: ROLES.SUBJECT_TEACHER }),
            getUserDirectoryApi({ role: ROLES.HOMEROOM_TEACHER }),
          ]).then(([t, h]) => setTeachers([...(t?.data || []), ...(h?.data || [])]))
        );
      }
    }
    if (!course && (manage || seeRetakes)) {
      requests.push(getSubjectsApi().then(result => setSubjects(result?.data || [])));
      requests.push(getAcademicYearsApi().then(result => setYears(result?.data || [])));
    }
    void Promise.allSettled(requests);
  }, [course, isTeacher, loadHomeworks, loadRetakes, manage, seeRetakes]);

  const startSubmission = useCallback(row => {
    const unavailable = homeworkSubmissionError(row);
    if (unavailable) return message.error(unavailable);
    const mode = row.submission?.submissionMode === 'FILE' ? 'FILE' : 'WEB';
    submitForm.resetFields();
    submitForm.setFieldsValue({ submissionMode: mode, answerText: row.submission?.answerText || '' });
    setSubmitFile(null);
    setSubmitTarget(row);
  }, [submitForm]);
  const openSubmissions = useCallback(async row => {
    setRosterLoading(true);
    setRosterError('');
    try {
      const [result, rosterResponse] = await Promise.all([getHomeworkSubmissionsApi(row._id), getHomeworkRosterApi(row._id)]);
      if (result?.EC !== 0) throw new Error(result?.EM || 'Không tải được bài nộp');
      if (activityOnly && grade && rosterResponse?.EC !== 0) throw new Error(rosterResponse?.EM || 'Không tải được danh sách học sinh');
      setSubmissions(result.data || []);
      setRoster(rosterResponse?.data || []);
      setGradeTarget(row);
    } catch (error) {
      setRosterError(error.message || 'Không tải được bài nộp');
      message.error(error.message || 'Không tải được bài nộp');
    } finally { setRosterLoading(false); }
  }, [activityOnly, grade]);
  const focusedHomework = rows.find(row => String(row._id) === String(selectedId));
  const directRoster = activityOnly && grade && !workPage;
  const unavailable = homeworkSubmissionError(focusedHomework);
  const canSubmitWork = student && !unavailable;
  const workStarted = useRef(false);
  useEffect(() => {
    if (!workPage) {
      workStarted.current = false;
    } else if (canSubmitWork && !workStarted.current) {
      workStarted.current = true;
      startSubmission(focusedHomework);
    }
  }, [workPage, canSubmitWork, focusedHomework, startSubmission]);
  useEffect(() => {
    if (directRoster && focusedHomework) openSubmissions(focusedHomework);
  }, [directRoster, focusedHomework, openSubmissions]);

  const editHomework = row => {
    setEditing(row);
    form.resetFields();
    form.setFieldsValue({ ...row, classId: row.classId?._id, subjectId: row.subjectId?._id, academicYearId: row.academicYearId?._id, teacherId: row.teacherId?._id, availableFrom: dayjs(row.availableFrom).format('YYYY-MM-DDTHH:mm'), dueAt: dayjs(row.dueAt).format('YYYY-MM-DDTHH:mm'), lateUntil: row.lateUntil ? dayjs(row.lateUntil).format('YYYY-MM-DDTHH:mm') : undefined });
    setOpen(true);
  };
  const changeStatus = async (row, action) => {
    const result = await action(row._id);
    if (result?.EC === 0) { message.success(result.EM); await loadHomeworks(); onChanged?.(); }
    else message.error(result?.EM);
  };
  const refreshHomeworks = async () => {
    await loadHomeworks();
    onChanged?.();
  };
  const reviewRequest = async (row, status) => {
    const result = await reviewRetakeRequestApi(row._id, { status });
    if (result?.EC === 0) {
      message.success(result.EM);
      loadRetakes();
    } else message.error(result?.EM);
  };
  const submissionAction = (row, label, onClick, primary = false) => {
    const reason = homeworkSubmissionError(row);
    return <Space wrap>
      <Button type={primary ? 'primary' : 'default'} size={primary ? undefined : 'small'} disabled={!!reason} onClick={() => {
        const currentReason = homeworkSubmissionError(row);
        if (currentReason) return message.warning(currentReason);
        onClick();
      }}>{label}</Button>
      {reason && <Typography.Text type="secondary">{reason}</Typography.Text>}
    </Space>;
  };

  const columns = [
    { title: 'Tiêu đề', dataIndex: 'title' },
    { title: 'Lớp', render: (_, row) => row.classId?.name },
    { title: 'Môn', render: (_, row) => row.subjectId?.name },
    { title: 'Bắt đầu', dataIndex: 'availableFrom', render: formatDate },
    { title: 'Hạn nộp', dataIndex: 'dueAt', render: formatDate },
    { title: 'Cột điểm', render: (_, row) => row.gradeTarget ? `${gradeTargetLabel(row.gradeTarget)} · HK${row.gradeTarget.semester}` : 'Không ghi tự động' },
    { title: 'Điểm tối đa', dataIndex: 'maxScore' },
    { title: 'Trạng thái', dataIndex: 'status', render: value => <Tag color={value === 'PUBLISHED' ? 'green' : value === 'CLOSED' ? 'default' : 'gold'}>{enumLabel(value)}</Tag> },
    {
      title: 'Bài của em',
      render: (_, row) => row.submission ? <Space direction="vertical" size={2}>
        <span>{row.submission.status === 'UPLOADING' ? 'Chờ tải file' : row.submission.score == null ? 'Đã nộp' : `${row.submission.score}/${row.maxScore}`}</span>
        <Tag>{modeLabels[row.submission.submissionMode] || row.submission.submissionMode}</Tag>
        {row.submission.status === 'GRADED' && row.submission.feedback?.trim() && (
          <span><strong>Nhận xét:</strong> {row.submission.feedback}</span>
        )}
        {(row.submission.attachmentIds || []).map(file => <Button type="link" size="small" key={file._id} onClick={() => downloadHomeworkAttachmentApi(file._id, file.originalName)}>{file.originalName}</Button>)}
        {student && <Button size="small" onClick={() => setViewedSubmission(row)}>Xem bài đã nộp</Button>}
        {student && row.submission.status !== 'GRADED' && submissionAction(row, row.submission.status === 'UPLOADING' ? 'Tải lại file' : 'Nộp lại', () => startSubmission(row))}
      </Space> : student ? submissionAction(row, 'Nộp bài', () => startSubmission(row)) : '-',
    },
    {
      title: 'Thao tác',
      render: (_, row) => manage ? <Space>
        {row.status === 'DRAFT' && <Button size="small" onClick={() => editHomework(row)}>Xem / sửa đề</Button>}
        {row.status === 'DRAFT' && <Button size="small" onClick={() => changeStatus(row, publishHomeworkApi)}>Mở bài</Button>}
        {row.status === 'PUBLISHED' && <Button size="small" onClick={() => changeStatus(row, closeHomeworkApi)}>Đóng bài</Button>}
        {(grade || isTeacher) && row.status !== 'DRAFT' && <Button size="small" onClick={() => openSubmissions(row)}>Bài nộp</Button>}
      </Space> : '-',
    },
  ];

  return <Space direction="vertical" style={{ width: '100%' }} size="large">
    {workPage && !submitTarget && (loading ? <Skeleton active /> : !canSubmitWork && <Alert type="warning" showIcon message={unavailable} action={<Button onClick={onWorkDone}>Về bài tập</Button>} />)}
    {!createRequest && !workPage && !(standalone && open) && (directRoster ? <Space direction="vertical" style={{ width: '100%' }}>
      {focusedHomework && <>
        <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', marginBottom: 0 }}>{focusedHomework.instructions}</Typography.Paragraph>
        <Space wrap>
          <Typography.Text type="secondary">Bắt đầu: {formatDate(focusedHomework.availableFrom)}</Typography.Text>
          <Typography.Text type="secondary">Hạn nộp: {formatDate(focusedHomework.dueAt)}</Typography.Text>
          <Tag>Điểm tối đa {focusedHomework.maxScore}</Tag>
          {manage && focusedHomework.status === 'DRAFT' && <>
            <Button onClick={() => editHomework(focusedHomework)}>Xem / sửa đề</Button>
            {standalone && can(user, 'assignments', 'delete') && <Popconfirm title="Xóa bài tập nháp?" okText="Xóa" cancelText="Hủy" onConfirm={async () => { const result = await deleteHomeworkApi(focusedHomework._id); if (result?.EC === 0) { message.success(result.EM); onDeleted?.(); } else message.error(result?.EM); }}><Button danger>Xóa</Button></Popconfirm>}
            <Button type="primary" onClick={() => changeStatus(focusedHomework, publishHomeworkApi)}>Mở bài</Button>
          </>}
          {manage && focusedHomework.status === 'PUBLISHED' && <Button onClick={() => changeStatus(focusedHomework, closeHomeworkApi)}>Đóng bài</Button>}
          <Button onClick={() => openSubmissions(focusedHomework)}>Làm mới</Button>
        </Space>
      </>}
      {rosterError && <Alert type="error" message={rosterError} showIcon />}
      {!gradeTarget && rosterLoading && <Skeleton active />}
    </Space> : standalone && focusedHomework ? <Card title="Đề bài và hướng dẫn">
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Typography.Paragraph style={{ whiteSpace: 'pre-wrap' }}>{focusedHomework.instructions || 'Chưa có hướng dẫn'}</Typography.Paragraph>
        <Typography.Text>Bắt đầu · {formatDate(focusedHomework.availableFrom)}</Typography.Text>
        <Typography.Text>Kết thúc · {formatDate(focusedHomework.dueAt)}</Typography.Text>
        <Tag>Điểm tối đa {focusedHomework.maxScore}</Tag>
        {focusedHomework.submission && <><Typography.Text strong>Trạng thái · {enumLabel(focusedHomework.submission.status)}</Typography.Text>{focusedHomework.submission.score != null && <Typography.Text>Điểm · {focusedHomework.submission.score}/{focusedHomework.maxScore}</Typography.Text>}{focusedHomework.submission.feedback && <Typography.Text>Nhận xét · {focusedHomework.submission.feedback}</Typography.Text>}{(focusedHomework.submission.attachmentIds || []).map(file => <Button type="link" key={file._id} onClick={() => downloadHomeworkAttachmentApi(file._id, file.originalName)}>{file.originalName}</Button>)}</>}
        {student && focusedHomework.submission && <Button onClick={() => setViewedSubmission(focusedHomework)}>Xem bài đã nộp</Button>}
        {student && focusedHomework.submission?.status !== 'GRADED' && submissionAction(focusedHomework, focusedHomework.submission ? 'Nộp lại bài' : 'Làm bài', onStartWork, true)}
      </Space>
    </Card> : <Card title={activityOnly ? undefined : 'Bài tập'} extra={!activityOnly && manage && <Button type="primary" onClick={() => { setEditing(null); form.resetFields(); form.setFieldsValue({ availableFrom: dayjs().format('YYYY-MM-DDTHH:mm'), dueAt: dayjs().add(1, 'day').format('YYYY-MM-DDTHH:mm'), ...(course ? { classId: course.classId, subjectId: course.subjectId, academicYearId: course.academicYearId } : {}) }); setOpen(true); }}>{createTitle}</Button>}>
      {loading ? <Skeleton active /> : <ScrollableAssignmentTable label="Bảng bài tập" rowKey="_id" dataSource={selectedId ? rows.filter(row => String(row._id) === String(selectedId)) : rows} columns={columns} />}
    </Card>)}

    {seeRetakes && <Card title="Yêu cầu thi lại / học lại" extra={student && <Button type="primary" onClick={() => { retakeForm.resetFields(); retakeForm.setFieldsValue({ requestType: 'RETAKE_EXAM' }); setRetakeOpen(true); }}>Tạo yêu cầu</Button>}>
      {retakesLoading ? <Skeleton active /> : <ScrollableAssignmentTable label="Bảng yêu cầu thi lại hoặc học lại" rowKey="_id" dataSource={retakes} columns={[
        { title: 'Loại yêu cầu', dataIndex: 'requestType', render: value => requestTypeLabels[value] || requestTypeLabels.RETAKE_EXAM },
        { title: 'Học sinh', render: (_, row) => row.studentId?.name },
        { title: 'Môn', render: (_, row) => row.subjectId?.name },
        { title: 'Năm học', render: (_, row) => row.academicYearId?.name },
        { title: 'Lý do', dataIndex: 'reason' },
        { title: 'Trạng thái', dataIndex: 'status', render: value => <Tag>{enumLabel(value)}</Tag> },
        { title: 'Xử lý', render: (_, row) => reviewRetake && row.status === 'REQUESTED' ? <Space><Button size="small" onClick={() => reviewRequest(row, 'APPROVED')}>Duyệt</Button><Button size="small" danger onClick={() => reviewRequest(row, 'REJECTED')}>Từ chối</Button></Space> : '-' },
      ]} />}
    </Card>}

    <AssignmentDialogs editing={editing} course={course} standalone={standalone} workPage={workPage} onWorkDone={onWorkDone} inlineRoster={directRoster} rosterLoading={rosterLoading} onCreated={onCreated} onCancelCreate={onCancelCreate} roster={roster} open={open} createTitle={createTitle} setOpen={setOpen} form={form} classes={classes} subjects={subjects} years={years} teachers={teachers} isTeacher={isTeacher} canGrade={grade} canSyncGrades={can(user, 'grades', 'create') && can(user, 'grades', 'update')} loadHomeworks={refreshHomeworks} submitTarget={submitTarget} setSubmitTarget={setSubmitTarget} submitFile={submitFile} setSubmitFile={setSubmitFile} submitForm={submitForm} submissionMode={submissionMode} gradeTarget={gradeTarget} setGradeTarget={setGradeTarget} submissions={submissions} setSubmissions={setSubmissions} gradeForm={gradeForm} retakeOpen={retakeOpen} setRetakeOpen={setRetakeOpen} retakeForm={retakeForm} loadRetakes={loadRetakes} formatDate={formatDate} modeLabels={modeLabels} requestTypeLabels={requestTypeLabels} />
    <Modal open={!!viewedSubmission} title="Bài đã nộp" footer={null} onCancel={() => setViewedSubmission(null)}>
      <Typography.Text strong>{viewedSubmission?.title}</Typography.Text>
      <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
        {viewedSubmission?.submission?.answerText || 'Bài nộp không có nội dung văn bản.'}
      </Typography.Paragraph>
      {(viewedSubmission?.submission?.attachmentIds || []).map(file => <Button type="link" key={file._id}
        onClick={() => downloadHomeworkAttachmentApi(file._id, file.originalName)}>{file.originalName}</Button>)}
    </Modal>
  </Space>;
}
