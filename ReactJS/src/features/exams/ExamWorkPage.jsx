import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useBlocker, useNavigate } from 'react-router-dom';
import { Alert, Button, Card, Progress, Skeleton, Space, Typography, message } from 'antd';
import { ArrowLeftOutlined, FlagOutlined, LeftOutlined, RightOutlined } from '@ant-design/icons';
import { getExamApi, getAttemptsApi, saveAttemptDraftApi, submitAttemptApi } from '../../services/api/learning.api';
import { answerStatus, ExamQuestion, questionGroups } from './ExamQuestions';
import { buildAttemptAnswers } from './exam-question.utils';
import { ExamCountdown } from './ExamAttemptModal';
import './exams.css';

const statusLabels = { answered: 'Đã làm', unanswered: 'Chưa làm', partial: 'Chưa hoàn thành' };
const restoreAnswers = attempt => Object.fromEntries((attempt.answers || []).map(answer => [String(answer.questionId), answer]));

function ExamWork({ exam, attempt, detailPath }) {
  const navigate = useNavigate();
  const questionList = useMemo(() => {
    const order = new Map((attempt.questionOrder || []).map((id, index) => [String(id), index]));
    const sorted = [...(exam.questions || [])].sort((left, right) => (order.get(String(left._id)) ?? 0) - (order.get(String(right._id)) ?? 0));
    return questionGroups({ ...exam, questions: sorted }).flatMap(section => section.questions.map(question => ({ question, section })));
  }, [exam, attempt]);
  const [answers, setAnswers] = useState(() => restoreAnswers(attempt));
  const [marked, setMarked] = useState(() => (attempt.markedQuestionIds || []).map(String));
  const [index, setIndex] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [saveStatus, setSaveStatus] = useState('saved');
  const [saveError, setSaveError] = useState('');
  const [leaving, setLeaving] = useState(false);
  const formSnapshot = useRef({ answers, marked, revision: 0 });
  const lastSaved = useRef(0);
  const queue = useRef(Promise.resolve(true));
  const timerRef = useRef(null);
  const submitLock = useRef(false);
  const deadline = attempt.expiresAt ? new Date(attempt.expiresAt).getTime() : null;
  const current = questionList[index];
  const answered = questionList.filter(({ question }) => answerStatus(question, answers[question._id]) === 'answered').length;

  const save = useCallback(() => {
    const snapshot = formSnapshot.current;
    queue.current = queue.current.catch(() => false).then(async () => {
      if (snapshot.revision <= lastSaved.current) return true;
      setSaveStatus('saving');
      try {
        const response = await saveAttemptDraftApi(attempt._id, buildAttemptAnswers(exam.questions || [], snapshot.answers), snapshot.marked);
        if (response?.EC !== 0) throw new Error(response?.EM || 'Không lưu được bài làm');
        lastSaved.current = snapshot.revision;
        setSaveError('');
        setSaveStatus(formSnapshot.current.revision === lastSaved.current ? 'saved' : 'dirty');
        return true;
      } catch (error) {
        setSaveStatus('error');
        setSaveError(error.message || 'Không lưu được bài làm');
        return false;
      }
    });
    return queue.current;
  }, [attempt._id, exam.questions]);

  const scheduleSave = () => {
    window.clearTimeout(timerRef.current);
    setSaveStatus('dirty');
    timerRef.current = window.setTimeout(() => { if (!submitLock.current) save(); }, 400);
  };
  const updateAnswer = (questionId, patch) => {
    const next = { ...formSnapshot.current.answers, [questionId]: { ...formSnapshot.current.answers[questionId], ...patch } };
    formSnapshot.current = { ...formSnapshot.current, answers: next, revision: formSnapshot.current.revision + 1 };
    setAnswers(next);
    scheduleSave();
  };
  const toggleMark = questionId => {
    const selected = formSnapshot.current.marked;
    const next = selected.includes(questionId) ? selected.filter(id => id !== questionId) : [...selected, questionId];
    formSnapshot.current = { ...formSnapshot.current, marked: next, revision: formSnapshot.current.revision + 1 };
    setMarked(next);
    scheduleSave();
  };
  useEffect(() => {
    const warn = event => {
      if (formSnapshot.current.revision !== lastSaved.current && !submitLock.current) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => { window.clearTimeout(timerRef.current); window.removeEventListener('beforeunload', warn); };
  }, []);

  const blocker = useBlocker(({ currentLocation, nextLocation }) => currentLocation.pathname !== nextLocation.pathname && !submitLock.current && formSnapshot.current.revision !== lastSaved.current);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    window.clearTimeout(timerRef.current);
    setLeaving(true);
    save().then(success => { setLeaving(false); if (success) blocker.proceed(); else blocker.reset(); });
  }, [blocker, save]);

  const leave = async () => {
    if (submitLock.current || leaving) return;
    setLeaving(true);
    window.clearTimeout(timerRef.current);
    const success = await save();
    setLeaving(false);
    if (success) navigate(detailPath);
  };

  const submit = useCallback(async (expired = false) => {
    if (submitLock.current) return;
    submitLock.current = true;
    setSubmitting(true);
    setConfirming(false);
    window.clearTimeout(timerRef.current);
    const finish = () => {
      lastSaved.current = formSnapshot.current.revision;
      message.success(expired ? 'Đã hết giờ, bài làm đã được ghi nhận' : 'Nộp bài thành công');
      navigate(detailPath, { replace: true });
    };
    try {
      if (!expired && !await save()) throw new Error('Chưa lưu được bài làm. Vui lòng thử lại.');
      if (expired) await queue.current.catch(() => false);
      const result = await submitAttemptApi(attempt._id, buildAttemptAnswers(exam.questions || [], formSnapshot.current.answers));
      if (result?.EC !== 0) throw new Error(result?.EM || 'Không nộp được bài');
      finish();
    } catch (error) {
      // A deadline or an earlier request may already have finalized the attempt.
      try {
        const history = await getAttemptsApi({ examId: exam._id, activityType: 'ALL' });
        const existing = history?.data?.find(row => String(row._id) === String(attempt._id));
        if (existing && existing.status !== 'IN_PROGRESS') return finish();
      } catch { /* Keep the current answers available for a retry. */ }
      message.error(error.message || 'Không nộp được bài');
      submitLock.current = false;
      setSubmitting(false);
    }
  }, [attempt._id, detailPath, exam._id, exam.questions, navigate, save]);
  const expire = useCallback(() => submit(true), [submit]);

  if (!current) return <Alert type="error" showIcon message="Không có câu hỏi trong đề" action={<Link to={detailPath}>Quay lại</Link>} />;
  const questionId = String(current.question._id);
  return <div className="exam-work-page">
    <div className="exam-work-header">
      <Button type="link" icon={<ArrowLeftOutlined />} onClick={leave} loading={leaving} disabled={submitting}>Lưu và thoát</Button>
      <Typography.Title level={2}>{exam.title}</Typography.Title>
      <Space wrap size="large">
        <ExamCountdown deadlineAt={deadline} onExpire={expire} />
        <Typography.Text role="status" type={saveStatus === 'error' ? 'danger' : 'secondary'}>{{ saved: 'Đã lưu bài', dirty: 'Có thay đổi chưa lưu', saving: 'Đang lưu…', error: 'Chưa lưu được' }[saveStatus]}</Typography.Text>
      </Space>
    </div>
    {saveError && <Alert type="error" showIcon message={saveError} action={<Button onClick={save} disabled={submitting}>Lưu lại</Button>} />}
    <div className="exam-work-layout">
      <Card className="exam-work-question" title={current.section.title || 'Câu hỏi'} extra={<Typography.Text type="secondary">{index + 1}/{questionList.length}</Typography.Text>}>
        {current.section.instructions && <Typography.Paragraph type="secondary">{current.section.instructions}</Typography.Paragraph>}
        <fieldset disabled={submitting || leaving} className="exam-work-fieldset">
          <ExamQuestion question={current.question} number={index + 1} answer={answers[questionId]} onChange={patch => updateAnswer(questionId, patch)} />
        </fieldset>
        <div className="exam-work-controls">
          <Button icon={<FlagOutlined />} type={marked.includes(questionId) ? 'primary' : 'default'} onClick={() => toggleMark(questionId)} disabled={submitting || leaving} aria-pressed={marked.includes(questionId)}>{marked.includes(questionId) ? 'Bỏ đánh dấu' : 'Đánh dấu xem lại'}</Button>
          <Space wrap>
            <Button icon={<LeftOutlined />} disabled={index === 0 || submitting} onClick={() => setIndex(value => value - 1)}>Câu trước</Button>
            <Button icon={<RightOutlined />} disabled={index === questionList.length - 1 || submitting} onClick={() => setIndex(value => value + 1)}>Câu tiếp</Button>
          </Space>
        </div>
      </Card>
      <Card className="exam-work-navigation" title="Danh sách câu hỏi">
        <Typography.Text strong>{answered}/{questionList.length} câu đã làm</Typography.Text>
        <Progress percent={Math.round(answered * 100 / questionList.length)} showInfo={false} />
        <div className="exam-question-grid" aria-label="Đi tới câu hỏi">
          {questionList.map(({ question }, position) => {
            const id = String(question._id);
            const status = answerStatus(question, answers[id]);
            const flagged = marked.includes(id);
            return <button type="button" key={id} className={'question-nav-button ' + status + (position === index ? ' current' : '')} aria-label={'Câu ' + (position + 1) + ', ' + statusLabels[status] + (flagged ? ', Đã đánh dấu' : '')} aria-current={position === index ? 'step' : undefined} onClick={() => setIndex(position)} disabled={submitting}>
              <span>{position + 1}</span>{flagged && <FlagOutlined className="question-nav-flag" />}{status === 'answered' && <span className="question-nav-check" aria-hidden="true">✓</span>}
            </button>;
          })}
        </div>
        <div className="exam-work-legend">
          {Object.entries(statusLabels).map(([status, label]) => <span key={status}><i className={'question-legend-swatch ' + status} />{label}</span>)}
          <span><FlagOutlined /> Đã đánh dấu ({marked.length})</span>
        </div>
        {confirming ? <Alert type="warning" showIcon message="Xác nhận nộp bài?" description={<><p>{questionList.length - answered} câu chưa hoàn thành · {marked.length} câu đánh dấu.</p><Space wrap><Button type="primary" onClick={() => submit()} loading={submitting}>Xác nhận nộp</Button><Button onClick={() => setConfirming(false)}>Tiếp tục làm</Button></Space></>} /> : <Button block type="primary" onClick={() => setConfirming(true)} loading={submitting} disabled={leaving}>Nộp bài</Button>}
      </Card>
    </div>
  </div>;
}

export default function ExamWorkPage({ course, item, attemptId, detailPath }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [detail, history] = await Promise.all([
          getExamApi(item.resourceId),
          getAttemptsApi({ examId: item.resourceId, classId: course.classId, subjectId: course.subjectId, academicYearId: course.academicYearId, activityType: 'ALL' }),
        ]);
        if (detail?.EC !== 0 || history?.EC !== 0) throw new Error(detail?.EM || history?.EM || 'Không tải được bài làm');
        const attempt = history.data.find(row => String(row._id) === attemptId);
        if (!attempt || attempt.status !== 'IN_PROGRESS') throw new Error('Bài làm đã nộp, hết giờ hoặc không còn khả dụng');
        if (!cancelled) setData({ exam: detail.data, attempt });
      } catch (reason) { if (!cancelled) setError(reason.message || 'Không tải được bài làm'); }
    })();
    return () => { cancelled = true; };
  }, [attemptId, course, item]);
  if (error) return <Alert type="warning" showIcon message={error} action={<Link to={detailPath}>Về trang hoạt động</Link>} />;
  if (!data) return <Skeleton active paragraph={{ rows: 7 }} />;
  return <ExamWork {...data} detailPath={detailPath} />;
}
