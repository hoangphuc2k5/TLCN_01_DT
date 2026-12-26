import { Alert, Button, Divider, Form, Input, InputNumber, Select, Space, Switch, message } from 'antd';
import { useState } from 'react';
import ExamAttemptModal from './ExamAttemptModal';
import { ExamQuestions } from './ExamQuestions';
import ActivityFormSurface from '../../components/layout/ActivityFormSurface';
import ExamQuestionInputTabs from './ExamQuestionInputTabs';
import ExamQuestionList from './ExamQuestionList';
import ExamSectionsEditor from './ExamSectionsEditor';
import useTeachingScope from '../../hooks/useTeachingScope';
import GradeTargetField from '../../components/GradeTargetField';

const createCustomSections = () => [{ key: `section_${Date.now()}`, title: 'Phần 1', instructions: '', order: 0, questionType: null }];
const createThptSections = () => [
  { key: 'thpt_part_1', title: 'Phần I - Trắc nghiệm nhiều lựa chọn', instructions: '', order: 0, questionType: 'MCQ' },
  { key: 'thpt_part_2', title: 'Phần II - Trắc nghiệm Đúng/Sai', instructions: '', order: 1, questionType: 'TRUE_FALSE_4' },
  { key: 'thpt_part_3', title: 'Phần III - Trả lời ngắn', instructions: '', order: 2, questionType: 'SHORT_ANSWER' },
];

const ExamBuilderModal = ({ open, setOpen, form, draft, classes, subjects, onSubmit, saving, editing, activityType, course, inline }) => {
  const [preview, setPreview] = useState(null);
  const [previewAnswers, setPreviewAnswers] = useState({});
  const activityName = activityType === 'HOMEWORK' ? 'bài tập' : 'đề thi';
  const teaching = useTeachingScope({ form, classes, subjects, enabled: open, course });
  const gradeTarget = Form.useWatch('gradeTarget', form);
  const handleFinish = values => {
    if (!draft.questions.length) {
      return message.error('Vui lòng thêm ít nhất 1 câu hỏi cho đề thi (từ file Excel, dán văn bản hoặc thêm thủ công)');
    }
    return onSubmit(values);
  };

  return (
    <>
    <ActivityFormSurface inline={inline}
      open={open}
      title={(editing ? 'Chỉnh sửa ' : 'Tạo ') + activityName}
      onCancel={() => setOpen(false)}
      onOk={() => form.submit()}
      okButtonProps={{ disabled: teaching.blocked }}
      confirmLoading={saving}
      okText={course || editing ? 'Lưu nháp' : 'Tạo đề thi'}
      cancelText="Hủy"
      width={840}
      destroyOnHidden
    >
      <Form form={form} name="assessment-builder" layout="vertical" onFinish={handleFinish}>
        {teaching.notice && <Alert type="warning" showIcon message={teaching.notice} />}
        <GradeTargetField exam disabled={saving} />
        <Space className="exam-builder__metadata" size="middle" wrap>
          <Form.Item
            name="title"
            label="Tiêu đề đề thi"
            rules={[{ required: true, message: 'Vui lòng nhập tiêu đề đề thi' }]}
          >
            <Input placeholder="VD: Kiểm tra 1 tiết - Môn Toán HK1" />
          </Form.Item>
          <Form.Item name="classId" label="Lớp học" rules={[{ required: teaching.restricted || !!gradeTarget, message: 'Vui lòng chọn lớp được phân công' }, { validator: teaching.validator('classId') }]}>
            <Select allowClear placeholder="Chọn lớp" loading={teaching.loading} disabled={!!course || teaching.blocked} onChange={teaching.changeClass} options={teaching.classes.map(item => ({ value: item._id, label: item.name }))} />
          </Form.Item>
          <Form.Item name="subjectId" label="Môn học" rules={[{ required: !!gradeTarget, message: 'Vui lòng chọn môn để ghi điểm' }, { validator: teaching.validator('subjectId') }]}>
            <Select allowClear placeholder="Chọn môn" loading={teaching.loading} disabled={!!course || teaching.blocked} options={teaching.subjects.map(item => ({ value: item._id, label: item.name }))} />
          </Form.Item>
          {activityType !== 'HOMEWORK' && <Form.Item
            name="durationMinutes"
            label="Thời gian (phút)"
            initialValue={45}
            rules={[{ required: true }]}
          >
            <InputNumber min={1} max={1440} style={{ width: '100%' }} />
          </Form.Item>}
          <Form.Item name="startAt" label="Thời gian bắt đầu" rules={[{ required: true }]}><Input type="datetime-local" /></Form.Item>
          <Form.Item name="endAt" label="Thời gian kết thúc" dependencies={['startAt']} rules={[{ required: true }, ({ getFieldValue }) => ({ validator(_, value) { return !value || !getFieldValue('startAt') || new Date(value) > new Date(getFieldValue('startAt')) ? Promise.resolve() : Promise.reject(new Error('Kết thúc phải sau bắt đầu')); } })]}><Input type="datetime-local" /></Form.Item>
          <Form.Item name="maxAttempts" label="Số lượt làm" rules={[{ required: true }]}><InputNumber min={1} max={10} /></Form.Item>
          <Form.Item name="shuffleQuestions" label="Trộn câu" valuePropName="checked"><Switch /></Form.Item>
          <Form.Item name="showResults" label="Hiện kết quả sau khi chấm" valuePropName="checked"><Switch /></Form.Item>
        </Space>

        <Form.Item label="Cấu trúc đề" className="exam-builder__template">
          <Select
            value={draft.template}
            onChange={value => {
              if (draft.questions.length) return message.warning('Chọn cấu trúc đề trước khi thêm câu hỏi');
              draft.setTemplate(value);
              draft.setSections(value === 'THPT_2025' ? createThptSections() : createCustomSections());
              draft.setManualType('MCQ');
              draft.manualForm.setFieldsValue({
                type: 'MCQ',
                sectionKey: value === 'THPT_2025' ? 'thpt_part_1' : undefined,
                points: 0.25,
              });
            }}
            options={[
              { value: 'CUSTOM', label: 'Đề tự thiết kế' },
              { value: 'THPT_2025', label: 'Mẫu cấu trúc THPT' },
            ]}
          />
        </Form.Item>

        <ExamSectionsEditor
          template={draft.template}
          sections={draft.sections}
          setSections={draft.setSections}
          questions={draft.questions}
          totalPoints={draft.totalPoints}
        />

        <Divider>Phương thức thêm câu hỏi vào đề</Divider>
        <ExamQuestionInputTabs draft={draft} />
        <ExamQuestionList draft={draft} />
        <Button disabled={!draft.questions.length} onClick={() => { setPreviewAnswers({}); setPreview({ title: form.getFieldValue('title') || 'Xem trước đề', sections: draft.sections, questions: draft.questions.map(question => ({ ...question, _id: question._id || question._tempId })) }); }}>Xem trước đề</Button>
      </Form>
    </ActivityFormSurface>
    {inline ? <ActivityFormSurface inline open={!!preview} title="Xem trước đề" onCancel={() => setPreview(null)} cancelText="Đóng xem trước"><ExamQuestions exam={preview} answers={previewAnswers} setAnswers={setPreviewAnswers} /></ActivityFormSurface> : <ExamAttemptModal taking={preview} setTaking={setPreview} setAttemptId={() => {}} setDeadlineAt={() => {}} answers={previewAnswers} setAnswers={setPreviewAnswers} submit={() => setPreview(null)} preview />}
    </>
  );
};

export default ExamBuilderModal;
