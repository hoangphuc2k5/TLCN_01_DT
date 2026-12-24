import { useEffect, useState } from 'react';
import { Alert, Button, Form, Input, Select } from 'antd';
import dayjs from 'dayjs';
import { getAssignmentsApi, getDatedScheduleApi } from '../../services/api.service';

const id = value => String(value?._id || value || '');

export default function TeacherAbsenceFields({ form, teacherId }) {
  const scope = Form.useWatch('absenceScope', form) || 'DAY';
  const date = Form.useWatch('fromDate', form);
  const today = dayjs().format('YYYY-MM-DD');
  const [state, setState] = useState({ loading: false, slots: [], error: false });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    form.setFieldsValue({ absenceChoices: [], absenceSlots: [] });
    if (scope !== 'PERIODS' || !date) return undefined;
    let active = true;
    setState({ loading: true, slots: [], error: false });
    Promise.all([getDatedScheduleApi({ fromDate: date, toDate: date, teacherId }), getAssignmentsApi()]).then(([schedule, assignments]) => {
      if (schedule?.EC !== 0 || assignments?.EC !== 0) throw new Error('schedule');
      const slots = (schedule.data || []).filter(s => s.kind === 'REGULAR' && id(s.teacherId) === id(teacherId)
        && (assignments.data || []).some(a => id(a.teacherId) === id(teacherId) && id(a.classId) === id(s.classId)
          && id(a.subjectId) === id(s.subjectId) && id(a.academicYearId) === id(s.academicYearId)));
      if (active) setState({ loading: false, slots, error: false });
    }).catch(() => { if (active) setState({ loading: false, slots: [], error: true }); });
    return () => { active = false; };
  }, [scope, date, teacherId, form, retry]);
  return <>
    <Form.Item name="absenceScope" label="Phạm vi nghỉ" initialValue="DAY">
      <Select options={[{ value: 'DAY', label: 'Cả ngày / khoảng ngày' }, { value: 'PERIODS', label: 'Theo tiết dạy' }]} />
    </Form.Item>
    <Form.Item name="fromDate" label={scope === 'PERIODS' ? 'Ngày nghỉ' : 'Từ ngày'} rules={[{ required: true, message: 'Chọn ngày nghỉ' }]}>
      <Input type="date" min={today} />
    </Form.Item>
    {scope === 'DAY' ? <Form.Item name="toDate" label="Đến ngày" rules={[{ required: true, message: 'Chọn ngày kết thúc' }]}>
      <Input type="date" min={date || today} />
    </Form.Item> : <>
      <Form.Item name="absenceSlots" hidden><Input /></Form.Item>
      {state.error && <Alert type="error" showIcon message="Không tải được tiết dạy. Vui lòng thử lại." action={<Button onClick={() => setRetry(v => v + 1)}>Thử lại</Button>} style={{ marginBottom: 12 }} />}
      <Form.Item name="absenceChoices" label="Tiết muốn nghỉ" rules={[{ required: true, type: 'array', min: 1, message: 'Chọn ít nhất một tiết muốn nghỉ' }, {
        validator: async (_rule, values) => {
          if (state.loading || state.error) throw new Error('Chưa tải được lịch dạy');
          if ((values || []).some(key => !state.slots.some(s => s.key === key))) throw new Error('Tiết nghỉ không còn thuộc ngày đã chọn');
        },
      }]}>
        <Select mode="multiple" loading={state.loading} disabled={!date || state.loading || state.error} placeholder="Chọn một hoặc nhiều tiết"
          notFoundContent="Không có tiết dạy có thể xin nghỉ trong ngày này"
          options={state.slots.map(s => ({ value: s.key, label: `Tiết ${s.period} · ${s.classId?.name} · ${s.subjectId?.name}` }))}
          onChange={keys => form.setFieldValue('absenceSlots', state.slots.filter(s => keys.includes(s.key)).map(s => ({ timetableId: s.timetableId, date: s.date, period: s.period })))} />
      </Form.Item>
      <Alert type="info" showIcon message="Chỉ các tiết đã chọn chuyển sang nghỉ sau khi đơn được duyệt. Các tiết khác vẫn giữ nguyên." style={{ marginBottom: 16 }} />
    </>}
  </>;
}
