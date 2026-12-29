import { useCallback, useEffect, useMemo, useState } from 'react';
import { Tabs, message } from 'antd';
import dayjs from 'dayjs';
import { useSelector } from 'react-redux';
import {
  getAcademicYearsApi,
  getClassesApi,
  getGradesApi,
  getSubjectsApi,
  downloadExport,
} from '../../services/api.service';
import { can, canExport } from '../../utils/permissions';
import { ROLES } from '../../constants/roles';
import GradeClassificationTag from './GradeClassificationTag';
import GradebookPanel from './GradebookPanel';
import GradeSummaryPanel from './GradeSummaryPanel';
import StudentGradesPage from './StudentGradesPage';
import { summarizeGradeAverages } from './grade-summary';

const getClassificationTag = classification => <GradeClassificationTag classification={classification} />;
const PAGE_SIZE = 200;

function useGradeRows(params, revision, enabled = true) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    const read = async () => {
      const rows = [];
      let page;
      do {
        const response = await getGradesApi({ ...params, offset: (params.offset || 0) + rows.length });
        if (!active) return;
        if (response?.EC !== 0) throw new Error(response?.EM || 'Không tải được sổ điểm');
        page = response.data || [];
        rows.push(...page);
      } while (params.classId && page.length === PAGE_SIZE);
      setResult({ params, revision, rows });
    };
    read().catch(error => {
      if (active) setResult({ params, revision, rows: [], error: error.message });
    });
    return () => { active = false; };
  }, [params, revision, enabled]);
  if (!enabled || result?.params !== params || result?.revision !== revision) return { rows: [], loading: enabled };
  return result;
}

