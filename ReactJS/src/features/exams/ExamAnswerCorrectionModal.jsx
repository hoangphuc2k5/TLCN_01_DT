import { useMemo, useRef, useState } from 'react';
import { Alert, Button, Card, Checkbox, Collapse, Form, Input, Modal, Radio, Space, Tag, Typography, message } from 'antd';
import { useSelector } from 'react-redux';
import dayjs from 'dayjs';
import GradeTargetField, { gradeTargetLabel } from '../../components/GradeTargetField';
import { can } from '../../utils/permissions';
import { correctExamAnswersApi } from '../../services/api/learning.api';

function keysOf(question) {
  if (question.type === 'MCQ') return { correctKey: question.correctKey || '' };
  if (question.type === 'MCQ_MULTI') return { correctKeys: [...(question.correctKeys || [])].sort() };
  if (question.type === 'TRUE_FALSE_4') return { correctFlags: (question.statements || []).map(statement => statement.correctAnswer) };
  if (question.type === 'SHORT_ANSWER') return { acceptedAnswers: [...(question.acceptedAnswers || [])] };
  return null;
}

const describeKey = keys => {
  if (!keys) return '—';
  if (keys.correctKey !== undefined) return keys.correctKey;
  if (keys.correctKeys) return keys.correctKeys.join(', ');
  if (keys.correctFlags) return keys.correctFlags.map((flag, index) => String.fromCharCode(97 + index) + ': ' + (flag ? 'Đúng' : 'Sai')).join(' · ');
  return (keys.acceptedAnswers || []).join(' / ');
};

