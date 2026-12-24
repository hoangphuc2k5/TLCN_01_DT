import { EnvironmentOutlined, LockOutlined, UnlockOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { entityId, slotKey, subjectColor, weekdays } from './timetable-grid';

export default function TimetableGrid({
  slots, days, periods, subjects, teachers, view, selected, conflicts,
  onSelect, onMove, onLock, onRemove, onPlace, onEditClass, label, dayLabels, lessonHeaderAction, lessonDetails,
}) {
  const cells = Map.groupBy(slots, slotKey);
  return <div className="timetable-grid-wrap" role={label ? 'region' : undefined} aria-label={label} tabIndex={label ? 0 : undefined}>
    <table className="timetable-grid" aria-label={label}>
      <thead><tr><th scope="col">Tiết</th>{days.map(day => <th scope="col" key={day}>{dayLabels?.[day] ?? weekdays[day - 1]}</th>)}</tr></thead>
      <tbody>{Array.from({ length: periods }, (_, index) => index + 1).map(period => <tr key={period}>
        <th scope="row">{period}</th>
        {days.map(dayOfWeek => {
          const coordinate = { dayOfWeek, period };
          const key = slotKey(coordinate);
          const lessons = cells.get(key) || [];
          const conflict = conflicts?.get(key);
          return <td key={key} data-slot={key} className={conflict ? 'timetable-cell-conflict' : ''}
            onDragOver={onMove ? event => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; } : undefined}
            onDrop={onMove ? event => {
              event.preventDefault();
              const from = event.dataTransfer.getData('application/x-edumoet-slot');
              if (from) onMove(from, coordinate);
            } : undefined}>
            {lessons.map(slot => {
              const subject = slot.subjectId?.name || subjects?.get(entityId(slot.subjectId)) || 'Môn học';
              const teacher = slot.teacherId?.name || teachers?.get(entityId(slot.teacherId)) || 'Giáo viên';
              const lessonContext = view === 'teacher' ? slot.className : teacher;
              return <div key={slot.key || slot.classId || key} className={`timetable-lesson${slot.date ? ' timetable-lesson-dated' : ''}`} style={{ '--subject-hue': subjectColor(entityId(slot.subjectId)) }}>
                {onSelect ? <button type="button" className="timetable-lesson-main"
                  draggable={!slot.locked} aria-pressed={selected === key}
                  onDragStart={event => {
                    event.dataTransfer.setData('application/x-edumoet-slot', key);
                    event.dataTransfer.effectAllowed = 'move';
                  }}
                  onClick={() => selected && selected !== key ? onMove(selected, coordinate) : onSelect(selected ? null : key)}>
                  <strong>{subject}</strong><span>{teacher}{slot.room && ` · ${slot.room}`}</span>
                </button> : <div className="timetable-lesson-main">
                  <div className="timetable-lesson-heading">
                    <strong>{subject}</strong>
                    {lessonHeaderAction?.(slot)}
                  </div>
                  {slot.date ? <span className="timetable-lesson-context">
                    <span>{lessonContext}</span>
                    {slot.room && <span className="timetable-lesson-room"><EnvironmentOutlined aria-hidden="true" /><span>{slot.room}</span></span>}
                  </span> : <span>{lessonContext}{slot.room && ` · ${slot.room}`}</span>}
                  {lessonDetails?.(slot)}
                </div>}
                {onEditClass && <Button type="text" size="small" className="timetable-no-print"
                  onClick={() => onEditClass(slot)}>Chỉnh lịch lớp</Button>}
                {onLock && <div className="timetable-lesson-actions">
                  <Button type="text" size="small" onClick={() => onLock(key)}
                    icon={slot.locked ? <UnlockOutlined aria-hidden="true" /> : <LockOutlined aria-hidden="true" />}>
                    {slot.locked ? 'Mở khóa' : 'Khóa'}
                  </Button>
                  {!slot.locked && <Button type="text" size="small" danger onClick={() => onRemove(key)}>Xóa</Button>}
                </div>}
              </div>;
            })}
            {!lessons.length && onMove && (selected || onPlace) && <Button type="dashed" block
              aria-label={`${weekdays[dayOfWeek - 1]}, tiết ${period}`}
              onClick={() => selected ? onMove(selected, coordinate) : onPlace(coordinate)}>
              {selected ? 'Chuyển tới' : 'Thêm tiết'}
            </Button>}
            {conflict && <small className="timetable-conflict">{conflict}</small>}
          </td>;
        })}
      </tr>)}</tbody>
    </table>
  </div>;
}
