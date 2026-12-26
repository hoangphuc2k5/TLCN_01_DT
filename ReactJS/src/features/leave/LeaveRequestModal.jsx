import { useRef, useState } from 'react';
import { Form, Input, Modal, Select, Typography, message } from 'antd';
import dayjs from 'dayjs';
import { useSelector } from 'react-redux';
import { ROLES } from '../../constants/roles';
import { createLeaveApi, rescheduleMakeupApi } from '../../services/api.service';
import MakeupFields from './MakeupFields';
import TeacherAbsenceFields from './TeacherAbsenceFields';

export default function LeaveRequestModal({ typeOptions = [], slot, onClose, onCreated }) {
  const user = useSelector(state => state.auth.user);
  const [form] = Form.useForm();
  const slotType = ['CANCELLED', 'MAKEUP'].includes(slot?.kind) ? 'MAKEUP_CLASS' : 'TEACHER_ABSENCE';
  const [type, setType] = useState(slot ? slotType : typeOptions[0]?.value);
  const [submitting, setSubmitting] = useState(false);
  const [makeupRefresh, setMakeupRefresh] = useState(0);
  const submitLock = useRef(false);
  const isMakeup = type === 'MAKEUP_CLASS';
  const isReschedulingMakeup = slot?.kind === 'MAKEUP';
  const isTeacherAbsence = type === 'TEACHER_ABSENCE' && [ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER].includes(user?.role);
  const initialValues = { type, ...(slot && isMakeup ? { reason: '', makeup: {
    absenceId: slot.absenceId, timetableId: slot.timetableId,
    originalDate: isReschedulingMakeup ? slot.originalDate : slot.date,
    originalPeriod: isReschedulingMakeup ? slot.originalPeriod : slot.period,
    room: slot.room || (isReschedulingMakeup ? undefined : slot.classId?.room || undefined),
    ...(isReschedulingMakeup ? { date: slot.date } : {}),
  } } : {}) };
  const slotTitle = isReschedulingMakeup ? 'Đề xuất đổi lịch dạy bù' : isMakeup ? 'Đề xuất dạy bù' : 'Xin nghỉ tiết dạy';

  const submit = async values => {
    if (submitLock.current) return;
    const today = dayjs().startOf('day');
    if (slot?.kind === 'REGULAR' && dayjs(slot.date).isBefore(today, 'day')) {
      message.error('Không thể xin nghỉ cho tiết đã qua');
      onClose();
      return;
    }
    if (isTeacherAbsence && !slot && dayjs(values.fromDate).isBefore(today, 'day')) {
      form.setFields([{ name: 'fromDate', errors: ['Không thể xin nghỉ dạy vào ngày đã qua'] }]);
      return;
    }
    if (isMakeup && dayjs(values.makeup?.date).isBefore(today, 'day')) {
      form.setFields([{ name: ['makeup', 'date'], errors: ['Ngày dạy bù không thể ở quá khứ'] }]);
      return;
    }
    submitLock.current = true;
    setSubmitting(true);
    const payload = { type, reason: values.reason.trim(), fromDate: values.fromDate, toDate: values.toDate };
    if (values.studentId) payload.studentId = values.studentId;
    if (isMakeup) {
      payload.makeup = values.makeup;
      payload.fromDate = payload.toDate = values.makeup.date;
    } else if (slot) {
      payload.fromDate = payload.toDate = slot.date;
      payload.absenceScope = 'PERIODS';
      payload.absenceSlots = [{ timetableId: slot.timetableId, date: slot.date, period: slot.period }];
    } else if (isTeacherAbsence) {
      payload.absenceScope = values.absenceScope || 'DAY';
      if (payload.absenceScope === 'PERIODS') {
        payload.absenceSlots = values.absenceSlots;
        payload.toDate = values.fromDate;
      }
    }

    try {
      const result = isReschedulingMakeup
        ? await rescheduleMakeupApi(slot.leaveId, { reason: payload.reason, makeup: payload.makeup })
        : await createLeaveApi(payload);
      if (result?.EC !== 0) throw new Error(result?.EM || 'Gửi đơn thất bại');
      message.success(isReschedulingMakeup ? 'Đã gửi đề xuất đổi lịch, lịch hiện tại giữ nguyên đến khi được duyệt' : slot ? 'Đã gửi đơn và đang chờ duyệt' : result.EM);
      onClose();
      onCreated?.();
    } catch (error) {
      message.error(error.message || 'Gửi đơn thất bại. Vui lòng thử lại.');
      setMakeupRefresh(count => count + 1);
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  return <Modal open title={slot ? slotTitle : 'Gửi đơn từ'} confirmLoading={submitting} maskClosable={!submitting}
    {...(slot ? { okText: 'Gửi đơn', cancelText: 'Đóng' } : {})}
    onCancel={() => { if (!submitLock.current) onClose(); }} onOk={() => form.submit()}>
    {slot && <Typography.Paragraph strong>
      Tiết {slot.period} ngày {dayjs(slot.date).format('DD/MM/YYYY')} · {slot.classId?.name} · {slot.subjectId?.name}
    </Typography.Paragraph>}
    <Form form={form} layout="vertical" initialValues={initialValues} disabled={submitting} onFinish={submit}>
      {!slot && <Form.Item name="type" label="Loại đơn" rules={[{ required: true }]}>
        <Select options={typeOptions} disabled={typeOptions.length <= 1} onChange={value => {
          setType(value);
          form.setFieldsValue({ makeup: undefined, makeupSource: undefined, absenceScope: 'DAY', absenceSlots: [], absenceChoices: [] });
        }} />
      </Form.Item>}
      {user?.role === ROLES.PARENT && <Form.Item name="studentId" label="Con em" rules={[{ required: true }]}>
        <Select options={(user.parentOf || []).map(child => ({ value: child?._id ?? child, label: child?.name ?? child?._id ?? child }))} />
      </Form.Item>}
      <Form.Item name="reason" label="Lý do" rules={[{ required: true, whitespace: true, message: 'Nhập lý do gửi đơn' }]}>
        <Input.TextArea rows={3} />
      </Form.Item>
      {isMakeup && <MakeupFields form={form} teacherId={user?._id} refresh={makeupRefresh} sourceSlot={slot}
        rescheduleLeaveId={isReschedulingMakeup ? slot.leaveId : undefined} />}
      {!slot && (isTeacherAbsence ? <TeacherAbsenceFields form={form} teacherId={user?._id} /> : !isMakeup && <>
        <Form.Item name="fromDate" label="Từ ngày" rules={[{ required: true }]}><Input type="date" /></Form.Item>
        <Form.Item name="toDate" label="Đến ngày" rules={[{ required: true }]}><Input type="date" /></Form.Item>
      </>)}
    </Form>
  </Modal>;
}
