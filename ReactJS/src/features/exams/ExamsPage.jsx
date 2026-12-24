import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Card, Form, Modal, Popconfirm, Select, Space, Table, Tag, Typography, message } from 'antd';
import dayjs from 'dayjs';
import { useSelector } from 'react-redux';
import {
  getAttemptsApi,
  getClassesApi,
  getExamApi,
  getExamsApi,
  getSubjectsApi,
  gradeAttemptApi,
  saveAttemptDraftApi,
  startAttemptApi,
  submitAttemptApi,
  updateExamApi,
} from '../../services/api.service';
import { ROLES } from '../../constants/roles';
import { can } from '../../utils/permissions';
import ImportExcelButton from '../../components/ImportExcelButton';
import PageShell from '../../components/layout/PageShell';
import { createExamApi, deleteExamApi, getExamRosterApi, syncExamGradeApi } from '../../services/api/learning.api';
import ExamAttemptModal from './ExamAttemptModal';
import ExamAttemptsTable from './ExamAttemptsTable';
import ExamListTable from './ExamListTable';
import EssayGradingModal from './EssayGradingModal';
import ExamAnswerCorrectionModal from './ExamAnswerCorrectionModal';
import useExamQuestionDrafts from './useExamQuestionDrafts';
import { buildAttemptAnswers } from './exam-question.utils';
import './exams.css';

const ExamBuilderModal = lazy(() => import('./ExamBuilderModal'));
const scoreTenFormatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

