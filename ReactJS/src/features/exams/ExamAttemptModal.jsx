import { memo, useEffect, useState } from 'react';
import { Modal } from 'antd';
import { ExamQuestions } from './ExamQuestions';

const formatRemaining = (seconds) => {
  if (seconds == null) return '--:--';
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
};

export const ExamCountdown = ({ deadlineAt, onExpire }) => {
  const [remainingSeconds, setRemainingSeconds] = useState(() =>
    deadlineAt ? Math.max(0, Math.ceil((deadlineAt - Date.now()) / 1000)) : null
  );

  useEffect(() => {
    if (!deadlineAt) {
      setRemainingSeconds(null);
      return undefined;
    }
    let expired = false;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((deadlineAt - Date.now()) / 1000));
      setRemainingSeconds(seconds);
      if (seconds === 0 && !expired) {
        expired = true;
        onExpire?.();
        return true;
      }
      return false;
    };
    if (tick()) return undefined;
    const timer = window.setInterval(() => {
      if (tick()) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [deadlineAt, onExpire]);

  return (
    <div
      style={{
        marginBottom: 16,
        fontWeight: 600,
        color: remainingSeconds != null && remainingSeconds <= 60 ? '#cf1322' : undefined,
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      Thời gian còn lại: {formatRemaining(remainingSeconds)}
    </div>
  );
};

const ExamAttemptModal = ({ taking, setTaking, setAttemptId, setDeadlineAt, deadlineAt, submit, submitting, onExpire, answers, setAnswers, preview = false }) => (
  <Modal
    open={Boolean(taking)}
    title={taking?.title}
    destroyOnHidden
    onCancel={() => {
      setTaking(null);
      setAttemptId(null);
      setDeadlineAt(null);
    }}
    onOk={submit}
    confirmLoading={submitting}
    okText={preview ? 'Đóng xem trước' : 'Nộp bài'}
    zIndex={preview ? 1100 : undefined}
    width={760}
  >
    {taking && !preview && <ExamCountdown deadlineAt={deadlineAt} onExpire={onExpire} />}
    {taking && <ExamQuestions exam={taking} answers={answers} setAnswers={setAnswers} sectionNumbering />}
  </Modal>
);

export default memo(ExamAttemptModal);