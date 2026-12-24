import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Empty, Form, Input, Modal, Select, Spin, message } from 'antd';
import { getClassStudentsApi, getGradesApi, upsertGradeApi } from '../../services/api.service';
import useTeachingScope from '../../hooks/useTeachingScope';
import ImportExcelButton from '../../components/ImportExcelButton';
import { teachingId } from '../../utils/teaching-options';
import { GRADE_COLUMNS, cellError, createGridRow, isDirty, manualScores, pasteGradeCells, previewAverage, lockedGradeCell } from './grade-grid';
import GradeScoreDetails from './GradeScoreDetails';
import './grade-entry.css';

const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const GradeEntryPanel = ({ course, onEditStateChange, form, years, classes, subjects, load, onShowAll, onExport, canExportGrades, getClassificationTag }) => {
  const teaching = useTeachingScope({ form, classes, subjects, years, fixed: !!course });
  const classId = Form.useWatch('classId', form);
  const subjectId = Form.useWatch('subjectId', form);
  const academicYearId = Form.useWatch('academicYearId', form);
  const semester = Form.useWatch('semester', form);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const cellRefs = useRef({});
  const savingRef = useRef(false);
  const dirtyRows = rows.filter(isDirty);
  const invalid = dirtyRows.some(row => GRADE_COLUMNS.some(c => cellError(row.values[c.key])));
  const contextLocked = saving || dirtyRows.length > 0;

  useEffect(() => {
    onEditStateChange?.({ dirty: dirtyRows.length > 0, saving });
  }, [onEditStateChange, dirtyRows.length, saving]);

  useEffect(() => () => onEditStateChange?.({ dirty: false, saving: false }), [onEditStateChange]);

  useEffect(() => {
    if (course || teaching.blocked || contextLocked) return;
    if (!academicYearId) {
      const year = teaching.years.find(item => item.isCurrent) || [...teaching.years].sort((a, b) => new Date(b.startDate) - new Date(a.startDate))[0];
      if (year) form.setFieldValue('academicYearId', year._id);
    } else if (!classId) {
      const cls = teaching.classes.find(item => teachingId(item.academicYearId) === academicYearId);
      if (cls) { form.setFieldValue('classId', cls._id); teaching.changeClass(cls._id); }
    } else if (!subjectId && teaching.subjects.length) {
      form.setFieldValue('subjectId', teaching.subjects[0]._id);
    }
  }, [academicYearId, classId, subjectId, contextLocked, form, teaching, course]);

  useEffect(() => {
    let cancelled = false;
    setRows([]);
    setError('');
    if (!classId || !subjectId || !academicYearId || !semester || teaching.blocked) {
      setLoading(false);
      return undefined;
    }
    setLoading(true);
    Promise.all([
      getClassStudentsApi(classId),
      getGradesApi({ classId, subjectId, academicYearId, semester, ...(course ? { schoolId: course.schoolId } : {}) }),
    ]).then(([students, grades]) => {
      if (cancelled) return;
      if (students?.EC !== 0 || grades?.EC !== 0) throw new Error('Không tải được danh sách học sinh hoặc điểm. Vui lòng thử tải lại.');
      const byStudent = new Map((grades.data || []).map(grade => [teachingId(grade.studentId), grade]));
      const roster = [...(students.data || [])].sort((a, b) => (a.code || a.name).localeCompare(b.code || b.name, 'vi', { numeric: true }));
      setRows(roster.map(student => createGridRow(student, byStudent.get(teachingId(student)))));
    }).catch(reason => { if (!cancelled) setError(reason.message || 'Không tải được bảng điểm.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [classId, subjectId, academicYearId, semester, teaching.blocked, reloadKey, course]);
  const changeCell = (studentId, key, value) => setRows(current => current.map(row => teachingId(row.student) === studentId ? { ...row, values: { ...row.values, [key]: value }, saved: false, error: '' } : row));
  const moveCell = (event, rowIndex, colIndex) => {
    if (!['Enter', 'ArrowUp', 'ArrowDown'].includes(event.key) || event.isComposing) return;
    event.preventDefault();
    const next = rowIndex + (event.key === 'ArrowUp' || (event.key === 'Enter' && event.shiftKey) ? -1 : 1);
    const input = cellRefs.current[`${next}:${colIndex}`];
    input?.focus();
    input?.select();
  };
  const paste = (event, rowIndex, colIndex) => {
    const text = event.clipboardData.getData('text/plain');
    if (!/[\t\r\n]/.test(text)) return;
    event.preventDefault();
    try { setRows(pasteGradeCells(rows, rowIndex, colIndex, text)); }
    catch (reason) { message.error(reason.message); }
  };
  const save = async () => {
    if (savingRef.current || !dirtyRows.length || invalid || loading || error || teaching.blocked) return;
    try { await form.validateFields(); } catch { return; }
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    let success = 0, failed = 0;
    try {
      for (const row of dirtyRows) {
        try {
          const result = await upsertGradeApi({ classId, subjectId, academicYearId, semester, studentId: row.student._id, scores: manualScores(row), strategy: 'weighted', expectedUpdatedAt: row.grade?.updatedAt || null });
          if (result?.EC !== 0) throw new Error(result?.EM || 'Lưu không thành công.');
          const updated = { ...createGridRow(row.student, result.data), saved: true };
          setRows(current => current.map(item => teachingId(item.student) === teachingId(row.student) ? updated : item));
          success++;
        } catch (reason) {
          failed++;
          setRows(current => current.map(item => teachingId(item.student) === teachingId(row.student) ? { ...item, error: reason.message || 'Lưu không thành công.' } : item));
        }
      }
      if (success) { message.success(`Đã lưu điểm cho ${success} học sinh.`); await load(); }
      if (failed) message.error(`${failed} dòng chưa lưu được. Điểm đang nhập được giữ lại để bạn kiểm tra.`);
    } finally { savingRef.current = false; setSaving(false); }
  };
  const reset = () => Modal.confirm({ title: 'Hoàn tác các ô chưa lưu?', content: 'Các điểm đã lưu thành công vẫn được giữ nguyên.', okText: 'Hoàn tác', cancelText: 'Tiếp tục nhập', onOk: () => setRows(current => current.map(row => ({ ...row, values: { ...row.initial }, error: '' }))) });
  const ready = classId && subjectId && academicYearId && semester;

  return <section className="grade-entry-panel" aria-label="Sổ điểm nhập trực tiếp">
    <div className="grade-entry-topbar">
      <p className="grade-entry-intro">Nhập trực tiếp vào các ô điểm bên dưới. Mỗi học sinh có tối đa 3 điểm miệng, hệ số 1.</p>
      <div className="grade-entry-actions">
        <Button onClick={onShowAll} disabled={contextLocked}>Xem tất cả điểm</Button>
        <ImportExcelButton type="grades" course={course} disabled={contextLocked} onDone={async () => { setReloadKey(key => key + 1); await load(); }} />
        {canExportGrades && <Button onClick={async () => { try { await onExport(); } catch { message.error('Xuất Excel thất bại'); } }}>Xuất Excel</Button>}
      </div>
    </div>
    <Form form={form} layout="vertical" className="grade-entry-filters" initialValues={{ semester: 1, ...(course ? { classId: course.classId, subjectId: course.subjectId, academicYearId: course.academicYearId } : {}) }}>
      {course ? <>
        <Form.Item name="academicYearId" hidden rules={[{ required: true }, { validator: teaching.validator('academicYearId') }]}><Input /></Form.Item>
        <Form.Item name="classId" hidden rules={[{ required: true }, { validator: teaching.validator('classId') }]}><Input /></Form.Item>
        <Form.Item name="subjectId" hidden rules={[{ required: true }, { validator: teaching.validator('subjectId') }]}><Input /></Form.Item>
      </> : <>
      <Form.Item name="academicYearId" label="Năm học" rules={[{ required: true }, { validator: teaching.validator('academicYearId') }]}>
        <Select allowClear disabled={contextLocked || teaching.blocked} loading={teaching.loading} onChange={teaching.changeYear} options={teaching.years.map(item => ({ value: item._id, label: item.name }))} />
      </Form.Item>
      <Form.Item name="classId" label="Lớp" rules={[{ required: true }, { validator: teaching.validator('classId') }]}>
        <Select allowClear showSearch optionFilterProp="label" disabled={contextLocked || teaching.blocked} loading={teaching.loading} onChange={id => { teaching.changeClass(id); if (!teaching.restricted) { const cls = classes.find(item => item._id === id); form.setFieldValue('academicYearId', teachingId(cls?.academicYearId) || undefined); } }} options={teaching.classes.map(item => ({ value: item._id, label: item.name }))} />
      </Form.Item>
      <Form.Item name="subjectId" label="Môn" rules={[{ required: true }, { validator: teaching.validator('subjectId') }]}>
        <Select allowClear disabled={contextLocked || teaching.blocked} loading={teaching.loading} options={teaching.subjects.map(item => ({ value: item._id, label: item.name }))} />
      </Form.Item>
      </>}
      <Form.Item name="semester" label="Học kỳ" rules={[{ required: true }]}>
        <Select disabled={contextLocked} options={[{ value: 1, label: 'Học kỳ I' }, { value: 2, label: 'Học kỳ II' }]} />
      </Form.Item>
    </Form>
    {teaching.notice && <Alert type="warning" showIcon message={teaching.notice} />}
    <div className="grade-entry-toolbar">
      <p id="grade-grid-help"><strong>Tab</strong> sang ô · <strong>Enter / ↑ ↓</strong> xuống / lên dòng · <strong>Ctrl+V</strong> dán vùng điểm từ Excel. Ô trống chưa có điểm, số 0 vẫn được tính.</p>
      <div className="grade-entry-actions">
        <Button onClick={() => setReloadKey(key => key + 1)} disabled={!ready || contextLocked || loading || teaching.blocked}>Tải lại bảng</Button>
        <Button onClick={reset} disabled={!dirtyRows.length || saving}>Hoàn tác</Button>
        <Button type="primary" onClick={save} loading={saving} disabled={!dirtyRows.length || invalid || loading || !!error || teaching.blocked}>{dirtyRows.length ? `Lưu ${dirtyRows.length} học sinh` : 'Lưu thay đổi'}</Button>
      </div>
    </div>
    <p className="grade-entry-note" role="status">{saving ? 'Đang lưu từng học sinh…' : `${dirtyRows.length} học sinh có thay đổi chưa lưu`}</p>
    {!!dirtyRows.length && <p className="grade-entry-note">Lưu hoặc hoàn tác trước khi đổi lớp, môn, năm học hoặc học kỳ.</p>}
    {invalid && <Alert type="error" showIcon message="Có ô không hợp lệ. Chỉ nhập điểm từ 0 đến 10, dùng dấu phẩy hoặc dấu chấm thập phân." />}
    {error && <Alert type="error" showIcon message={error} />}
    {loading ? <div className="grade-entry-empty"><Spin tip="Đang tải học sinh và điểm…"><div /></Spin></div> : !ready ? <Empty description="Chọn năm học, lớp, môn và học kỳ để bắt đầu nhập điểm." /> : !error && !rows.length ? <Empty description="Lớp chưa có học sinh." /> : !error && <div className="grade-entry-scroll" role="region" aria-label="Bảng nhập điểm học sinh" aria-describedby="grade-grid-help" tabIndex={0}>
      <table className="grade-entry-table">
        <thead><tr><th scope="col" className="grade-student-heading">Học sinh <span>({rows.length})</span></th>{GRADE_COLUMNS.map(c => <th key={c.key} scope="col">{c.label}<small>Hệ số {c.weight}</small></th>)}<th scope="col">ĐTB<small>Tạm tính</small></th><th scope="col">Xếp loại</th><th scope="col">Trạng thái</th></tr></thead>
        <tbody>{rows.map((row, i) => {
          const average = previewAverage(row);
          return <tr key={row.student._id} className={isDirty(row) ? 'grade-row-dirty' : ''}>
            <th scope="row" className="grade-student-heading"><span className="grade-student-name">{i + 1}. {row.student.name}</span><small>{row.student.code || 'Chưa có mã học sinh'}</small><GradeScoreDetails row={row} />{row.error && <span className="grade-row-error" role="alert">{row.error}</span>}</th>
            {GRADE_COLUMNS.map((column, j) => {
              const invalidCell = cellError(row.values[column.key]);
              const locked = lockedGradeCell(row, column.key);
              return <td key={column.key}><input ref={element => { cellRefs.current[`${i}:${j}`] = element; }} aria-label={`${column.label} — ${row.student.name}`} aria-invalid={!!invalidCell} readOnly={locked} title={locked ? `${row.originals[column.key].note}. Điểm đồng bộ; sửa tại bài làm gốc.` : invalidCell || column.label} type="text" inputMode="decimal" autoComplete="off" value={row.values[column.key]} disabled={saving} onChange={event => { if (!locked) changeCell(row.student._id, column.key, event.target.value); }} onKeyDown={event => moveCell(event, i, j)} onPaste={event => paste(event, i, j)} /></td>;
            })}
            <td className="grade-average">{average == null ? '—' : numberFormat.format(average)}</td>
            <td>{getClassificationTag(average == null ? null : average >= 8 ? 'Giỏi' : average >= 6.5 ? 'Khá' : average >= 5 ? 'Trung bình' : 'Yếu')}</td>
            <td className="grade-row-status">{row.error ? 'Chưa lưu được' : isDirty(row) ? 'Chưa lưu' : row.saved ? 'Đã lưu' : row.grade ? 'Đã có điểm' : 'Chưa có điểm'}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>}
    <p className="grade-entry-note">ĐTB = tổng (điểm × hệ số) / tổng hệ số các điểm đã có. Ô có điểm đồng bộ từ bài làm chỉ xem, không nhập đè tại đây. Các cột cũ ngoài bảng được giữ nguyên khi lưu.</p>
  </section>;
};
export default GradeEntryPanel;