const ExamsPage = ({ course, activityType = 'EXAM', selectedId, activityOnly = false, onChanged, createRequest, onCreated, onCancelCreate, standalone = false, onStartWork, onDeleted }) => {
  const user = useSelector((s) => s.auth.user);
  const canManage = can(user, 'exams', 'create');
  const canPublish = can(user, 'exams', 'update');
  const isStudent = user?.role === ROLES.STUDENT && can(user, 'exams', 'execute');

  const [exams, setExams] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingExam, setSavingExam] = useState(false);
  const [classes, setClasses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [examOptionsLoading, setExamOptionsLoading] = useState(true);
  const [examOptionsError, setExamOptionsError] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [roster, setRoster] = useState(null);
  const [rosterFilter, setRosterFilter] = useState('ALL');
  const [rosterLoading, setRosterLoading] = useState(false);
  const [rosterError, setRosterError] = useState('');
  const label = activityType === 'HOMEWORK' ? 'Bài tập' : 'Đề thi';
  const [taking, setTaking] = useState(null);
  const [starting, setStarting] = useState(false);
  const startLock = useRef(false);
  const [readOnlyExam, setReadOnlyExam] = useState(null);
  const [correctionExam, setCorrectionExam] = useState(null);
  const [attemptId, setAttemptId] = useState(null);
  const [deadlineAt, setDeadlineAt] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [answers, setAnswers] = useState({});
  const [gradingAttempt, setGradingAttempt] = useState(null);
  const [gradingExam, setGradingExam] = useState(null);
  const [essayGrades, setEssayGrades] = useState({});
  const [gradingBusy, setGradingBusy] = useState(false);
  const gradingLock = useRef(false);
  const submitRef = useRef(null);
  const [form] = Form.useForm();
  const draft = useExamQuestionDrafts();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = { activityType, ...(course ? { classId: course.classId, subjectId: course.subjectId, academicYearId: course.academicYearId } : {}) };
      const [examResponse, attemptResponse] = await Promise.all([getExamsApi(params), getAttemptsApi(selectedId ? { ...params, examId: selectedId } : params)]);
      if (examResponse?.EC === 0) setExams(examResponse.data || []);
      else message.error(examResponse?.EM || 'Không tải được danh sách đề thi');
      if (attemptResponse?.EC === 0) setAttempts(attemptResponse.data || []);
      else message.error(attemptResponse?.EM || 'Không tải được lịch sử bài làm');
    } catch {
      message.error('Không tải được dữ liệu thi trực tuyến');
    } finally {
      setLoading(false);
    }
  }, [activityType, course, selectedId]);

  useEffect(() => {
    let cancelled = false;
    load();
    (async () => {
      if (canManage) {
        setExamOptionsLoading(true);
        setExamOptionsError('');
        try {
          const [c, s] = await Promise.all([getClassesApi(), getSubjectsApi()]);
          if (cancelled) return;
          if (c?.EC === 0) setClasses(c.data || []);
          if (s?.EC === 0) setSubjects(s.data || []);
          if (c?.EC !== 0 || s?.EC !== 0) setExamOptionsError('Không tải được danh sách lớp hoặc môn học. Vui lòng tải lại trang.');
        } catch {
          if (!cancelled) setExamOptionsError('Không tải được danh sách lớp hoặc môn học. Vui lòng tải lại trang.');
        } finally {
          if (!cancelled) setExamOptionsLoading(false);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [canManage, load]);

  const openExamBuilder = useCallback(() => {
    form.resetFields();
    setEditing(null);
    form.setFieldsValue({ durationMinutes: 45, maxAttempts: 1, startAt: dayjs().format('YYYY-MM-DDTHH:mm'), endAt: dayjs().add(1, 'day').format('YYYY-MM-DDTHH:mm'), showResults: !course, ...(course ? { classId: course.classId, subjectId: course.subjectId } : {}) });
    draft.resetDraft();
    setOpen(true);
  }, [form, draft, course]);

  const seenCreation = useRef(null);
  useEffect(() => {
    if (createRequest && createRequest !== seenCreation.current) {
      seenCreation.current = createRequest;
      openExamBuilder();
    }
  }, [createRequest, openExamBuilder]);

  const editExam = async exam => {
    const response = await getExamApi(exam._id);
    if (response?.EC !== 0) return message.error(response?.EM || 'Không tải được đề');
    const detail = response.data;
    setEditing(detail);
    form.resetFields();
    form.setFieldsValue({ ...detail, classId: detail.classId?._id || detail.classId, subjectId: detail.subjectId?._id || detail.subjectId, startAt: detail.startAt ? dayjs(detail.startAt).format('YYYY-MM-DDTHH:mm') : dayjs().format('YYYY-MM-DDTHH:mm'), endAt: detail.endAt ? dayjs(detail.endAt).format('YYYY-MM-DDTHH:mm') : dayjs().add(1, 'day').format('YYYY-MM-DDTHH:mm') });
    draft.resetDraft();
    draft.setSections(detail.sections || []);
    draft.setTemplate(detail.template || 'CUSTOM');
    draft.setQuestions((detail.questions || []).map(question => ({ ...question, _tempId: question._id })));
    setOpen(true);
  };

  const createExam = async values => {
    if (savingExam) return;
    setSavingExam(true);
    try {
      const questions = draft.questions.map(({ _tempId, ...question }) => question);
      const payload = {
        title: values.title,
        template: draft.template,
        sections: draft.sections,
        classId: course?.classId || values.classId || null,
        subjectId: course?.subjectId || values.subjectId || null,
        ...(course ? { schoolId: course.schoolId } : {}),
        gradeTarget: values.gradeTarget || null,
        status: 'DRAFT',
        questions,
        durationMinutes: values.durationMinutes || 45,
        maxAttempts: values.maxAttempts || 1,
        shuffleQuestions: !!values.shuffleQuestions,
        showResults: !!values.showResults,
        startAt: new Date(values.startAt).toISOString(),
        endAt: new Date(values.endAt).toISOString(),
      };
      const response = editing ? await updateExamApi(editing._id, payload) : await createExamApi({ ...payload, activityType });
      if (response?.EC !== 0) {
        message.error(response?.EM || 'Tạo đề thi thất bại');
        return;
      }
      message.success(response.EM || 'Tạo đề thi thành công');
      setOpen(false);
      form.resetFields();
      draft.resetDraft();
      await load();
      if (!editing && onCreated) await onCreated(response.data?._id);
      else onChanged?.();
    } catch {
      message.error('Tạo đề thi thất bại');
    } finally {
      setSavingExam(false);
    }
  };

  const publishExam = useCallback(async exam => {
    try {
      const response = await updateExamApi(exam._id, { status: 'PUBLISHED' });
      if (response?.EC === 0) {
        message.success('Đã mở đề');
        await load();
        onChanged?.();
      } else message.error(response?.EM || 'Không mở được đề thi');
    } catch {
      message.error('Không mở được đề thi');
    }
  }, [load, onChanged]);

  const openRoster = useCallback(async (exam, resetFilter = true) => {
    setRosterLoading(true);
    setRosterError('');
    if (resetFilter) setRosterFilter('ALL');
    try {
      const response = await getExamRosterApi(exam._id);
      if (response?.EC !== 0) throw new Error(response?.EM || 'Không tải được danh sách học sinh');
      setRoster({ exam, students: response.data || [] });
    } catch (error) {
      setRosterError(error.message || 'Không tải được danh sách học sinh');
      message.error(error.message || 'Không tải được danh sách học sinh');
    } finally { setRosterLoading(false); }
  }, []);
  const updateState = async (exam, data) => {
    const response = await updateExamApi(exam._id, data);
    if (response?.EC !== 0) return message.error(response?.EM || 'Không thể cập nhật');
    message.success(response.EM);
    await load();
    onChanged?.();
  };

  const startExam = useCallback(async (examId) => {
    if (startLock.current) return;
    startLock.current = true;
    setStarting(true);
    try {
    const start = await startAttemptApi(examId);
    if (start?.EC !== 0) return message.error(start?.EM);
    if (onStartWork) return onStartWork(start.data._id);
    setAttemptId(start.data._id);
    setDeadlineAt(start.data.expiresAt ? new Date(start.data.expiresAt).getTime() : null);
    const detail = await getExamApi(examId);
    if (detail?.EC === 0) {
      const order = (start.data.questionOrder || []).map(String);
      const orderIndex = new Map(order.map((id, idx) => [id, idx]));
      const questionsSorted = order.length
        ? [...(detail.data.questions || [])].sort((a, b) => (orderIndex.get(String(a._id)) ?? -1) - (orderIndex.get(String(b._id)) ?? -1))
        : detail.data.questions;
      setTaking({ ...detail.data, questions: questionsSorted });
      setAnswers(
        Object.fromEntries(
          (start.data.answers || []).map((answer) => [
            answer.questionId,
            { answerKey: answer.answerKey || '', answerKeys: answer.answerKeys || [], answerFlags: answer.answerFlags || [], answerText: answer.answerText || '' },
          ])
        )
      );
    } else message.error(detail?.EM || 'Không tải được đề thi');
    } catch (error) { message.error(error.message || 'Không bắt đầu được bài làm'); }
    finally { startLock.current = false; setStarting(false); }
  }, [onStartWork]);

  const submit = async () => {
    if (submitting || !attemptId || !taking) return;
    setSubmitting(true);
    const payload = buildAttemptAnswers(taking.questions || [], answers);
    const res = await submitAttemptApi(attemptId, payload);
    if (res?.EC === 0) {
      message.success(
        res.data.pendingManualGrading
          ? 'Đã nộp bài — bài tự luận đang chờ giáo viên chấm'
          : res.data.score == null
            ? 'Nộp bài thành công — điểm chưa công bố'
            : `Nộp bài thành công — ${res.data.score}/${res.data.maxScore}${res.data.scoreOutOfTen != null ? ` (${scoreTenFormatter.format(res.data.scoreOutOfTen)}/10)` : ''}`
      );
      setTaking(null);
      setAttemptId(null);
      setDeadlineAt(null);
      load();
      onChanged?.();
    } else message.error(res?.EM);
    setSubmitting(false);
  };

  submitRef.current = submit;
  const handleExpire = useCallback(() => submitRef.current?.(), []);

  useEffect(() => {
    if (!taking || !attemptId || !Object.keys(answers).length) return undefined;
    const timer = window.setTimeout(async () => {
      const payload = buildAttemptAnswers(taking.questions || [], answers);
      if (!payload.length) return;
      const result = await saveAttemptDraftApi(attemptId, payload);
      if (result?.EC !== 0 && result?.EM) message.warning(result.EM);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [answers, attemptId, taking]);

  const openEssayGrading = useCallback(async attempt => {
    const examId = attempt.examId?._id || attempt.examId;
    const response = await getExamApi(examId);
    if (response?.EC !== 0) return message.error(response?.EM || 'Không tải được đề thi');
    setGradingAttempt(attempt);
    setGradingExam(response.data);
    setEssayGrades(Object.fromEntries((attempt.answers || []).map(answer => [String(answer.questionId), answer.pointsAwarded || 0])));
  }, []);

  const saveEssayGrades = async () => {
    if (!gradingAttempt || !gradingExam || gradingLock.current) return;
    gradingLock.current = true;
    setGradingBusy(true);
    try {
      const grades = (gradingExam.questions || [])
        .filter(question => question.type === 'ESSAY')
        .map(question => ({ questionId: question._id, pointsAwarded: Number(essayGrades[String(question._id)] || 0) }));
      const response = await gradeAttemptApi(gradingAttempt._id, grades, gradingAttempt.updatedAt);
      if (response?.EC !== 0) return message.error(response?.EM || 'Không lưu được điểm');
      if (response.data?.gradeSyncStatus === 'FAILED') message.warning(`Đã lưu điểm tự luận; chưa ghi được sổ điểm: ${response.data.gradeSyncError}`);
      else message.success('Đã lưu điểm tự luận');
      setGradingAttempt(null);
      setGradingExam(null);
      load();
      if (roster) await openRoster(roster.exam, false);
    } catch (error) { message.error(error.message || 'Không lưu được điểm'); }
    finally { gradingLock.current = false; setGradingBusy(false); }
  };

  const focusedExam = exams.find(exam => String(exam._id) === String(selectedId));
  const ownAttempts = attempts.filter(attempt => String(attempt.examId?._id || attempt.examId) === String(selectedId));
  const activeAttempt = ownAttempts.some(attempt => attempt.status === 'IN_PROGRESS');
  const hasAttemptsLeft = activeAttempt || ownAttempts.length < (focusedExam?.maxAttempts || 1);
  const viewExam = async exam => { const response = await getExamApi(exam._id); if (response?.EC === 0) setReadOnlyExam(response.data); else message.error(response?.EM || 'Không tải được đề'); };
  const openCorrection = async exam => {
    try {
      const response = await getExamApi(exam._id);
      if (response?.EC === 0) setCorrectionExam(response.data);
      else message.error(response?.EM || 'Không tải được đề');
    } catch (error) { message.error(error.message || 'Không tải được đề'); }
  };
  const directRoster = activityOnly && canPublish;
  useEffect(() => {
    if (directRoster && focusedExam) openRoster(focusedExam, false);
  }, [directRoster, focusedExam, openRoster]);

  const rosterExam = directRoster ? focusedExam : roster?.exam;
  const rosterStudents = roster?.students || [];
  const hasSubmitted = row => row.attempts.some(attempt => attempt.status !== 'IN_PROGRESS');
  const hasPending = row => row.attempts.some(attempt => attempt.status !== 'IN_PROGRESS' && attempt.pendingManualGrading > 0);
  const submittedCount = rosterStudents.filter(hasSubmitted).length;
  const rosterContent = (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      {rosterExam && <Space wrap>
        <Typography.Text type="secondary">Bắt đầu: {rosterExam.startAt ? dayjs(rosterExam.startAt).format('DD/MM/YYYY HH:mm') : '—'}</Typography.Text>
        <Typography.Text type="secondary">Kết thúc: {rosterExam.endAt ? dayjs(rosterExam.endAt).format('DD/MM/YYYY HH:mm') : '—'}</Typography.Text>
        <Tag>{rosterExam.questionCount ?? rosterExam.questions?.length ?? 0} câu</Tag>
        {rosterExam.status === 'DRAFT' && <>
          <Button onClick={() => editExam(rosterExam)}>Xem / sửa đề</Button>
          {standalone && can(user, 'exams', 'delete') && <Popconfirm title="Xóa đề nháp?" okText="Xóa" cancelText="Hủy" onConfirm={async () => { const result = await deleteExamApi(rosterExam._id); if (result?.EC === 0) { message.success(result.EM); onDeleted?.(); } else message.error(result?.EM); }}><Button danger>Xóa</Button></Popconfirm>}
          <Button type="primary" onClick={() => publishExam(rosterExam)}>Mở đề</Button>
        </>}
        {rosterExam.status !== 'DRAFT' && <>
          {standalone && <Button onClick={() => viewExam(rosterExam)}>Xem đề</Button>}
          {canPublish && <Button onClick={() => openCorrection(rosterExam)}>Sửa đáp án / chấm lại</Button>}
          {!rosterExam.showResults && <Button onClick={() => updateState(rosterExam, { showResults: true })}>Công bố kết quả</Button>}
          {rosterExam.status === 'PUBLISHED' && <Button onClick={() => updateState(rosterExam, { status: 'CLOSED' })}>Đóng đề</Button>}
          <Button onClick={() => openRoster(rosterExam, false)}>Làm mới</Button>
        </>}
      </Space>}
      {rosterError && <Alert type="error" showIcon message={rosterError} />}
      <Space wrap>
        <Tag>Tổng: {rosterStudents.length}</Tag>
        <Tag color="green">Đã nộp: {submittedCount}</Tag>
        <Tag color="gold">Chưa nộp: {rosterStudents.length - submittedCount}</Tag>
        <Tag color="blue">Chờ chấm: {rosterStudents.filter(hasPending).length}</Tag>
        <Select aria-label="Lọc trạng thái" value={rosterFilter} onChange={setRosterFilter} options={[{ value: 'ALL', label: 'Tất cả' }, { value: 'NONE', label: 'Chưa nộp' }, { value: 'IN_PROGRESS', label: 'Đang làm' }, { value: 'SUBMITTED', label: 'Đã nộp' }, { value: 'PENDING', label: 'Chờ chấm' }]} />
      </Space>
      <Table size="small" rowKey={row => row.student._id} scroll={{ x: 'max-content' }} loading={rosterLoading || (directRoster && loading)}
        dataSource={rosterStudents.filter(row => rosterFilter === 'ALL' || (rosterFilter === 'NONE' ? !hasSubmitted(row) : rosterFilter === 'IN_PROGRESS' ? row.attempts.some(attempt => attempt.status === 'IN_PROGRESS') : rosterFilter === 'PENDING' ? hasPending(row) : hasSubmitted(row)))}
        columns={[
          { title: 'Học sinh', render: (_, row) => <Space direction="vertical" size={0}><Typography.Text strong>{row.student.name}</Typography.Text><Typography.Text type="secondary">{row.student.code || ''}</Typography.Text></Space> },
          { title: 'Trạng thái', render: (_, row) => hasPending(row) ? <Tag color="orange">Chờ chấm</Tag> : hasSubmitted(row) ? <Tag color="green">Đã nộp</Tag> : row.attempts.length ? <Tag color="blue">Đang làm</Tag> : <Tag>Chưa làm</Tag> },
          { title: 'Lượt làm / Điểm', render: (_, row) => <Space direction="vertical">{row.attempts.map(attempt => <span key={attempt._id}>Lượt {attempt.attemptNumber || 1} · {attempt.status === 'IN_PROGRESS' ? 'Đang làm' : attempt.pendingManualGrading ? 'Chờ chấm' : attempt.score + '/' + attempt.maxScore}</span>)}</Space> },
          { title: 'Thời gian nộp', render: (_, row) => <Space direction="vertical">{row.attempts.filter(attempt => attempt.submittedAt).map(attempt => <span key={attempt._id}>{dayjs(attempt.submittedAt).format('DD/MM/YYYY HH:mm')}</span>)}</Space> },
          { title: 'Thao tác', render: (_, row) => <Space direction="vertical">{row.attempts.filter(attempt => attempt.status !== 'IN_PROGRESS').map(attempt => <Button size="small" key={attempt._id} onClick={() => openEssayGrading({ ...attempt, studentId: row.student })}>{attempt.pendingManualGrading ? 'Chấm lượt ' : rosterExam?.questions?.some(question => question.type === 'ESSAY') ? 'Sửa điểm lượt ' : 'Xem lượt '}{attempt.attemptNumber || 1}</Button>)}</Space> },
        ]} />
    </Space>
  );

  const pageActions = canManage && (
        <Space wrap>
          <Button type="primary" onClick={openExamBuilder}>{activityType === 'HOMEWORK' ? 'Tạo bài tập câu hỏi' : 'Tạo đề thi'}</Button>
          {!course && activityType === 'EXAM' && <ImportExcelButton
            type="exams"
            onDone={load}
            label="Import đề thi (Excel)"
            examOptions={{
              classes,
              subjects,
              requireClass: [ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER].includes(user?.role),
              loading: examOptionsLoading,
              error: examOptionsError,
            }}
          />}
        </Space>
      );

  const activityContent = (<>
      <section className="exam-page-section" aria-labelledby="exam-list-heading">
        {!activityOnly && <Typography.Title id="exam-list-heading" level={2}>Danh sách {label.toLocaleLowerCase('vi')}</Typography.Title>}
        {standalone && focusedExam ? <Card>
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Space wrap><Tag>{focusedExam.questionCount ?? focusedExam.questions?.length ?? 0} câu</Tag>{activityType !== 'HOMEWORK' && <Tag>{focusedExam.durationMinutes} phút/lượt</Tag>}<Tag>Tối đa {focusedExam.maxAttempts} lượt</Tag></Space>
            <Typography.Text>Bắt đầu · {focusedExam.startAt ? dayjs(focusedExam.startAt).format('DD/MM/YYYY HH:mm') : '—'}</Typography.Text>
            <Typography.Text>Kết thúc · {focusedExam.endAt ? dayjs(focusedExam.endAt).format('DD/MM/YYYY HH:mm') : '—'}</Typography.Text>
            {isStudent && hasAttemptsLeft && focusedExam.status === 'PUBLISHED' && (!focusedExam.startAt || new Date(focusedExam.startAt) <= new Date()) && (!focusedExam.endAt || new Date(focusedExam.endAt) > new Date()) ? <Button type="primary" loading={starting} onClick={() => startExam(focusedExam._id)}>{activeAttempt ? 'Tiếp tục làm bài' : 'Làm bài'}</Button> : <Typography.Text type="secondary">{focusedExam.status === 'CLOSED' || (focusedExam.endAt && new Date(focusedExam.endAt) <= new Date()) ? 'Đã kết thúc' : focusedExam.startAt && new Date(focusedExam.startAt) > new Date() ? 'Chưa đến giờ làm bài' : !hasAttemptsLeft ? 'Đã hết lượt làm bài' : 'Xem lịch sử bài làm bên dưới'}</Typography.Text>}
          </Space>
        </Card> : <ExamListTable
          exams={selectedId ? exams.filter(exam => String(exam._id) === String(selectedId)) : exams}
          loading={loading}
          isStudent={isStudent}
          canPublish={canPublish}
          onStartExam={startExam}
          onPublishExam={publishExam}
          onEditExam={editExam}
          onCorrectAnswers={openCorrection}
          onRoster={openRoster}
          onUpdateState={updateState}
        />}
      </section>

      <section className="exam-page-section" aria-labelledby="exam-attempts-heading">
        <Typography.Title id="exam-attempts-heading" level={2}>Lịch sử bài làm</Typography.Title>
        <ExamAttemptsTable
          attempts={selectedId ? attempts.filter(attempt => String(attempt.examId?._id || attempt.examId) === String(selectedId)) : attempts}
          loading={loading}
          canGrade={canPublish}
          onGradeAttempt={openEssayGrading}
          canSync={can(user, 'grades', 'create') && can(user, 'grades', 'update')}
          onSyncAttempt={async attempt => { const result = await syncExamGradeApi(attempt._id); if (result?.EC === 0) { message.success(result.EM); await load(); } else { message.error(result?.EM || 'Chưa ghi được điểm'); await load(); } }}
        />
      </section>
    </>);

  return (<>
    {!createRequest && !(standalone && (open || readOnlyExam)) && (activityOnly ? directRoster ? <Card title="Danh sách học sinh và bài làm">{rosterContent}</Card> : activityContent : <PageShell title={activityType === 'HOMEWORK' ? 'Bài tập câu hỏi' : 'Thi trực tuyến'} description="Quản lý đề thi, theo dõi bài làm và thực hiện bài kiểm tra theo cấu trúc đã giao." actions={pageActions}>{activityContent}</PageShell>)}
      {readOnlyExam && <Card title="Nội dung đề" extra={<Button onClick={() => setReadOnlyExam(null)}>Quay lại danh sách học sinh</Button>}>
        <Space direction="vertical" size="large" style={{ width: '100%' }}>{(readOnlyExam.questions || []).map((question, index) => <div key={question._id} className="exam-attempt-question">
          <Typography.Text strong>Câu {index + 1} · {question.points} điểm</Typography.Text>
          <Typography.Paragraph>{question.prompt}</Typography.Paragraph>
          {(question.options || []).map(option => <Typography.Paragraph key={option.key}>{option.key}. {option.text} {(question.correctKey === option.key || question.correctKeys?.includes(option.key)) && <Tag color="green">Đáp án đúng</Tag>}</Typography.Paragraph>)}
          {(question.statements || []).map((statement, position) => <Typography.Paragraph key={position}>{statement.text} · <Tag color="green">{statement.correctAnswer ? 'Đúng' : 'Sai'}</Tag></Typography.Paragraph>)}
          {!!question.acceptedAnswers?.length && <Typography.Text>Đáp án chấp nhận · {question.acceptedAnswers.join(', ')}</Typography.Text>}
        </div>)}</Space>
      </Card>}
      <ExamAttemptModal
        taking={taking}
        setTaking={setTaking}
        setAttemptId={setAttemptId}
        setDeadlineAt={setDeadlineAt}
        deadlineAt={deadlineAt}
        submit={submit}
        submitting={submitting}
        onExpire={handleExpire}
        answers={answers}
        setAnswers={setAnswers}
      />
      {!activityOnly && <Modal open={!!roster} title={'Theo dõi học sinh · ' + (roster?.exam.title || '')} onCancel={() => setRoster(null)} footer={null} width={900}>{rosterContent}</Modal>}
      <EssayGradingModal open={Boolean(gradingAttempt)} attempt={gradingAttempt} exam={gradingExam} grades={essayGrades} setGrades={setEssayGrades} saving={gradingBusy} onCancel={() => { if (!gradingBusy) { setGradingAttempt(null); setGradingExam(null); } }} onSubmit={saveEssayGrades} />
      {correctionExam && <ExamAnswerCorrectionModal exam={correctionExam} onClose={() => setCorrectionExam(null)} onChanged={async () => { await load(); if (roster && !directRoster) await openRoster(roster.exam, false); onChanged?.(); }} />}
      {(canManage || editing) && open && (
        <Suspense fallback={null}>
          <ExamBuilderModal open={open} setOpen={value => { setOpen(value); if (!value && createRequest) onCancelCreate?.(); }} form={form} draft={draft} classes={classes} subjects={subjects} onSubmit={createExam} saving={savingExam} editing={editing} activityType={activityType} course={course} inline={standalone} />
        </Suspense>
      )}
    </>
  );
};

export default ExamsPage;
