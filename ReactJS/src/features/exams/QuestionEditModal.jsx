import { Form, Input, InputNumber, Modal, Select } from 'antd';

const QuestionEditModal = ({ question, onClose, onSave }) => {
  const [form] = Form.useForm();
  if (!question) return null;
  const isChoice = ['MCQ', 'MCQ_MULTI'].includes(question.type);
  return <Modal open title="Chỉnh sửa câu hỏi" onCancel={onClose} onOk={() => form.submit()} destroyOnHidden zIndex={1100}>
    <Form form={form} name="assessment-question-edit" layout="vertical" initialValues={{ ...question, acceptedAnswers: (question.acceptedAnswers || []).join('\n') }} onFinish={values => {
      onSave({ ...values, ...(question.type === 'SHORT_ANSWER' ? { acceptedAnswers: values.acceptedAnswers.split(/\r?\n/).map(value => value.trim()).filter(Boolean) } : {}) });
      onClose();
    }}>
      <Form.Item name="prompt" label="Nội dung câu hỏi" rules={[{ required: true, whitespace: true }]}><Input.TextArea rows={4} /></Form.Item>
      <Form.Item name="points" label="Điểm" rules={[{ required: true }]}><InputNumber min={0.01} max={100} /></Form.Item>
      {isChoice && <>
        {(question.options || []).map((option, index) => <div key={option.key}>
          <Form.Item name={['options', index, 'key']} hidden><Input /></Form.Item>
          <Form.Item name={['options', index, 'text']} label={'Phương án ' + option.key} rules={[{ required: true, whitespace: true }]}><Input /></Form.Item>
        </div>)}
        <Form.Item name={question.type === 'MCQ' ? 'correctKey' : 'correctKeys'} label="Đáp án đúng" rules={[{ required: true }]}>
          <Select mode={question.type === 'MCQ_MULTI' ? 'multiple' : undefined} options={(question.options || []).map(option => ({ value: option.key, label: option.key }))} />
        </Form.Item>
      </>}
      {question.type === 'TRUE_FALSE_4' && (question.statements || []).map((_, index) => <div key={index}>
        <Form.Item name={['statements', index, 'text']} label={'Ý ' + (index + 1)} rules={[{ required: true, whitespace: true }]}><Input /></Form.Item>
        <Form.Item name={['statements', index, 'correctAnswer']} label="Đáp án" rules={[{ required: true }]}><Select options={[{ value: true, label: 'Đúng' }, { value: false, label: 'Sai' }]} /></Form.Item>
      </div>)}
      {question.type === 'SHORT_ANSWER' && <Form.Item name="acceptedAnswers" label="Đáp án chấp nhận (mỗi dòng một đáp án)" rules={[{ required: true, whitespace: true }]}><Input.TextArea rows={4} /></Form.Item>}
    </Form>
  </Modal>;
};
export default QuestionEditModal;