export default function ExamAnswerCorrectionModal({ exam, onClose, onChanged }) {
  const user = useSelector(state => state.auth.user);
  const canSetTarget = can(user, 'grades', 'create') && can(user, 'grades', 'update');
  const questions = (exam.questions || []).filter(question => keysOf(question));
  const [draft, setDraft] = useState(() => Object.fromEntries(questions.map(question => [String(question._id), keysOf(question)])));
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [summary, setSummary] = useState(null);
  const [form] = Form.useForm();
  const savingRef = useRef(false);
  const target = Form.useWatch('gradeTarget', form);
  const changes = useMemo(() => (exam.questions || []).filter(question => keysOf(question) && JSON.stringify(keysOf(question)) !== JSON.stringify(draft[String(question._id)])).map(question => ({ questionId: question._id, ...draft[String(question._id)] })), [exam, draft]);
  const update = (id, value) => setDraft(current => ({ ...current, [String(id)]: value }));
  const selectedTarget = exam.gradeTarget || target;

  const apply = async (retry = false) => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const result = await correctExamAnswersApi(exam._id, retry ? { expectedRevision: summary?.revision ?? exam.answerRevision ?? 0, retrySync: true } : {
        expectedRevision: exam.answerRevision || 0,
        changes: changes.map(change => change.acceptedAnswers ? { ...change, acceptedAnswers: change.acceptedAnswers.map(answer => answer.trim()).filter(Boolean) } : change),
        reason: reason.trim(),
        ...(!exam.gradeTarget && target ? { gradeTarget: target } : {}),
      });
      if (result?.EC !== 0) return message.error(result?.EM || 'Không chấm lại được');
      setSummary(previous => ({ ...previous, ...result.data }));
      if (result.data.syncStatus === 'FAILED') message.warning('Đã chấm lại, còn bài chưa ghi được sổ điểm');
      else message.success(retry ? 'Đã cập nhật sổ điểm' : 'Đã chấm lại bài làm');
      await onChanged?.();
    } catch (error) { message.error(error.message || 'Không thực hiện được chấm lại'); }
    finally { savingRef.current = false; setSaving(false); }
  };

  return <Modal open title="Sửa đáp án và chấm lại" width={880} footer={null} onCancel={() => { if (!savingRef.current) onClose(); }} closable={!saving} maskClosable={!saving} keyboard={!saving}>
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Typography.Title level={4} style={{ margin: 0 }}>{exam.title}</Typography.Title>
      {summary ? <>
        <Alert type={summary.syncStatus === 'FAILED' ? 'warning' : 'success'} showIcon message={summary.submittedCount == null ? 'Kết quả ghi sổ điểm phiên bản ' + summary.revision : 'Đã chấm lại phiên bản đáp án ' + summary.revision}
          description={<Space direction="vertical">
            {summary.submittedCount != null && <span>{summary.submittedCount} bài đã được chấm lại · {summary.changedScoreCount} bài thay đổi điểm</span>}
            {!!summary.pendingManualCount && <span>{summary.pendingManualCount} bài còn chờ chấm tự luận</span>}
            <span>{summary.syncStatus === 'NO_TARGET' ? 'Đề chưa có cột điểm sổ điểm.' : summary.syncStatus === 'WAITING_PUBLICATION' ? 'Điểm sẽ được ghi khi công bố kết quả.' : 'Đã ghi sổ điểm cho ' + summary.syncedStudents + '/' + summary.eligibleStudents + ' học sinh.'}</span>
            {(summary.failed || []).map(failure => <Typography.Text type="danger" key={failure.attemptId}>{failure.error}</Typography.Text>)}
          </Space>} />
        <Space wrap>
          {summary.syncStatus === 'FAILED' && <Button type="primary" loading={saving} onClick={() => apply(true)}>Thử ghi lại sổ điểm</Button>}
          <Button onClick={onClose} disabled={saving}>Đóng</Button>
        </Space>
      </> : <>
        <Alert type="info" showIcon message="Chỉ sửa đáp án của câu chấm tự động" description="Tất cả lượt đã nộp được chấm lại từ câu trả lời đã lưu. Điểm tự luận, nội dung đề, điểm tối đa và thời gian làm bài được giữ nguyên." />
        {exam.gradeTarget ? <Tag color="blue">Sổ điểm · {gradeTargetLabel(exam.gradeTarget)} · HK{exam.gradeTarget.semester}</Tag> : <Form form={form} layout="vertical">
          <Typography.Paragraph type="secondary">Đề chưa có cột điểm. Chọn cột nếu muốn ghi kết quả vào sổ điểm.</Typography.Paragraph>
          <GradeTargetField exam disabled={!canSetTarget || saving || !exam.classId || !exam.subjectId} />
        </Form>}
        {!exam.showResults && <Typography.Text type="secondary">Kết quả chưa công bố. Sổ điểm được cập nhật khi công bố kết quả.</Typography.Text>}
        <div className="exam-answer-correction-list">
          {questions.map(question => {
            const id = String(question._id);
            const value = draft[id];
            const changed = JSON.stringify(value) !== JSON.stringify(keysOf(question));
            const number = exam.questions.findIndex(item => String(item._id) === id) + 1;
            const options = (question.options || []).map(option => ({ value: option.key, label: option.key + '. ' + option.text }));
            return <Card key={id} size="small" title={<Space wrap>Câu {number} · {question.points} điểm {changed && <Tag color="gold">Đã sửa</Tag>}</Space>}>
              <Typography.Paragraph style={{ whiteSpace: 'pre-wrap' }}>{question.prompt}</Typography.Paragraph>
              {question.type === 'MCQ' && <Radio.Group aria-label={'Đáp án câu ' + number} options={options} value={value.correctKey} disabled={saving} onChange={event => update(id, { correctKey: event.target.value })} />}
              {question.type === 'MCQ_MULTI' && <Checkbox.Group aria-label={'Đáp án câu ' + number} options={options} value={value.correctKeys} disabled={saving} onChange={values => update(id, { correctKeys: [...values].sort() })} />}
              {question.type === 'TRUE_FALSE_4' && (question.statements || []).map((statement, index) => <div className="exam-correction-statement" key={index}>
                <span>{String.fromCharCode(97 + index)}. {statement.text}</span>
                <Radio.Group aria-label={'Đáp án câu ' + number + ' ý ' + String.fromCharCode(97 + index)} disabled={saving} value={value.correctFlags[index]} onChange={event => { const flags = [...value.correctFlags]; flags[index] = event.target.value; update(id, { correctFlags: flags }); }}><Radio value>Đúng</Radio><Radio value={false}>Sai</Radio></Radio.Group>
              </div>)}
              {question.type === 'SHORT_ANSWER' && <Input.TextArea aria-label={'Đáp án câu ' + number} rows={3} disabled={saving} value={value.acceptedAnswers.join('\n')} placeholder="Mỗi đáp án hợp lệ trên một dòng" onChange={event => update(id, { acceptedAnswers: event.target.value.split('\n') })} />}
              {changed && <Typography.Text type="secondary">Đáp án trước · {describeKey(keysOf(question))}</Typography.Text>}
            </Card>;
          })}
          {!questions.length && <Typography.Text type="secondary">Đề không có câu chấm tự động.</Typography.Text>}
        </div>
        <label htmlFor="correction-reason">Lý do sửa đáp án</label>
        <Input.TextArea id="correction-reason" value={reason} onChange={event => setReason(event.target.value)} disabled={saving} maxLength={500} rows={2} placeholder="Ví dụ: đáp án chính thức được điều chỉnh" />
        <Space wrap>
          <Button type="primary" loading={saving} disabled={!changes.length && !(!exam.gradeTarget && selectedTarget)} onClick={() => apply()}>Chấm lại toàn bộ ({changes.length} câu sửa)</Button>
          {!!exam.answerRevision && exam.gradeTarget && exam.showResults && <Button loading={saving} disabled={!!changes.length} onClick={() => apply(true)}>Thử ghi lại sổ điểm</Button>}
          <Button onClick={onClose} disabled={saving}>Hủy</Button>
        </Space>
      </>}
      {!!exam.answerCorrections?.length && <Collapse items={[{ key: 'history', label: 'Lịch sử sửa đáp án (' + exam.answerCorrections.length + ')', children: <Space direction="vertical" style={{ width: '100%' }}>
        {[...exam.answerCorrections].reverse().map(entry => <Card size="small" key={entry.revision} title={'Lần ' + entry.revision + ' · ' + dayjs(entry.correctedAt).format('DD/MM/YYYY HH:mm')}>
          <Typography.Paragraph>{entry.correctedBy?.name || 'Giáo viên'} · {entry.reason || 'Sửa đáp án'} · {entry.submittedCount} bài, {entry.changedScoreCount} thay đổi điểm</Typography.Paragraph>
          {(entry.changes || []).map(change => <Typography.Paragraph key={String(change.questionId)}>Câu {exam.questions.findIndex(question => String(question._id) === String(change.questionId)) + 1} · {describeKey(change.before)} → {describeKey(change.after)}</Typography.Paragraph>)}
          {entry.gradeTargetAdded && <Typography.Text>Đã chọn cột {gradeTargetLabel(entry.gradeTargetAdded)} · HK{entry.gradeTargetAdded.semester}</Typography.Text>}
        </Card>)}
      </Space> }]} />}
    </Space>
  </Modal>;
}