const GradeManagementPage = ({ course, onEditStateChange }) => {
  const user = useSelector((s) => s.auth.user);
  const canEnter = can(user, 'grades', 'create') && can(user, 'grades', 'update');
  const [classes, setClasses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [years, setYears] = useState([]);
  const [filterClass, setFilterClass] = useState(null);
  const [filterSubject, setFilterSubject] = useState(null);
  const [filterSemester, setFilterSemester] = useState(null);
  const [filterYear, setFilterYear] = useState(null);
  const [summaryClassId, setSummaryClassId] = useState(null);
  const [summarySemester, setSummarySemester] = useState(1);
  const [summaryYear, setSummaryYear] = useState(null);
  const [detailsPage, setDetailsPage] = useState(1);
  const [revision, setRevision] = useState(0);

  const load = useCallback(() => setRevision(value => value + 1), []);
  const detailsParams = useMemo(() => ({
    ...(course ? { schoolId: course.schoolId, classId: course.classId, subjectId: course.subjectId, academicYearId: course.academicYearId } : {
      ...(filterClass && { classId: filterClass }),
      ...(filterSubject && { subjectId: filterSubject }),
      ...(filterYear && { academicYearId: filterYear }),
    }),
    ...(filterSemester && { semester: filterSemester }),
    ...(!course && !filterClass && detailsPage > 1 && { offset: (detailsPage - 1) * PAGE_SIZE }),
  }), [course, filterClass, filterSubject, filterYear, filterSemester, detailsPage]);
  const summaryParams = useMemo(() => ({
    classId: summaryClassId, academicYearId: summaryYear, semester: summarySemester,
  }), [summaryClassId, summaryYear, summarySemester]);
  const details = useGradeRows(detailsParams, revision);
  const summary = useGradeRows(summaryParams, revision, !!summaryClassId && !!summaryYear && !course);

  useEffect(() => {
    (async () => {
      const [c, s, y] = await Promise.all([
        !course || canEnter ? getClassesApi() : null,
        !course || canEnter ? getSubjectsApi() : null,
        !course || canEnter ? getAcademicYearsApi() : null,
      ]);
      if (c?.EC === 0) {
        setClasses(c.data || []);
        if (c.data?.length > 0) setSummaryClassId(c.data[0]._id);
      }
      if (s?.EC === 0) setSubjects(s.data || []);
      if (y?.EC === 0) {
        const availableYears = y.data || [];
        setYears(availableYears);
        setSummaryYear((availableYears.find(year => year.isCurrent) || availableYears[0])?._id || null);
      }
    })().catch(() => message.error('Không tải được sổ điểm'));
  }, [course, canEnter]);

  const summaryData = useMemo(() => {
    if (!summaryClassId) return { students: [], subjects: [], stats: { excellent: 0, good: 0, average: 0, weak: 0 } };
    const classGrades = summary.rows;
    const subMap = new Map();
    classGrades.forEach((g) => {
      const sId = g.subjectId?._id || g.subjectId;
      const sName = g.subjectId?.name || 'Môn';
      if (sId && !subMap.has(String(sId))) subMap.set(String(sId), { id: sId, name: sName });
    });
    const subList = [...subMap.values()];

    const stuMap = new Map();
    classGrades.forEach((g) => {
      const stId = g.studentId?._id || g.studentId;
      const stName = g.studentId?.name || 'Học sinh';
      const stCode = g.studentId?.code || '';
      if (!stId) return;
      if (!stuMap.has(String(stId))) {
        stuMap.set(String(stId), { id: stId, name: stName, code: stCode, scores: {} });
      }
      const entry = stuMap.get(String(stId));
      entry.scores[String(g.subjectId?._id || g.subjectId)] = g.average;
    });

    const stuList = [...stuMap.values()].map((st) => {
      const { average, classification } = summarizeGradeAverages(Object.values(st.scores));
      return { ...st, gpa: average, classification: classification || '—' };
    });

    const stats = { excellent: 0, good: 0, average: 0, weak: 0 };
    stuList.forEach((st) => {
      if (st.classification === 'GIỎI') stats.excellent += 1;
      else if (st.classification === 'KHÁ') stats.good += 1;
      else if (st.classification === 'TRUNG BÌNH') stats.average += 1;
      else if (st.classification === 'YẾU') stats.weak += 1;
    });

    return { students: stuList, subjects: subList, stats };
  }, [summary.rows, summaryClassId]);

  const exportClassGradeSummary = () => {
    if (!summaryData.students.length) {
      message.warning('Không có dữ liệu điểm để xuất');
      return;
    }
    const currentClassName = classes.find((c) => c._id === summaryClassId)?.name || 'Lop';
    const headerRow = [
      'STT',
      'Mã Học Sinh',
      'Họ và Tên',
      ...summaryData.subjects.map((s) => s.name),
      'Điểm TB Chung',
      'Xếp Loại Học Lực',
    ];

    const dataRows = summaryData.students.map((st, idx) => {
      const subjectScores = summaryData.subjects.map((s) => {
        const val = st.scores[String(s.id)];
        return val != null ? val : '';
      });
      return [
        idx + 1,
        st.code || '',
        `"${(st.name || '').replace(/"/g, '""')}"`,
        ...subjectScores,
        st.gpa != null ? st.gpa : '',
        st.classification || '',
      ].join(',');
    });

    const csvContent =
      '\uFEFF' +
      [
        `"BẢNG TỔNG HỢP ĐIỂM VÀ GPA LỚP: ${currentClassName.toUpperCase()} - HỌC KỲ ${summarySemester}"`,
        `"Thời gian xuất: ${dayjs().format('DD/MM/YYYY HH:mm')}"`,
        '',
        headerRow.join(','),
        ...dataRows,
      ].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Bang_Diem_Tong_Ket_${currentClassName}_HK${summarySemester}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    message.success('Đã xuất bảng điểm tổng kết lớp thành công');
  };

  const changeFilter = setter => value => { setDetailsPage(1); setter(value); };
  const gradebook = <GradebookPanel
    course={course} onEditStateChange={onEditStateChange} canEnter={canEnter} canExportGrades={canExport(user, 'grades')}
    onImportDone={load} onExport={() => {
      const params = { ...detailsParams };
      delete params.offset;
      return downloadExport('grades', params);
    }}
    years={years} classes={classes} subjects={subjects} displayRows={details.rows} getClassificationTag={getClassificationTag}
    filterClass={filterClass} setFilterClass={changeFilter(setFilterClass)}
    filterSubject={filterSubject} setFilterSubject={changeFilter(setFilterSubject)}
    filterSemester={filterSemester} setFilterSemester={changeFilter(setFilterSemester)}
    filterYear={filterYear} setFilterYear={changeFilter(setFilterYear)}
    page={detailsPage} setPage={setDetailsPage} hasNext={details.rows.length === PAGE_SIZE}
    loading={details.loading} error={details.error}
  />;
  if (course) return gradebook;

  return (
    <div>
      <Tabs
        defaultActiveKey="details"
        items={[
          {
            key: 'details',
            label: 'Sổ điểm chi tiết các môn',
            children: (
              gradebook
            ),
          },
          {
            key: 'summary',
            label: 'Bảng tổng kết ĐTB & Học lực cả lớp',
            children: (
<GradeSummaryPanel summaryData={summaryData} classes={classes} years={years} summaryClassId={summaryClassId} setSummaryClassId={setSummaryClassId} summarySemester={summarySemester} setSummarySemester={setSummarySemester} summaryYear={summaryYear} setSummaryYear={setSummaryYear} loading={summary.loading} error={summary.error} canExport={canExport(user, 'grades')} onExport={exportClassGradeSummary} getClassificationTag={getClassificationTag} />
            ),
          },
        ]}
      />
    </div>
  );
};

export default function GradesPage(props) {
  const isStudent = useSelector(state => state.auth.user?.role === ROLES.STUDENT);
  return isStudent && !props.course ? <StudentGradesPage /> : <GradeManagementPage {...props} />;
}
