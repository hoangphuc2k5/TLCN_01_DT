import { useEffect, useMemo, useState } from 'react';
import { Form } from 'antd';
import { useSelector } from 'react-redux';
import { getAssignmentsApi } from '../services/api.service';
import { teachingId, teachingOptions } from '../utils/teaching-options';

export default function useTeachingScope({ form, classes, subjects, years = [], enabled = true, course, fixed = !!course }) {
  const user = useSelector(state => state.auth.user);
  const restricted = ['SUBJECT_TEACHER', 'HOMEROOM_TEACHER'].includes(user?.role);
  const classId = Form.useWatch('classId', form);
  const subjectId = Form.useWatch('subjectId', form);
  const academicYearId = Form.useWatch('academicYearId', form);
  const [assignments, setAssignments] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!restricted || !enabled) return undefined;
    let cancelled = false;
    setLoaded(false);
    setError('');
    getAssignmentsApi().then(result => {
      if (cancelled) return;
      if (result?.EC !== 0) throw new Error('Không tải được phân công giảng dạy. Vui lòng tải lại trang.');
      setAssignments(result.data || []);
    }).catch(() => {
      if (!cancelled) {
        setAssignments([]);
        setError('Không tải được phân công giảng dạy. Vui lòng tải lại trang.');
      }
    }).finally(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, [enabled, restricted, user?._id]);

  const options = useMemo(() => teachingOptions({ user, assignments: loaded && !error ? assignments : [], classes, subjects, years, classId, academicYearId, course }), [user, assignments, loaded, error, classes, subjects, years, classId, academicYearId, course]);
  useEffect(() => {
    if (fixed || !restricted || !loaded || error || !enabled) return;
    const own = assignments.filter(item => teachingId(item.teacherId) === teachingId(user?._id));
    if (academicYearId && !own.some(item => teachingId(item.academicYearId) === teachingId(academicYearId))) {
      form.setFieldsValue({ academicYearId: undefined, classId: undefined, subjectId: undefined, studentId: undefined });
    } else if (classId && !options.classes.some(item => teachingId(item) === teachingId(classId))) {
      form.setFieldsValue({ classId: undefined, subjectId: undefined, studentId: undefined });
    } else if (subjectId && !options.subjects.some(item => teachingId(item) === teachingId(subjectId))) {
      form.setFieldValue('subjectId', undefined);
    }
  }, [assignments, classId, academicYearId, subjectId, form, restricted, loaded, error, enabled, options.classes, options.subjects, user?._id, fixed]);

  const loading = restricted && !loaded;
  const courseError = !loading && options.courseDenied ? 'Bạn không có phân công giảng dạy cho lớp, môn và năm học này.' : '';
  const validator = field => async (_rule, value) => {
    if (!restricted || !value) return;
    if (loading) throw new Error('Đang tải phân công giảng dạy. Vui lòng chờ.');
    if (error || courseError) throw new Error(error || courseError);
    const list = field === 'classId' ? options.classes : field === 'subjectId' ? options.subjects : options.years;
    if (!list.some(item => teachingId(item) === teachingId(value))) throw new Error('Lựa chọn không thuộc phân công giảng dạy của bạn.');
  };
  const changeClass = value => {
    if (!restricted) return;
    const classroom = classes.find(item => teachingId(item) === teachingId(value));
    form.setFieldsValue({ subjectId: undefined, academicYearId: classroom ? teachingId(classroom.academicYearId) || undefined : undefined });
  };
  const changeYear = () => {
    if (restricted) form.setFieldsValue({ classId: undefined, subjectId: undefined, studentId: undefined });
  };
  return {
    ...options, loading, validator, changeClass, changeYear,
    blocked: loading || !!error || !!courseError,
    notice: error || courseError || (restricted && loaded && !assignments.some(item => teachingId(item.teacherId) === teachingId(user?._id)) ? 'Bạn chưa có phân công giảng dạy. Liên hệ nhà trường để kiểm tra lớp, môn và năm học.' : ''),
  };
}
