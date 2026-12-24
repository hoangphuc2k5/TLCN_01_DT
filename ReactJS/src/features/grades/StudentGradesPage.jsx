import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Select, Space, message } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import { useSelector } from 'react-redux';
import { downloadExport, getAcademicYearsApi, getGradesApi } from '../../services/api.service';
import { canExport } from '../../utils/permissions';
import GradeResultsTable from './GradeResultsTable';

const semesters = [{ value: 1, label: 'Học kỳ 1' }, { value: 2, label: 'Học kỳ 2' }];

export default function StudentGradesPage() {
  const user = useSelector(state => state.auth.user);
  const [years, setYears] = useState([]);
  const [academicYearId, setAcademicYearId] = useState();
  const [semester, setSemester] = useState();
  const [result, setResult] = useState(null);
  const [revision, setRevision] = useState(0);
  const params = useMemo(() => ({ ...(academicYearId && { academicYearId }), ...(semester && { semester }) }), [academicYearId, semester]);

  useEffect(() => {
    let active = true;
    getAcademicYearsApi().then(response => {
      if (active && response?.EC === 0) setYears(response.data || []);
    }).catch(() => { if (active) setYears([]); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    getGradesApi(params).then(response => {
      if (response?.EC !== 0) throw new Error(response?.EM || 'Không tải được điểm số');
      if (active) setResult({ params, revision, rows: response.data || [] });
    }).catch(error => {
      if (active) setResult({ params, revision, rows: [], error: error.message || 'Không tải được điểm số' });
    });
    return () => { active = false; };
  }, [params, revision]);

  const loading = !result || result.params !== params || result.revision !== revision;
  const rows = loading ? [] : result.rows;
  const yearNames = new Map(years.map(year => [String(year._id), year.name]));

  return <section className="app-page-content" aria-label="Bảng điểm cá nhân">
    <Space wrap style={{ marginBottom: 16 }}>
      {years.length > 0 && <Select allowClear aria-label="Lọc theo năm học" placeholder="Tất cả năm học"
        style={{ width: 170 }} value={academicYearId} onChange={setAcademicYearId}
        options={years.map(year => ({ value: year._id, label: year.name }))} />}
      <Select allowClear aria-label="Lọc theo học kỳ" placeholder="Tất cả học kỳ" style={{ width: 150 }}
        value={semester} onChange={setSemester} options={semesters} />
      {canExport(user, 'grades') && <Button icon={<DownloadOutlined aria-hidden="true" />} disabled={loading || !rows.length} onClick={async () => {
        try { await downloadExport('grades', params); }
        catch { message.error('Xuất Excel thất bại'); }
      }}>Xuất Excel</Button>}
    </Space>
    {!loading && result.error ? <Alert type="error" showIcon message={result.error}
      action={<Button onClick={() => setRevision(count => count + 1)}>Thử lại</Button>} /> :
      <GradeResultsTable rows={rows} studentView yearNames={yearNames} loading={loading} />}
  </section>;
}
