import { Checkbox, Input, Radio, Typography } from 'antd';

export function questionGroups(exam) {
  const questions = exam?.questions || [];
  if (!exam?.sections?.length) return [{ key: 'default', title: '', instructions: '', questions }];
  const sectionKeys = new Set(exam.sections.map(section => section.key));
  const grouped = [...exam.sections].sort((a, b) => a.order - b.order)
    .map(section => ({ ...section, questions: questions.filter(question => question.sectionKey === section.key) }));
  const unsectioned = questions.filter(question => !sectionKeys.has(question.sectionKey));
  if (unsectioned.length) grouped.push({ key: 'unsectioned', title: 'Câu hỏi khác', instructions: '', questions: unsectioned });
  return grouped;
}

export function answerStatus(question, answer = {}) {
  if (question.type === 'MCQ') return answer.answerKey ? 'answered' : 'unanswered';
  if (question.type === 'MCQ_MULTI') return answer.answerKeys?.length ? 'answered' : 'unanswered';
  if (question.type === 'TRUE_FALSE_4') {
    const count = (answer.answerFlags || []).filter(flag => typeof flag === 'boolean').length;
    return count === (question.statements || []).length && count > 0 ? 'answered' : count ? 'partial' : 'unanswered';
  }
  return String(answer.answerText || '').trim() ? 'answered' : 'unanswered';
}

export function ExamQuestion({ question, number, answer = {}, onChange }) {
  return <div className="exam-attempt-question">
    <div className="exam-attempt-question__prompt">
      <strong>Câu {number}. ({question.points}đ)</strong> {question.prompt}
    </div>
    {question.type === 'MCQ' && <Radio.Group style={{ marginTop: 8 }} onChange={event => onChange({ answerKey: event.target.value })} value={answer.answerKey}>
      {(question.options || []).map(option => <Radio key={option.key} value={option.key} className="exam-attempt-choice">{option.key}. {option.text}</Radio>)}
    </Radio.Group>}
    {question.type === 'MCQ_MULTI' && <Checkbox.Group style={{ marginTop: 8, display: 'grid', gap: 8 }} onChange={answerKeys => onChange({ answerKeys })} value={answer.answerKeys || []}>
      {(question.options || []).map(option => <Checkbox key={option.key} value={option.key}>{option.key}. {option.text}</Checkbox>)}
    </Checkbox.Group>}
    {question.type === 'TRUE_FALSE_4' && <div className="exam-attempt-true-false">
      {(question.statements || []).map((statement, index) => <div className="exam-attempt-true-false__row" key={index}>
        <span><strong>{String.fromCharCode(97 + index)}.</strong> {statement.text}</span>
        <Radio.Group aria-label={'Câu ' + number + ', ý ' + String.fromCharCode(97 + index)} value={answer.answerFlags?.[index]} onChange={event => {
          const answerFlags = [...(answer.answerFlags || [])];
          answerFlags[index] = event.target.value;
          onChange({ answerFlags });
        }}>
          <Radio value>Đúng</Radio><Radio value={false}>Sai</Radio>
        </Radio.Group>
      </div>)}
    </div>}
    {(question.type === 'SHORT_ANSWER' || question.type === 'ESSAY') && <Input.TextArea aria-label={'Trả lời câu ' + number} style={{ marginTop: 8 }} rows={question.type === 'ESSAY' ? 5 : 2} value={answer.answerText || ''} onChange={event => onChange({ answerText: event.target.value })} maxLength={20000} showCount />}
  </div>;
}

export function ExamQuestions({ exam, answers, setAnswers, sectionNumbering = false }) {
  let number = 0;
  return questionGroups(exam).map(section => <section key={section.key} aria-label={section.title || 'Câu hỏi'} className="exam-attempt-section">
    {section.title && <Typography.Title level={5}>{section.title}</Typography.Title>}
    {section.instructions && <Typography.Paragraph type="secondary">{section.instructions}</Typography.Paragraph>}
    {section.questions.map((question, index) => <ExamQuestion key={question._id} number={sectionNumbering ? index + 1 : ++number} question={question} answer={answers[question._id]} onChange={patch => setAnswers(previous => ({ ...previous, [question._id]: { ...previous[question._id], ...patch } }))} />)}
  </section>);
}
