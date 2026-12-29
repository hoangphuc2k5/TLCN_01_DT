import { Button, Tag } from 'antd';
import dayjs from 'dayjs';
import TimetableGrid from './TimetableGrid';
import { scheduleKinds, weekdays } from './timetable-grid';

export default function DatedTimetableGrid({ rows, fromDate, toDate, view, onRequestLeave }) {
  const today = dayjs().startOf('day');
  const weeks = [];
  const end = dayjs(toDate);
  for (let date = dayjs(fromDate); date.isValid() && end.isValid() && !date.isAfter(end, 'day'); date = date.add(1, 'day')) {
    if (!weeks.length || date.day() === 1) weeks.push([]);
    const weekday = date.day() || 7;
    weeks.at(-1).push({ date: date.format('YYYY-MM-DD'), weekday, label: date.format('DD/MM') });
  }
  const byDate = Map.groupBy(rows, row => row.date);
  const periods = Math.max(5, ...rows.map(row => row.period));

  return <div className="timetable-dated-grids">
    {weeks.map(week => {
      const [first] = week;
      const last = week.at(-1);
      const dayLabels = Object.fromEntries(week.map(({ weekday, label }) => [weekday,
        <>{weekdays[weekday - 1]} <small className="timetable-date-label">{label}</small></>,
      ]));
      const slots = week.flatMap(({ date, weekday }) => (byDate.get(date) || []).map(row => ({
        ...row, dayOfWeek: weekday, className: row.classId?.name,
      })));
      return <TimetableGrid key={first.date} slots={slots} days={week.map(day => day.weekday)} periods={periods}
        label={`Bảng thời khóa biểu ${first.label} – ${last.label}`} dayLabels={dayLabels} view={view}
        lessonHeaderAction={slot => onRequestLeave && slot.kind === 'REGULAR' && slot.timetableId
          && !dayjs(slot.date).isBefore(today, 'day') && <Button
          type="text" size="small" className="timetable-absence-action timetable-no-print"
          aria-label={`Xin nghỉ tiết ${slot.period} ngày ${dayjs(slot.date).format('DD/MM/YYYY')}, ${slot.className}`}
          onClick={() => onRequestLeave(slot)}>Xin nghỉ</Button>}
        lessonDetails={slot => <>
          {view === 'class' && slot.className && <span>{slot.className}</span>}
          {slot.kind !== 'REGULAR' && scheduleKinds[slot.kind] && <Tag color={scheduleKinds[slot.kind][1]} className="timetable-lesson-status">{scheduleKinds[slot.kind][0]}</Tag>}
          {slot.kind === 'MAKEUP' && <small>Bù tiết {slot.originalPeriod} ngày {dayjs(slot.originalDate).format('DD/MM')}</small>}
          {slot.kind === 'MAKEUP' && slot.reschedulePending && <Tag color="processing">Đang chờ duyệt đổi lịch</Tag>}
          {slot.kind === 'CANCELLED' && slot.makeupLeaveId && <small>Đã xếp bù ngày {dayjs(slot.makeupDate).format('DD/MM')} · tiết {slot.makeupPeriod}</small>}
          {onRequestLeave && slot.kind === 'MAKEUP' && slot.leaveId && !slot.reschedulePending && !dayjs(slot.date).isBefore(today, 'day') && <Button
            size="small" className="timetable-request-action timetable-no-print"
            aria-label={`Đề xuất đổi lịch dạy bù tiết ${slot.period} ngày ${dayjs(slot.date).format('DD/MM/YYYY')}, ${slot.className}`}
            onClick={() => onRequestLeave(slot)}>Đổi lịch bù</Button>}
          {onRequestLeave && slot.kind === 'CANCELLED' && !slot.makeupLeaveId && slot.timetableId && slot.absenceId && <Button
            size="small" className="timetable-request-action timetable-no-print"
            aria-label={`Đề xuất dạy bù cho tiết ${slot.period} ngày ${dayjs(slot.date).format('DD/MM/YYYY')}, ${slot.className}`}
            onClick={() => onRequestLeave(slot)}>Đề xuất bù</Button>}
        </>} />;
    })}
  </div>;
}
