import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Alert, Button, Card, Skeleton, Typography, message } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { getCourseApi, placeCourseItemApi } from '../../services/api/learning.api';
import { can } from '../../utils/permissions';
import MaterialsPage from '../library/MaterialsPage';
import AssignmentsPage from '../assignments/AssignmentsPage';
import ExamsPage from '../exams/ExamsPage';
import ExamWorkPage from '../exams/ExamWorkPage';
import './courses.css';

const activityTypes = {
  materials: { title: 'Học liệu', resource: 'materials', type: 'MATERIAL' },
  assignments: { title: 'Bài tập nộp file', resource: 'assignments', type: 'ASSIGNMENT' },
  practice: { title: 'Bài tập câu hỏi', resource: 'exams', type: 'EXAM', examType: 'HOMEWORK' },
  exams: { title: 'Bài kiểm tra', resource: 'exams', type: 'EXAM', examType: 'EXAM' },
};

export default function CourseActivityPage({ mode = 'detail' }) {
  const { courseId, activityType, resourceId, sectionId, attemptId } = useParams();
  const navigate = useNavigate();
  const user = useSelector(state => state.auth.user);
  const [course, setCourse] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const requestVersion = useRef(0);
  const type = activityTypes[activityType];
  const coursePath = '/courses/' + courseId;
  const detailPath = coursePath + '/activity/' + activityType + '/' + resourceId;
  const load = useCallback(async () => {
    const version = ++requestVersion.current;
    try {
      const response = await getCourseApi(courseId);
      if (response?.EC !== 0) throw new Error(response?.EM || 'Không tải được môn học');
      if (version === requestVersion.current) { setCourse(response.data); setError(''); }
    } catch (reason) { if (version === requestVersion.current) setError(reason.message || 'Không tải được môn học'); }
    finally { if (version === requestVersion.current) setLoading(false); }
  }, [courseId]);
  useEffect(() => { setLoading(true); load(); return () => { requestVersion.current += 1; }; }, [load]);
  const goBack = () => navigate(coursePath);
  const finishCreation = async id => {
    if (!id) return goBack();
    if (sectionId !== 'general') {
      try {
        const response = await placeCourseItemApi(courseId, { resourceId: id, type: type.type, sectionId });
        if (response?.EC !== 0) message.warning(response?.EM || 'Đã tạo hoạt động trong nội dung chung');
      } catch { message.warning('Đã tạo hoạt động. Có thể chuyển chương tại trang môn học.'); }
    }
    await load();
    navigate(coursePath + '/activity/' + activityType + '/' + id, { replace: true });
  };
  if (loading || (!error && course && String(course._id) !== courseId)) return <Skeleton active paragraph={{ rows: 6 }} />;
  if (error || !course) return <Alert type="error" showIcon message={error || 'Không tìm thấy môn học'} action={<Button onClick={load}>Thử lại</Button>} />;
  const create = mode === 'create';
  const section = create ? course.sections.find(row => String(row._id || 'general') === sectionId) : course.sections.find(row => row.items.some(item => String(item.resourceId) === resourceId && item.type === type?.type && (!type.examType || item.activityType === type.examType || (type.examType === 'EXAM' && !item.activityType))));
  const item = !create && section?.items.find(item => String(item.resourceId) === resourceId && item.type === type?.type);
  const allowedCreate = type && can(user, type.resource, 'create') && (activityType !== 'assignments' || can(user, 'assignments', 'execute'));
  const allowedWork = user?.role === 'STUDENT' && (type?.examType ? can(user, 'exams', 'execute') && !!attemptId : activityType === 'assignments' && can(user, 'assignments', 'create'));
  if (!type || !course.permissions[type.resource] || !section || (create && !allowedCreate) || (!create && !item) || (mode === 'work' && !allowedWork)) {
    return <Alert type="error" showIcon message="Không tìm thấy hoạt động hoặc bạn không có quyền truy cập" action={<Button onClick={goBack}>Về môn học</Button>} />;
  }
  const props = {
    course, selectedId: resourceId, activityOnly: true, standalone: true,
    createRequest: create ? 'new' : undefined, onCreated: finishCreation,
    onCancelCreate: goBack, onChanged: create ? undefined : load, onDeleted: goBack,
  };
  if (mode === 'work' && type.examType) return <ExamWorkPage key={attemptId} course={course} item={item} attemptId={attemptId} detailPath={detailPath} />;
  return <div className="course-detail course-activity-page">
    <Link className="course-back" to={mode === 'work' ? detailPath : coursePath} state={mode === 'detail' ? { focusActivity: resourceId } : undefined}><ArrowLeftOutlined /> {course.subjectName} · {course.className}{mode === 'work' ? ' / ' + item.title : ''}</Link>
    <Card size="small" className="course-detail-header">
      <Typography.Text type="secondary">{section.title} · {type.title}</Typography.Text>
      <Typography.Title level={2}>{create ? 'Thêm ' + type.title.toLocaleLowerCase('vi') : item.title}</Typography.Title>
    </Card>
    {activityType === 'materials' && <MaterialsPage key={resourceId || sectionId} {...props} />}
    {activityType === 'assignments' && <AssignmentsPage key={resourceId || sectionId} {...props} workPage={mode === 'work'} onStartWork={() => navigate(detailPath + '/work')} onWorkDone={() => navigate(detailPath)} />}
    {type.examType && <ExamsPage key={resourceId || sectionId} {...props} activityType={type.examType} onStartWork={id => navigate(detailPath + '/attempt/' + id)} />}
  </div>;
}
