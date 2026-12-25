import { useEffect, useState } from 'react';
import dayjs from 'dayjs';
import { Form } from 'antd';
import { getAssignmentsApi, getDatedScheduleApi } from '../../services/api.service';

const id = value => String(value?._id || value || '');

export default function useAttendanceSchedule({ user, form, enabled, course }) {
  const restricted = ['SUBJECT_TEACHER', 'HOMEROOM_TEACHER'].includes(user?.role);
  const date = Form.useWatch('date', form);
  const classId = Form.useWatch('classId', form);
  const subjectId = Form.useWatch('subjectId', form);
  const period = Form.useWatch('period', form);
  const [month, setMonth] = useState(dayjs().format('YYYY-MM'));
  const [months, setMonths] = useState({});
  const [loading, setLoading] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!restricted || !enabled) return undefined;
    let cancelled = false;
    setLoading(true);
    const start = dayjs(`${month}-01`);
    Promise.all([
      getDatedScheduleApi({ fromDate: start.format('YYYY-MM-DD'), toDate: start.endOf('month').format('YYYY-MM-DD'), teacherId: user._id }),
      getAssignmentsApi(),
    ]).then(([schedule, assignments]) => {
      if (schedule?.EC !== 0 || assignments?.EC !== 0) throw new Error('schedule');
      const rows = (schedule.data || []).filter(slot => slot.kind !== 'CANCELLED' && id(slot.teacherId) === id(user._id)
        && (!course || (id(slot.classId) === id(course.classId) && id(slot.subjectId) === id(course.subjectId) && id(slot.academicYearId) === id(course.academicYearId)))
        && (assignments.data || []).some(a => id(a.teacherId) === id(user._id)
          && id(a.classId) === id(slot.classId) && id(a.subjectId) === id(slot.subjectId) && id(a.academicYearId) === id(slot.academicYearId)));
      if (!cancelled) setMonths(previous => ({ ...previous, [month]: { rows } }));
    }).catch(() => {
      if (!cancelled) setMonths(previous => ({ ...previous, [month]: { rows: [], error: true } }));
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [enabled, restricted, month, user?._id, retry, course]);
  const selectedMonth = date?.format('YYYY-MM');
  const entry = months[selectedMonth];
  const blocked = restricted && (loading || !entry || !!entry.error);
  const slots = blocked ? [] : (entry?.rows || []).filter(slot => slot.date === date?.format('YYYY-MM-DD'));
  const classOptions = [...new Map(slots.map(slot => [id(slot.classId), { value: id(slot.classId), label: slot.classId?.name || 'Lớp' }])).values()];
  const subjectOptions = [...new Map(slots.filter(slot => id(slot.classId) === id(classId))
    .map(slot => [id(slot.subjectId), { value: id(slot.subjectId), label: slot.subjectId?.name || 'Môn' }])).values()];
  const periodOptions = [...new Set(slots.filter(slot => id(slot.classId) === id(classId) && id(slot.subjectId) === id(subjectId)).map(slot => slot.period))]
    .sort((a, b) => a - b).map(value => ({ value, label: `Tiết ${value}` }));
  const valid = !restricted || (!blocked && slots.some(slot => id(slot.classId) === id(classId)
    && id(slot.subjectId) === id(subjectId) && slot.period === period));
  return {
    restricted, blocked, loading, slots, classOptions, subjectOptions, periodOptions, valid,
    error: months[month]?.error,
    retry: () => setRetry(value => value + 1),
    changeMonth: value => setMonth(value.format('YYYY-MM')),
    disabledDate: (value, info) => restricted && (!info || info.type === 'date')
      && (loading || !(months[value.format('YYYY-MM')]?.rows || []).some(slot => slot.date === value.format('YYYY-MM-DD'))),
  };
}
