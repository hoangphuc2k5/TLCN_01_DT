import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Alert, Button, Card, Collapse, Dropdown, Empty, Form, Input, InputNumber, Modal, Progress, Select, Skeleton, Space, Tag, Typography, message } from 'antd';
import { ArrowLeftOutlined, BookOutlined, FileTextOutlined, FormOutlined, PlusOutlined, ExperimentOutlined, CheckSquareOutlined, EditOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { getCoursesApi, getCourseApi, createCourseSectionApi, updateCourseSectionApi, placeCourseItemApi, getHomeworksApi, getAttemptsApi } from '../../services/api/learning.api';
import MaterialsPage from '../library/MaterialsPage';
import AssignmentsPage from '../assignments/AssignmentsPage';
import ExamsPage from '../exams/ExamsPage';
import AttendancePage from '../attendance/AttendancePage';
import GradesPage from '../grades/GradesPage';
import { can, canVisit } from '../../utils/permissions';
import './courses.css';

const itemType = item => item.type === 'MATERIAL' ? 'materials' : item.type === 'ASSIGNMENT' ? 'assignments' : item.activityType === 'HOMEWORK' ? 'practice' : 'exams';
const labels = { materials: 'Học liệu', assignments: 'Bài tập nộp file', practice: 'Bài tập câu hỏi', exams: 'Bài kiểm tra' };
const icons = { materials: <FileTextOutlined />, assignments: <FormOutlined />, practice: <FormOutlined />, exams: <ExperimentOutlined /> };

const CourseActivity = ({ item, sections, manage, onMove, onOpen, result }) => {
  const type = itemType(item);
  const now = Date.now();
  const status = item.type === 'MATERIAL' ? item.isShared ? '' : 'Riêng tư' : item.status === 'DRAFT' ? 'Bản nháp' : item.status === 'CLOSED' || (item.endAt && new Date(item.endAt).getTime() <= now) ? 'Đã kết thúc' : item.startAt && new Date(item.startAt).getTime() > now ? 'Chưa tới giờ' : 'Đang mở';
  return <div className="course-activity">
    <div className="course-activity-icon">{icons[type]}</div>
    <div className="course-activity-text">
      <Button type="link" className="course-activity-title" onClick={() => onOpen(item)}>{item.title}</Button>
      <Typography.Text type="secondary">{labels[type]}{item.endAt ? ' · Hạn ' + dayjs(item.endAt).format('DD/MM/YYYY HH:mm') : item.topic ? ' · ' + item.topic : ''}</Typography.Text>
    </div>
    {result ? <Tag color={result.completed ? 'green' : undefined}>{result.resultStatus}{result.score !== '—' ? ' · ' + result.score : ''}</Tag> : status && <Tag color={status === 'Đang mở' ? 'green' : undefined}>{status}</Tag>}
    {manage && <Select aria-label={'Chuyển chương cho ' + item.title} value={item.sectionId || 'general'} style={{ minWidth: 150 }} options={sections.map(section => ({ value: section._id || 'general', label: section.title }))} onChange={value => onMove(item, value)} />}
  </div>;
};

const CourseDetail = ({ id }) => {
  const user = useSelector(state => state.auth.user);
  const student = user?.role === 'STUDENT';
  const [results, setResults] = useState([]);
  const [course, setCourse] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [creation, setCreation] = useState(null);
  const [academicTool, setAcademicTool] = useState(null);
  const [gradeEditState, setGradeEditState] = useState({ dirty: false, saving: false });
  const [sectionForm] = Form.useForm();
  const [editing, setEditing] = useState(undefined);
  const [saving, setSaving] = useState(false);
  const load = useCallback(async () => {
    try {
      const result = await getCourseApi(id);
      if (result?.EC !== 0) throw new Error(result?.EM || 'Không tải được môn học');
      const selectedCourse = result.data;
      setCourse(selectedCourse);
      setError('');
      if (student) {
        const params = { classId: selectedCourse.classId, subjectId: selectedCourse.subjectId, academicYearId: selectedCourse.academicYearId };
        const [homeworkResponse, attemptResponse] = await Promise.all([
          selectedCourse.permissions.assignments ? getHomeworksApi(params) : null,
          selectedCourse.permissions.exams ? getAttemptsApi({ ...params, activityType: 'ALL' }) : null,
        ]);
        const attemptsByExam = new Map();
        for (const attempt of attemptResponse?.data || []) {
          const examId = String(attempt.examId?._id || attempt.examId);
          if (!attemptsByExam.has(examId)) attemptsByExam.set(examId, attempt);
        }
        const homeworkById = new Map((homeworkResponse?.data || []).map(row => [String(row._id), row]));
        setResults(selectedCourse.sections.flatMap(section => section.items).filter(item => item.type !== 'MATERIAL' && item.status !== 'DRAFT').map(item => {
          const homework = homeworkById.get(String(item.resourceId));
          const submission = item.type === 'ASSIGNMENT' ? homework?.submission : attemptsByExam.get(String(item.resourceId));
          const completed = !!submission && ['SUBMITTED', 'GRADED'].includes(submission.status);
          return { ...item, completed, resultStatus: !submission ? 'Chưa làm' : !completed ? 'Đang làm' : submission.pendingManualGrading || submission.score == null ? 'Đã nộp · Chờ kết quả' : 'Đã có điểm', score: completed && submission.score != null ? submission.score + '/' + (homework?.maxScore || submission.maxScore) : '—', feedback: homework?.submission?.feedback || '' };
        }));
      }
    } catch (err) { setError(err.message || 'Không tải được môn học'); }
    finally { setBusy(false); }
  }, [id, student]);
  useEffect(() => { load(); }, [load]);
  const openSection = section => {
    setEditing(section || null);
    sectionForm.resetFields();
    sectionForm.setFieldsValue(section || { semester: 1, order: course.sections.length });
  };
  const saveSection = async values => {
    if (saving) return;
    setSaving(true);
    try {
      const response = editing ? await updateCourseSectionApi(id, editing._id, values) : await createCourseSectionApi(id, values);
      if (response?.EC !== 0) return message.error(response?.EM);
      message.success(response.EM);
      setEditing(undefined);
      await load();
    } finally { setSaving(false); }
  };
  const move = async (item, target) => {
    const result = await placeCourseItemApi(id, { resourceId: item.resourceId, type: item.type, sectionId: target === 'general' ? null : target });
    if (result?.EC === 0) { message.success('Đã chuyển chương'); await load(); }
    else message.error(result?.EM || 'Không thể chuyển chương');
  };
  const openActivity = item => { setCreation(null); setSelected(item); };
  const addActivity = (section, type) => {
    setSelected(null);
    setCreation({ type, sectionId: section._id, title: section.title, token: Date.now() });
  };
  const finishCreation = async (resourceId, type) => {
    if (creation?.sectionId && resourceId) {
      try {
        const result = await placeCourseItemApi(id, { resourceId, type, sectionId: creation.sectionId });
        if (result?.EC !== 0) message.warning(result?.EM || 'Đã lưu hoạt động. Có thể chuyển chương tại danh sách nội dung.');
      } catch { message.warning('Đã lưu hoạt động. Chuyển chương lại tại danh sách nội dung.'); }
    }
    setCreation(null);
    await load();
  };
  const creationRequest = creation?.token || null;
  const cancelCreation = () => setCreation(null);
  const closeAcademicTool = () => {
    if (gradeEditState.saving) return;
    if (gradeEditState.dirty) {
      Modal.confirm({ title: 'Rời sổ điểm?', content: 'Các điểm chưa lưu sẽ bị mất.', okText: 'Rời sổ điểm', cancelText: 'Tiếp tục nhập', onOk: () => setAcademicTool(null) });
    } else setAcademicTool(null);
  };
  if (busy) return <Skeleton active paragraph={{ rows: 6 }} />;
  if (error || !course) return <Alert type="error" showIcon message={error || 'Không tìm thấy môn học'} action={<Button onClick={load}>Thử lại</Button>} />;
  const { permissions } = course;
  const selectedType = selected ? itemType(selected) : null;
  const addOptions = [
    ...(permissions.materials && can(user, 'materials', 'create') ? [{ key: 'materials', label: 'Học liệu' }] : []),
    ...(permissions.assignments && can(user, 'assignments', 'create') && can(user, 'assignments', 'execute') ? [{ key: 'assignments', label: 'Bài tập nộp file' }] : []),
    ...(permissions.exams && can(user, 'exams', 'create') ? [{ key: 'practice', label: 'Bài tập câu hỏi' }, { key: 'exams', label: 'Bài kiểm tra' }] : []),
  ];
  return <div className="course-detail">
    <Link to="/courses" className="course-back"><ArrowLeftOutlined /> Môn học của tôi</Link>
    <Card className="course-detail-header">
      <Space align="start" size="large">
        <div className="course-detail-icon"><BookOutlined /></div>
        <div><Typography.Title level={2}>{course.subjectName} · {course.className}</Typography.Title><Typography.Text type="secondary">Năm học {course.academicYearName} · {course.teachers.join(', ')}</Typography.Text></div>
      </Space>
    </Card>
    {student && results.length > 0 && <Card size="small"><Typography.Text strong>Tiến độ bài tập và kiểm tra · {results.filter(row => row.completed).length}/{results.length} đã nộp</Typography.Text><Progress percent={Math.round(results.filter(row => row.completed).length / results.length * 100)} /></Card>}
    {(permissions.attendance || permissions.grades) && <Card title="Học vụ" size="small">
      {permissions.attendance && <div className="course-activity"><div className="course-activity-icon"><CheckSquareOutlined /></div><Button type="link" className="course-activity-title" onClick={() => setAcademicTool('attendance')}>Điểm danh</Button></div>}
      {permissions.grades && <div className="course-activity"><div className="course-activity-icon"><EditOutlined /></div><Button type="link" className="course-activity-title" onClick={() => setAcademicTool('grades')}>Sổ điểm</Button></div>}
    </Card>}
    <div className="course-sections">
      {permissions.manage && <div><Button type="primary" icon={<PlusOutlined />} onClick={() => openSection(null)}>Thêm chương</Button></div>}
      {course.sections.map(section => <Card key={section._id || 'general'} title={<Space wrap>{section.title}{section.semester && <Tag>Học kỳ {section.semester}</Tag>}</Space>} extra={<Space wrap>{permissions.manage && section._id && <Button type="link" onClick={() => openSection(section)}>Chỉnh sửa</Button>}{addOptions.length > 0 && <Dropdown trigger={['click']} menu={{ items: addOptions, onClick: ({ key }) => addActivity(section, key) }}><Button icon={<PlusOutlined />}>Thêm hoạt động</Button></Dropdown>}</Space>}>
        {section.items.length ? section.items.map(item => <CourseActivity key={item.type + ':' + item.resourceId} item={item} sections={course.sections} manage={permissions.manage} onMove={move} onOpen={openActivity} result={results.find(row => row.type === item.type && String(row.resourceId) === String(item.resourceId))} />) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có hoạt động" />}
      </Card>)}
    </div>
    <Modal className="course-item-modal" open={!!academicTool} title={`${academicTool === 'attendance' ? 'Điểm danh' : 'Sổ điểm'} · ${course.subjectName} · ${course.className}`} onCancel={closeAcademicTool} closable={!gradeEditState.saving} keyboard={!gradeEditState.saving} maskClosable={false} footer={null} width={1200} destroyOnHidden>
      {academicTool === 'attendance' && <AttendancePage course={course} />}
      {academicTool === 'grades' && <GradesPage course={course} onEditStateChange={setGradeEditState} />}
    </Modal>
    <Modal className="course-item-modal" open={!!selected} title={selected?.title} onCancel={() => setSelected(null)} footer={null} width={1120} destroyOnHidden>
      {selectedType === 'materials' && <MaterialsPage key={selected.resourceId} course={course} selectedId={selected.resourceId} activityOnly onChanged={load} />}
      {selectedType === 'assignments' && <AssignmentsPage key={selected.resourceId} course={course} selectedId={selected.resourceId} activityOnly onChanged={load} />}
      {(selectedType === 'practice' || selectedType === 'exams') && <ExamsPage key={selected.resourceId} course={course} activityType={selectedType === 'practice' ? 'HOMEWORK' : 'EXAM'} selectedId={selected.resourceId} activityOnly onChanged={load} />}
    </Modal>
    {creation?.type === 'materials' && <MaterialsPage course={course} createRequest={creationRequest} onCreated={resourceId => finishCreation(resourceId, 'MATERIAL')} onCancelCreate={cancelCreation} onChanged={load} />}
    {creation?.type === 'assignments' && <AssignmentsPage course={course} createRequest={creationRequest} onCreated={resourceId => finishCreation(resourceId, 'ASSIGNMENT')} onCancelCreate={cancelCreation} onChanged={load} />}
    {(creation?.type === 'exams' || creation?.type === 'practice') && <ExamsPage course={course} activityType={creation.type === 'practice' ? 'HOMEWORK' : 'EXAM'} createRequest={creationRequest} onCreated={resourceId => finishCreation(resourceId, 'EXAM')} onCancelCreate={cancelCreation} onChanged={load} />}
    <Modal destroyOnHidden open={editing !== undefined} title={editing ? 'Chỉnh sửa chương' : 'Thêm chương'} onCancel={() => setEditing(undefined)} onOk={() => sectionForm.submit()} confirmLoading={saving}>
      <Form form={sectionForm} name="course-section-form" layout="vertical" onFinish={saveSection}>
        <Form.Item name="title" label="Tên chương / tuần" rules={[{ required: true, whitespace: true }]}><Input maxLength={120} /></Form.Item>
        <Form.Item name="semester" label="Học kỳ" rules={[{ required: true }]}><Select options={[{ value: 1, label: 'Học kỳ 1' }, { value: 2, label: 'Học kỳ 2' }]} /></Form.Item>
        <Form.Item name="order" label="Thứ tự" rules={[{ required: true }]}><InputNumber min={0} precision={0} /></Form.Item>
      </Form>
    </Modal>
  </div>;
};

const CourseList = () => {
  const navigate = useNavigate();
  const user = useSelector(state => state.auth.user);
  const sharedTools = [
    { path: '/attendance', label: 'Chuyên cần tổng hợp' },
    { path: '/grades', label: 'Sổ điểm tổng hợp' },
    { path: '/materials', label: 'Học liệu dùng chung' },
    { path: '/assignments', label: 'Bài tập tổng hợp' },
    { path: '/exams', label: 'Đề thi tổng hợp' },
  ].filter(tool => canVisit(user, tool.path));
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [year, setYear] = useState('ALL');
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await getCoursesApi();
      if (result?.EC !== 0) throw new Error(result?.EM || 'Không tải được môn học');
      setCourses(result.data || []);
      setError('');
    } catch (err) { setError(err.message || 'Không tải được môn học'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const years = useMemo(() => [...new Map(courses.map(course => [course.academicYearId, course.academicYearName])).entries()].map(([value, label]) => ({ value, label })), [courses]);
  const filtered = courses.filter(course => (year === 'ALL' || course.academicYearId === year) && (course.subjectName + ' ' + course.className + ' ' + course.teachers.join(' ')).toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi').trim()));
  return <div className="course-list">
    <div className="course-list-title"><Typography.Title level={2}>Môn học của tôi</Typography.Title><Tag>{filtered.length} môn học</Tag></div>
    <Space wrap className="course-filters"><Select aria-label="Năm học" style={{ minWidth: 160 }} value={year} onChange={setYear} options={[{ value: 'ALL', label: 'Tất cả năm học' }, ...years]} /><Input.Search aria-label="Tìm môn học" placeholder="Tìm môn, lớp, giáo viên" allowClear value={search} onChange={event => setSearch(event.target.value)} /></Space>
    {error && <Alert type="error" message={error} action={<Button onClick={load}>Thử lại</Button>} />}
    {loading ? <Skeleton active paragraph={{ rows: 6 }} /> : !filtered.length ? <Empty description="Chưa có môn học phù hợp" /> : <div className="course-grid">
      {filtered.map((course, index) => <button key={course._id} className="course-card" onClick={() => navigate('/courses/' + course._id)}>
        <div className={'course-cover course-cover-' + index % 4}><BookOutlined /><span>{course.subjectName}</span></div>
        <div className="course-card-info">
          <Typography.Title level={4}>{course.subjectName} · {course.className}</Typography.Title>
          <Typography.Text type="secondary">{course.academicYearName}{course.isCurrent ? ' · Hiện tại' : ''}</Typography.Text>
          <Typography.Text>{course.teachers.join(', ')}</Typography.Text>
          <span className="course-card-action">Vào môn học →</span>
        </div>
      </button>)}
    </div>}
    {!!sharedTools.length && <Collapse items={[{ key: 'shared', label: 'Tổng hợp học vụ và nội dung dùng chung', children: <Space wrap size="middle">{sharedTools.map(tool => <Link key={tool.path} to={tool.path}>{tool.label}</Link>)}</Space> }]} />}
  </div>;
};

export default function CoursesPage() {
  const { courseId } = useParams();
  return courseId ? <CourseDetail key={courseId} id={courseId} /> : <CourseList />;
}
