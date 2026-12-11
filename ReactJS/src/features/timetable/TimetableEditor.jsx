import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Input, InputNumber, Select, Space, Table, message } from 'antd';
import { getAssignmentsApi, previewTimetableApi, upsertTimetableApi } from '../../services/api.service';
import TimetableGrid from './TimetableGrid';
import { entityId, lessonKey, moveSlot, slotKey, timetableConflicts, weekdays } from './timetable-grid';

const defaultDays = [1, 2, 3, 4, 5];

export default function TimetableEditor({ chosenClass, table, peers, subjects, teachers, onSaved, onClose }) {
  const classId = chosenClass._id;
  const academicYearId = entityId(chosenClass.academicYearId);
  const [days, setDays] = useState(table?.plan?.days ?? [...new Set([...defaultDays, ...(table?.slots || []).map(slot => slot.dayOfWeek)])].sort());
  const [periods, setPeriods] = useState(table?.plan?.periods ?? Math.max(5, ...(table?.slots || []).map(slot => slot.period)));
  const [counts, setCounts] = useState(() => {
    if (table?.plan) return Object.fromEntries(table.plan.lessons.map(lesson => [lessonKey(lesson), lesson]));
    const groups = Map.groupBy(table?.slots || [], lessonKey);
    return Object.fromEntries([...groups].map(([key, slots]) => [key, { count: slots.length, room: slots[0].room }]));
  });
  const [assignments, setAssignments] = useState([]);
  const [history, setHistory] = useState({ past: [], slots: table?.slots || [], future: [] });
  const [feedback, setFeedback] = useState(null);
  const [validation, setValidation] = useState(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(null);
  const [lesson, setLesson] = useState(null);
  const { past, slots, future } = history;
  const subjectNames = new Map(subjects);
  const teacherNames = new Map(teachers);
  for (const item of assignments) {
    if (item.subjectId?.name) subjectNames.set(entityId(item.subjectId), item.subjectId.name);
    if (item.teacherId?.name) teacherNames.set(entityId(item.teacherId), item.teacherId.name);
  }
  const plan = useMemo(() => ({ days, periods, lessons: assignments.flatMap(assignment => {
    const setting = counts[lessonKey(assignment)];
    return setting?.count ? [{
      subjectId: entityId(assignment.subjectId), teacherId: entityId(assignment.teacherId),
      count: setting.count, room: setting.room ?? chosenClass.room ?? '',
    }] : [];
  }) }), [assignments, chosenClass.room, counts, days, periods]);
  const payload = useMemo(() => ({
    classId, academicYearId, revision: table?.updatedAt ?? null,
    slots: slots.map(slot => ({ ...slot, teacherId: entityId(slot.teacherId), subjectId: entityId(slot.subjectId) })),
    ...(plan.lessons.length ? { plan } : {}),
  }), [classId, academicYearId, table?.updatedAt, slots, plan]);
  const conflicts = timetableConflicts(slots, peers);
  if (validation?.payload === payload) {
    for (const conflict of validation.conflicts || []) conflicts.set(slotKey(conflict), conflict.reason);
  }
  useEffect(() => {
    let active = true;
    getAssignmentsApi({ classId, academicYearId }).then(result => {
      if (!active) return;
      if (result?.EC === 0) setAssignments(result.data || []);
      else setFeedback({ type: 'error', text: result?.EM || 'Không tải được phân công giảng dạy' });
    }).catch(() => { if (active) setFeedback({ type: 'error', text: 'Không tải được phân công giảng dạy' }); });
    return () => { active = false; };
  }, [classId, academicYearId]);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const result = await previewTimetableApi(payload);
        if (active) setValidation({ payload, conflicts: result?.data?.conflicts, error: result?.EC === 0 ? '' : result?.EM || 'Không kiểm tra được lịch' });
      } catch {
        if (active) setValidation({ payload, error: 'Không kiểm tra được lịch' });
      }
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [payload]);
  const commit = next => {
    setHistory(current => ({ slots: next, past: [...current.past, current.slots], future: [] }));
    setSelected(null);
    setFeedback(null);
  };
  const move = (source, destination) => {
    if (busy) return;
    const [dayOfWeek, period] = source.split(':').map(Number);
    const next = moveSlot(slots, { dayOfWeek, period }, destination);
    if (next !== slots) commit(next);
    else if (source !== slotKey(destination)) setFeedback({ type: 'warning', text: 'Không thể di chuyển hoặc hoán đổi tiết đang khóa.' });
  };
  const generate = async () => {
    setBusy(true);
    try {
      const result = await previewTimetableApi({ ...payload, generate: true });
      if (result?.EC !== 0) return setFeedback({ type: 'error', text: result?.EM || 'Không tạo được lịch' });
      commit(result.data.slots);
      if (result.data.missing.length) {
        setFeedback({ type: 'warning', text: 'Chưa xếp đủ tiết. Có thể lưu bản nháp để tiếp tục chỉnh sửa.', missing: result.data.missing });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Không tạo được lịch' });
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    setBusy(true);
    try {
      const result = await upsertTimetableApi(payload);
      if (result?.EC !== 0) return setFeedback({ type: 'error', text: result?.EM || 'Không lưu được thời khóa biểu' });
      message.success('Đã lưu bản nháp');
      onSaved();
    } catch {
      setFeedback({ type: 'error', text: 'Không lưu được thời khóa biểu' });
    } finally {
      setBusy(false);
    }
  };
  const currentLesson = plan.lessons.find(item => lessonKey(item) === lesson);
  const validationError = validation?.payload === payload ? validation.error : '';
  const ready = validation?.payload === payload && !validationError && !conflicts.size;
  const required = plan.lessons.reduce((total, item) => total + item.count, 0);
  return <section className="timetable-editor" aria-label="Chỉnh sửa thời khóa biểu" aria-busy={busy}>
    {table?.status === 'APPROVED' && <Alert type="warning" showIcon message="Lưu bản nháp sẽ đưa thời khóa biểu đã chốt về trạng thái chờ duyệt." />}
    <div className="timetable-config">
      <label>Ngày học<Select mode="multiple" value={days} onChange={value => setDays([...value].sort())} disabled={busy}
        options={weekdays.map((label, i) => ({ label, value: i + 1 }))} /></label>
      <label>Số tiết mỗi ngày<InputNumber min={1} max={10} value={periods} disabled={busy} onChange={value => { if (value) setPeriods(value); }} /></label>
    </div>
    <Table size="small" pagination={false} rowKey={lessonKey} dataSource={assignments}
      locale={{ emptyText: 'Lớp chưa có phân công giảng dạy' }}
      columns={[
        { title: 'Môn học', render: (_, row) => row.subjectId?.name || subjects.get(entityId(row.subjectId)) },
        { title: 'Giáo viên', render: (_, row) => row.teacherId?.name || teachers.get(entityId(row.teacherId)) },
        { title: 'Tiết/tuần', render: (_, row) => <InputNumber aria-label="Số tiết mỗi tuần" min={0} max={70} disabled={busy}
          value={counts[lessonKey(row)]?.count ?? 0} onChange={count => setCounts(current => ({
            ...current, [lessonKey(row)]: { ...current[lessonKey(row)], count },
          }))} /> },
        { title: 'Phòng', render: (_, row) => <Input aria-label="Phòng học" maxLength={100} disabled={busy}
          value={counts[lessonKey(row)]?.room ?? chosenClass.room ?? ''} onChange={event => {
            const room = event.target.value;
            setCounts(current => ({ ...current, [lessonKey(row)]: { ...current[lessonKey(row)], room } }));
          }} /> },
      ]} />
    <Space wrap className="timetable-toolbar">
      <Button type="primary" loading={busy} disabled={!plan.lessons.length || !days.length} onClick={generate}>
        {slots.length ? 'Tạo lại phương án' : 'Tự động xếp lịch'}
      </Button>
      <Button disabled={busy || !past.length} onClick={() => {
        setSelected(null); setFeedback(null);
        setHistory({ past: past.slice(0, -1), slots: past.at(-1), future: [slots, ...future] });
      }}>Hoàn tác</Button>
      <Button disabled={busy || !future.length} onClick={() => {
        setSelected(null); setFeedback(null);
        setHistory({ past: [...past, slots], slots: future[0], future: future.slice(1) });
      }}>Khôi phục</Button>
      <Button disabled={busy || !ready || !plan.lessons.length} onClick={save}>Lưu bản nháp</Button>
      <Button disabled={busy} onClick={onClose}>Đóng</Button>
      <span aria-live="polite">{slots.length}/{required} tiết</span>
    </Space>
    {feedback && <Alert showIcon type={feedback.type} message={feedback.text} description={feedback.missing && <ul>
      {feedback.missing.map(item => <li key={lessonKey(item)}>{subjectNames.get(entityId(item.subjectId)) || 'Môn học'} · {teacherNames.get(entityId(item.teacherId)) || 'Giáo viên'} thiếu {item.count} tiết.
        {' '}{item.reasons.join('; ')}
      </li>)}
    </ul>} />}
    {(validationError || conflicts.size > 0) && <Alert type="error" showIcon message={validationError || 'Lịch có xung đột. Sửa các ô được đánh dấu trước khi lưu.'} />}
    <p>Chọn một tiết rồi chọn ô đích để di chuyển hoặc hoán đổi. Bạn cũng có thể kéo thả trực tiếp.</p>
    <Select allowClear aria-label="Tiết cần thêm" placeholder="Chọn môn và giáo viên để thêm tiết" disabled={busy} value={lesson}
      onChange={setLesson} className="timetable-lesson-picker" options={plan.lessons.map(item => ({
        value: lessonKey(item), label: `${subjectNames.get(entityId(item.subjectId)) || 'Môn học'} · ${teacherNames.get(entityId(item.teacherId)) || 'Giáo viên'}`,
      }))} />
    <TimetableGrid slots={slots} days={[...new Set([...days, ...slots.map(slot => slot.dayOfWeek)])].sort()} periods={Math.max(periods, ...slots.map(slot => slot.period))}
      subjects={subjectNames} teachers={teacherNames} selected={selected} conflicts={conflicts}
      onSelect={busy ? undefined : setSelected} onMove={busy ? undefined : move}
      onLock={busy ? undefined : key => commit(slots.map(slot => slotKey(slot) === key ? { ...slot, locked: !slot.locked } : slot))}
      onRemove={key => commit(slots.filter(slot => slotKey(slot) !== key))}
      onPlace={currentLesson && (coordinate => {
        if (slots.filter(slot => lessonKey(slot) === lesson).length >= currentLesson.count) {
          return setFeedback({ type: 'warning', text: 'Môn này đã đủ số tiết đã cấu hình.' });
        }
        const { subjectId, teacherId, room } = currentLesson;
        commit([...slots, { subjectId, teacherId, room, ...coordinate }]);
      })} />
  </section>;
}
