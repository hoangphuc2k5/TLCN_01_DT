import { useEffect, useState } from 'react';
import { Alert, Button, Form, Input, Select, message } from 'antd';
import dayjs from 'dayjs';
import { getDatedScheduleApi, getMakeupAvailabilityApi, getMakeupRoomsApi } from '../../services/api.service';

export default function MakeupFields({ form, teacherId, refresh = 0, sourceSlot, rescheduleLeaveId }) {
  const originalDate = Form.useWatch(['makeup', 'originalDate'], form);
  const [options, setOptions] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const absenceId = Form.useWatch(['makeup', 'absenceId'], form);
  const timetableId = Form.useWatch(['makeup', 'timetableId'], form);
  const originalPeriod = Form.useWatch(['makeup', 'originalPeriod'], form);
  const date = Form.useWatch(['makeup', 'date'], form);
  const today = dayjs().startOf('day');
  const earliestMakeupDate = originalDate ? dayjs(originalDate).add(1, 'day') : today;
  const makeupDateMinimum = earliestMakeupDate.isBefore(today, 'day') ? today.format('YYYY-MM-DD') : earliestMakeupDate.format('YYYY-MM-DD');
  const room = Form.useWatch(['makeup', 'room'], form) || '';
  const [availability, setAvailability] = useState({ key: '', choices: [], loading: false, error: '' });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setRoomsLoading(true);
    getMakeupRoomsApi().then(res => {
      if (!active) return;
      if (res?.EC === 0) setRooms((res.data || []).map(room => ({ value: room, label: room })));
      else message.error(res?.EM || 'Không tải được danh sách phòng');
    }).catch(() => { if (active) message.error('Không tải được danh sách phòng'); })
      .finally(() => { if (active) setRoomsLoading(false); });
    return () => { active = false; };
  }, []);
  const requestKey = JSON.stringify([absenceId, timetableId, originalDate, originalPeriod, date, room, rescheduleLeaveId]);
  const ready = Boolean(absenceId && timetableId && originalDate && originalPeriod && date);
  const checking = ready && (availability.key !== requestKey || availability.loading);
  const choices = availability.key === requestKey ? availability.choices : [];
  useEffect(() => {
    form.setFieldValue(['makeup', 'period'], undefined);
    if (!ready) return undefined;
    let active = true;
    setAvailability({ key: requestKey, choices: [], loading: true, error: '' });
    const timer = setTimeout(() => {
      getMakeupAvailabilityApi({ absenceId, timetableId, originalDate, originalPeriod, date, room, ...(rescheduleLeaveId ? { rescheduleLeaveId } : {}) }).then(res => {
        if (!active) return;
        if (res?.EC !== 0) throw new Error(res?.EM || 'Không kiểm tra được lịch dạy bù');
        setAvailability({ key: requestKey, choices: res.data || [], loading: false, error: '' });
      }).catch(error => {
        if (active) setAvailability({ key: requestKey, choices: [], loading: false, error: error.message || 'Không kiểm tra được lịch dạy bù' });
      });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [absenceId, timetableId, originalDate, originalPeriod, date, room, rescheduleLeaveId, form, ready, requestKey, retry, refresh]);
  useEffect(() => {
    if (sourceSlot) return undefined;
    let active = true;
    setOptions([]);
    form.setFieldsValue({ makeupSource: undefined, makeup: { absenceId: undefined, timetableId: undefined, originalPeriod: undefined } });
    if (!originalDate) { setLoading(false); return () => { active = false; }; }
    setLoading(true);
    getDatedScheduleApi({ fromDate: originalDate, toDate: originalDate }).then(res => {
      if (!active) return;
      if (res?.EC === 0) setOptions((res.data || []).filter(s => s.kind === 'CANCELLED' && !s.makeupLeaveId && (s.teacherId?._id || s.teacherId) === teacherId));
      else message.error(res?.EM || 'Không tải được tiết nghỉ');
    }).catch(() => { if (active) message.error('Không tải được tiết nghỉ'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [originalDate, teacherId, form, sourceSlot]);
  return <>
    {['absenceId', 'timetableId', 'originalPeriod'].map(field => <Form.Item key={field} name={['makeup', field]} hidden><Input /></Form.Item>)}
    <Alert type="info" showIcon style={{ marginBottom: 12 }} message={sourceSlot
      ? 'Phòng mặc định lấy theo tiết gốc. Chọn ngày, tiết còn trống và phòng trong danh sách nếu cần đổi. Lịch mới được duyệt thì mới thay lịch hiện tại.'
      : 'Chọn tiết thuộc đơn nghỉ dạy đã duyệt. Lịch bù chỉ xuất hiện trên TKB sau khi được duyệt.'} />
    <Form.Item name={['makeup', 'originalDate']} hidden={Boolean(sourceSlot)} label="Ngày nghỉ cần dạy bù" rules={[{ required: true }]}>
      <Input type="date" />
    </Form.Item>
    {!sourceSlot && <Form.Item name="makeupSource" label="Tiết nghỉ" rules={[{ required: true }]}>
      <Select loading={loading} placeholder="Chọn tiết nghỉ" notFoundContent="Không có tiết nghỉ đã duyệt nào cần xếp bù trong ngày này"
        options={options.map(s => ({ value: s.key, label: `${s.classId?.name} · Tiết ${s.period} · ${s.subjectId?.name}` }))}
        onChange={key => {
          const slot = options.find(s => s.key === key);
          if (slot) form.setFieldsValue({ makeup: { absenceId: slot.absenceId, timetableId: slot.timetableId, originalPeriod: slot.period } });
        }} />
    </Form.Item>}
    <Form.Item name={['makeup', 'date']} label="Ngày dạy bù" rules={[{ required: true }]}>
      <Input type="date" min={makeupDateMinimum} />
    </Form.Item>
    <Form.Item name={['makeup', 'room']} label="Phòng dạy bù">
      <Select allowClear showSearch loading={roomsLoading} placeholder="Phòng cố định"
        optionFilterProp="label" notFoundContent={roomsLoading ? 'Đang tải danh sách phòng…' : 'Chưa có phòng trong danh sách'}
        options={room && !rooms.some(option => option.value === room) ? [{ value: room, label: room }, ...rooms] : rooms} />
    </Form.Item>
    {ready && availability.key === requestKey && availability.error && <Alert type="error" showIcon message={availability.error} style={{ marginBottom: 12 }} action={<Button onClick={() => setRetry(v => v + 1)}>Thử lại</Button>} />}
    <Form.Item name={['makeup', 'period']} label="Tiết dạy bù" rules={[{ required: true, message: 'Chọn tiết dạy bù còn trống' }, {
      validator: async (_rule, value) => {
        if (!value) return;
        if (checking || !choices.some(c => c.period === value && c.available)) throw new Error('Tiết này chưa được xác nhận còn trống');
      },
    }]}>
      <Select loading={checking} disabled={!ready || checking || !!availability.error} placeholder={checking ? 'Đang kiểm tra lịch…' : 'Chọn tiết còn trống'}
        options={choices.map(c => ({ value: c.period, disabled: !c.available, label: `Tiết ${c.period} · ${c.available ? 'Trống' : c.reasons.join('; ')}` }))} />
    </Form.Item>
    {ready && !checking && choices.length > 0 && <Alert type={choices.some(c => c.available) ? 'info' : 'warning'} showIcon style={{ marginBottom: 16 }}
      message={`${choices.filter(c => c.available).length}/10 tiết còn trống theo lịch đã duyệt`}
      description={<div>
        {choices.filter(c => !c.available).map(c => <div key={c.period}>Tiết {c.period}: {c.reasons.join('; ')}.</div>)}
        <div>Lịch được kiểm tra lại khi gửi và duyệt đơn. Đơn đang chờ duyệt chưa giữ chỗ.</div>
      </div>} />}
  </>;
}
