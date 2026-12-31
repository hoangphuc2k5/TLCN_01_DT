import { useState } from 'react';
import { Alert, Button, Form, Select, Skeleton, Space, message } from 'antd';
import ImportExcelButton from '../../components/ImportExcelButton';
import GradeEntryPanel from './GradeEntryPanel';
import GradeResultsTable from './GradeResultsTable';

const GradebookPanel = ({ course, onEditStateChange, canEnter, canExportGrades, onImportDone, onExport, years, classes, subjects, displayRows, getClassificationTag, filterClass, setFilterClass, filterSubject, setFilterSubject, filterSemester, setFilterSemester, filterYear, setFilterYear, page, setPage, hasNext, loading, error }) => {
  const [showAll, setShowAll] = useState(false);
  const [form] = Form.useForm();
  if (canEnter && !showAll) return <GradeEntryPanel course={course} onEditStateChange={onEditStateChange} form={form} years={years} classes={classes} subjects={subjects} load={onImportDone} onShowAll={() => setShowAll(true)} canExportGrades={canExportGrades} onExport={onExport} getClassificationTag={getClassificationTag} />;
  return (
  <>

                {(canEnter || canExportGrades) && (
                  <Space style={{ marginBottom: 16 }} wrap>
                    {canEnter && (
                      <Button type="primary" onClick={() => setShowAll(false)}>
                        Nhập điểm trực tiếp
                      </Button>
                    )}
                    {canEnter && <ImportExcelButton type="grades" onDone={onImportDone} course={course} />}
                    {canExportGrades && (
                      <Button
                        onClick={async () => {
                          try {
                            await onExport();
                          } catch {
                            message.error('Xuất Excel thất bại');
                          }
                        }}
                      >
                        Xuất Excel
                      </Button>
                    )}
                  </Space>
                )}

                <Space wrap style={{ marginBottom: 16 }}>
                  {!course && <>
                  <Select allowClear aria-label="Lọc theo năm học" placeholder="Lọc theo năm học"
                    style={{ width: 160 }} value={filterYear} onChange={setFilterYear}
                    options={years.map(year => ({ value: year._id, label: year.name }))} />
                  <Select
                    allowClear
                    aria-label="Lọc theo lớp" placeholder="Lọc theo Lớp"
                    style={{ width: 160 }}
                    value={filterClass}
                    onChange={setFilterClass}
                    options={classes.map((c) => ({ value: c._id, label: c.name }))}
                  />
                  <Select
                    allowClear
                    aria-label="Lọc theo môn" placeholder="Lọc theo Môn"
                    style={{ width: 160 }}
                    value={filterSubject}
                    onChange={setFilterSubject}
                    options={subjects.map((s) => ({ value: s._id, label: s.name }))}
                  />
                  </>}
                  <Select
                    allowClear
                    aria-label="Lọc theo học kỳ" placeholder="Lọc theo Học kỳ"
                    style={{ width: 140 }}
                    value={filterSemester}
                    onChange={setFilterSemester}
                    options={[
                      { value: 1, label: 'Học kỳ 1' },
                      { value: 2, label: 'Học kỳ 2' },
                    ]}
                  />
                  {(filterClass || filterSubject || filterSemester || filterYear) && (
                    <Button
                      onClick={() => {
                        setFilterClass(null);
                        setFilterSubject(null);
                        setFilterSemester(null);
                        setFilterYear(null);
                      }}
                    >
                      Xóa bộ lọc
                    </Button>
                  )}
                </Space>

                {loading ? <Skeleton active /> : error ? <Alert type="error" message={error} /> : <>
                  <GradeResultsTable key={page} rows={displayRows} />
                  {!filterClass && !course && (hasNext || page > 1) && <Space wrap>
                    <Button disabled={page === 1} onClick={() => setPage(page - 1)}>Nhóm trước</Button>
                    <span>Nhóm kết quả {page}</span>
                    <Button disabled={!hasNext} onClick={() => setPage(page + 1)}>Nhóm tiếp theo</Button>
                  </Space>}
                </>}
  </>
  );
};

export default GradebookPanel;
