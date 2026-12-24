import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Empty, Modal, Segmented, Select, Space, Tabs, Tag, message } from 'antd';
import { DownloadOutlined, EditOutlined, PrinterOutlined } from '@ant-design/icons';
import { useSelector } from 'react-redux';
import { approveTimetableApi, getClassesApi, getTimetablesApi } from '../../services/api.service';
import { ROLES } from '../../constants/roles';
import { can } from '../../utils/permissions';
import PageShell from '../../components/layout/PageShell';
import DatedSchedulePanel from './DatedSchedulePanel';
import TimetableEditor from './TimetableEditor';
import TimetableGrid from './TimetableGrid';
import { entityId, weekdays } from './timetable-grid';
import { exportTimetableCsv } from './timetable-export';
import './timetable.css';

const options = entries => [...entries].map(([value, label]) => ({ value, label }));

export default function TimetablePage() {
  const user = useSelector((s) => s.auth.user);
  const teacher = [ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER].includes(user?.role);
  const personalGrid = teacher || user?.role === ROLES.STUDENT;
  const canEdit = !personalGrid && can(user, 'timetable', 'create') && can(user, 'timetable', 'update');
  const canApprove = user?.role === ROLES.SCHOOL_ADMIN && can(user, 'timetable', 'execute');
  const personalScheduleRoles = [ROLES.STUDENT, ROLES.PARENT, ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER];
  const canViewDated = can(user, 'timetable', 'view')
    || (personalScheduleRoles.includes(user?.role) && can(user, 'own_data', 'view'));
  const [rows, setRows] = useState([]);
  const [classes, setClasses] = useState([]);
  const [viewMode, setView] = useState('class');
  const view = teacher ? 'teacher' : personalGrid ? 'class' : viewMode;
  const [tab, setTab] = useState(() => canViewDated ? 'dated' : 'regular');
  const [classFilter, setClassFilter] = useState(null);
  const [teacherFilter, setTeacherFilter] = useState(null);
  const [yearFilter, setYearFilter] = useState(null);
  const [activeClass, setActiveClass] = useState(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [tables, schoolClasses] = await Promise.all([
        getTimetablesApi(), canEdit ? getClassesApi() : Promise.resolve(null),
      ]);
      if (tables?.EC !== 0) throw new Error(tables?.EM || 'Không tải được thời khóa biểu');
      setRows(tables.data || []);
      if (schoolClasses?.EC === 0) setClasses(schoolClasses.data || []);
    } catch (error) {
      message.error(error.message || 'Không tải được thời khóa biểu');
    } finally {
      setLoading(false);
    }
  }, [canEdit]);
  useEffect(() => { load(); }, [load]);
  const yearNames = new Map([...rows, ...classes].flatMap(row =>
    row.academicYearId?.name ? [[entityId(row.academicYearId), row.academicYearId.name]] : []));
  const yearId = yearFilter ?? yearNames.keys().next().value;
  const yearRows = useMemo(() => yearId ? rows.filter(row => entityId(row.academicYearId) === yearId) : rows, [rows, yearId]);
  const allSlots = useMemo(() => yearRows.flatMap(row => row.slots.map(slot => ({
    ...slot, classId: entityId(row.classId), className: row.classId?.name, status: row.status,
  }))), [yearRows]);
  const classNames = new Map(yearRows.map(row => [entityId(row.classId), row.classId?.name]));
  for (const item of classes) {
    if (!yearId || entityId(item.academicYearId) === yearId) classNames.set(item._id, item.name);
  }
  const subjects = new Map(allSlots.map(slot => [entityId(slot.subjectId), slot.subjectId?.name]));
  const teachers = new Map(allSlots.map(slot => [entityId(slot.teacherId), slot.teacherId?.name]));
  const classId = !personalGrid && classNames.has(classFilter) ? classFilter : classNames.keys().next().value;
  const teacherId = teacher ? user._id : teachers.has(teacherFilter) ? teacherFilter : (teachers.has(user?._id) ? user._id : teachers.keys().next().value);
  const table = yearRows.find(row => entityId(row.classId) === classId);
  const selectedSlots = allSlots.filter(slot => view === 'class' ? slot.classId === classId : entityId(slot.teacherId) === teacherId);
  const chosen = classes.find(item => item._id === activeClass);
  const existing = yearRows.find(row => entityId(row.classId) === activeClass);
  const preview = <div className={tab === 'regular' ? 'timetable-print' : undefined}>
    <h2>{teacher ? 'Lịch dạy của tôi' : view === 'class' ? classNames.get(classId) : teachers.get(teacherId)}</h2>
    {selectedSlots.length ? <TimetableGrid slots={selectedSlots} days={[...new Set([1, 2, 3, 4, 5, ...selectedSlots.map(slot => slot.dayOfWeek)])].sort()}
      periods={Math.max(5, ...selectedSlots.map(slot => slot.period))}
      subjects={subjects} teachers={teachers} view={view} label={personalGrid ? 'Bảng thời khóa biểu định kỳ' : undefined}
      lessonDetails={teacher ? slot => slot.status === 'DRAFT' && <Tag color="gold" className="timetable-lesson-status">Bản nháp</Tag> : undefined}
      onEditClass={canEdit && view === 'teacher' ? slot => setActiveClass(slot.classId) : undefined} /> :
      <Empty description={loading ? 'Đang tải lịch…' : 'Chưa có thời khóa biểu'} />}
  </div>;

  return <PageShell title="Thời khóa biểu" description={teacher ? 'Xem lịch dạy của bạn.' : personalGrid ? 'Xem lịch học của lớp bạn.' : 'Xem lịch theo lớp hoặc giáo viên và lập lịch theo phân công giảng dạy.'}>
    <div className="timetable-page">
      <Space wrap className="timetable-toolbar">
        {!personalGrid && <Segmented aria-label="Loại thời khóa biểu" value={view} onChange={setView}
          options={[{ value: 'class', label: 'Theo lớp' }, { value: 'teacher', label: 'Theo giáo viên' }]} />}
        {tab === 'regular' && yearNames.size > 1 && <Select aria-label="Năm của lịch định kỳ"
          value={yearId} onChange={setYearFilter} options={options(yearNames)} />}
        {!personalGrid && (view === 'class' ? <Select allowClear={tab === 'dated'} showSearch optionFilterProp="label" aria-label="Lớp học" placeholder="Tất cả lớp"
          value={tab === 'dated' ? classFilter : classId} onChange={setClassFilter} options={options(classNames)} /> :
          <Select allowClear={tab === 'dated'} showSearch optionFilterProp="label" aria-label="Giáo viên" placeholder="Tất cả giáo viên"
            value={tab === 'dated' ? teacherFilter : teacherId} onChange={setTeacherFilter} options={options(teachers)} />)}
        {tab === 'regular' && selectedSlots.length > 0 && <>
          <Button icon={<PrinterOutlined />} onClick={() => window.print()}>In</Button>
          <Button icon={<DownloadOutlined />} onClick={() => exportTimetableCsv(selectedSlots.map(slot => [
            weekdays[slot.dayOfWeek - 1], slot.period, slot.className, slot.subjectId?.name,
            slot.teacherId?.name, slot.room, slot.status === 'APPROVED' ? 'Đã chốt' : 'Bản nháp',
          ]))}>Xuất CSV</Button>
        </>}
        {canEdit && view === 'class' && <Button icon={<EditOutlined />} type="primary" disabled={!classes.some(item => item._id === classId)}
          onClick={() => setActiveClass(classId)}>Lập / chỉnh lịch</Button>}
      </Space>
      <Tabs activeKey={tab} onChange={setTab} items={[
        { key: 'regular', label: 'Lịch định kỳ', children: <>
          {view === 'class' && table && <Space wrap className="timetable-toolbar">
            <Tag color={table.status === 'APPROVED' ? 'green' : 'gold'}>{table.status === 'APPROVED' ? 'Đã chốt' : 'Bản nháp'}</Tag>
            {canApprove && table.status === 'DRAFT' && <Button onClick={() => Modal.confirm({
              title: 'Chốt thời khóa biểu?',
              content: 'Lịch sẽ được hiển thị cho học sinh và phụ huynh sau khi duyệt.',
              okText: 'Chốt lịch', cancelText: 'Quay lại',
              onOk: async () => {
                const result = await approveTimetableApi(table._id);
                if (result?.EC !== 0) {
                  message.error(result?.EM || 'Không chốt được lịch');
                  throw new Error(result?.EM || 'Không chốt được lịch');
                }
                message.success('Đã chốt lịch');
                await load();
              },
            })}>Chốt lịch</Button>}
          </Space>}
          {preview}
        </> },
        ...(canViewDated ? [{ key: 'dated', label: 'Lịch theo tuần', destroyOnHidden: true, children: <DatedSchedulePanel active={tab === 'dated'}
          gridView={personalGrid ? view : undefined}
          canRequestLeave={teacher && can(user, 'leave', 'create')}
          classId={!personalGrid && view === 'class' ? classFilter : undefined} teacherId={!personalGrid && view === 'teacher' ? teacherFilter : undefined} /> }] : []),
      ]} />
      <Modal open={Boolean(chosen)} title={chosen && `Lập thời khóa biểu · ${chosen.name}`} width={1150} footer={null}
        onCancel={() => setActiveClass(null)} destroyOnHidden>
        {chosen && <TimetableEditor key={activeClass} chosenClass={chosen} table={existing}
          peers={allSlots.filter(slot => slot.classId !== activeClass)}
          subjects={subjects} teachers={teachers} onClose={() => setActiveClass(null)}
          onSaved={() => { setActiveClass(null); setTab('regular'); load(); }} />}
      </Modal>
    </div>
  </PageShell>;
}
