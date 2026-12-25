import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Checkbox, DatePicker, Form, Input, Modal, Select, Space, Table } from 'antd';
import { getClassesApi } from '../../services/api.service';
import { createSchoolTransfers, getTransferSchools, getTransferStudents, previewSchoolTransfers } from '../../services/api/schoolTransfers.api';
import { EDUCATION_LEVELS, educationLevelLabel, gradeOptions } from '../../utils/education-levels';
import { destinationOptions, managesTransferSchool, MAX_TRANSFER_BATCH } from './school-transfer-options';
import TransferResult from './TransferResult';

const allGrades = gradeOptions(EDUCATION_LEVELS.map(({ value }) => value));

export default function SchoolTransferCreate({ user, onClose, onCreated }) {
  const [form] = Form.useForm();
  const [schools, setSchools] = useState([]);
  const [classes, setClasses] = useState([]);
  const [schoolId, setSchoolId] = useState();
  const [filters, setFilters] = useState({ page: 1, limit: 10 });
  const [directory, setDirectory] = useState({ users: [], total: 0 });
  const [selected, setSelected] = useState(new Map());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [payload, setPayload] = useState(null);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [loadingSchools, setLoadingSchools] = useState(true);
  const sourceSchools = useMemo(() => schools.filter(school => managesTransferSchool(user, school)), [schools, user]);
  const eligibleDestinations = useMemo(() => destinationOptions(schools, [...selected.values()]), [schools, selected]);
  const destinationId = Form.useWatch('toSchoolId', form);
  const destination = eligibleDestinations.find(school => school._id === destinationId);
  const visibleCount = directory.users.filter(student => selected.has(student._id)).length;

  useEffect(() => {
    let active = true;
    getTransferSchools().then(response => {
      if (!active) return;
      if (response?.EC !== 0) throw new Error(response?.EM || 'Không tải được danh sách trường');
      setSchools(response.data || []);
      const available = (response.data || []).filter(school => managesTransferSchool(user, school));
      if (available.length === 1) setSchoolId(available[0]._id);
    }).catch(problem => { if (active) setError(problem.message); })
      .finally(() => { if (active) setLoadingSchools(false); });
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    if (!schoolId) return;
    let active = true;
    getClassesApi({ schoolId, gradeLevel: filters.gradeLevel }).then(response => {
      if (active && response?.EC === 0) setClasses(response.data || []);
    }).catch(problem => { if (active) setError(problem.message); });
    return () => { active = false; };
  }, [schoolId, filters.gradeLevel]);

  useEffect(() => {
    if (!schoolId) return;
    let active = true;
    getTransferStudents({ schoolId, ...filters }).then(response => {
      if (!active) return;
      if (response?.EC !== 0) throw new Error(response?.EM || 'Không tải được danh sách học sinh');
      setDirectory(response.data);
    }).catch(problem => { if (active) setError(problem.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [schoolId, filters]);

  function setFilter(name, value) {
    setLoading(true);
    setFilters(current => ({ ...current, [name]: value, ...(name === 'gradeLevel' ? { classId: undefined } : {}), page: 1 }));
  }

  function selectSchool(value) {
    setSchoolId(value);
    setClasses([]);
    setDirectory({ users: [], total: 0 });
    setLoading(true);
    setFilters(current => ({ ...current, classId: undefined, page: 1 }));
  }

  function selectStudents(students, checked) {
    const next = new Map(selected);
    for (const student of students) {
      if (checked) next.set(student._id, student);
      else next.delete(student._id);
    }
    if (next.size > MAX_TRANSFER_BATCH) {
      setError(`Mỗi lần gửi tối đa ${MAX_TRANSFER_BATCH} học sinh.`);
      return;
    }
    setError('');
    setSelected(next);
    const currentDestination = form.getFieldValue('toSchoolId');
    const stillEligible = destinationOptions(schools, [...next.values()]).find(school => school._id === currentDestination);
    if (!stillEligible) form.resetFields(['toSchoolId', 'toEducationLevel']);
    else if (!stillEligible.levels.includes(form.getFieldValue('toEducationLevel'))) form.resetFields(['toEducationLevel']);
  }

  async function selectAllMatches() {
    setBusy(true);
    setError('');
    try {
      const response = await getTransferStudents({ schoolId, ...filters, page: 1, limit: MAX_TRANSFER_BATCH });
      if (response?.EC !== 0) throw new Error(response?.EM || 'Không tải được toàn bộ kết quả');
      if (response.data.total > MAX_TRANSFER_BATCH) throw new Error(`Hãy lọc danh sách xuống tối đa ${MAX_TRANSFER_BATCH} học sinh.`);
      selectStudents(response.data.users, true);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  async function check(values) {
    if (!selected.size) return setError('Chọn ít nhất một học sinh để xem trước.');
    const data = { ...values, studentIds: [...selected.keys()], requestedDate: values.requestedDate.toISOString() };
    setBusy(true);
    setError('');
    try {
      const response = await previewSchoolTransfers(data);
      if (response?.EC !== 0) throw new Error(response?.EM || 'Không kiểm tra được hồ sơ');
      setPayload(data);
      setPreview(response.data);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    setBusy(true);
    setError('');
    try {
      const studentIds = preview.results.filter(row => row.ok).map(row => row.studentId);
      const response = await createSchoolTransfers({ ...payload, studentIds });
      if (response?.EC !== 0) throw new Error(response?.EM || 'Không gửi được hồ sơ');
      onCreated();
      if (response.data.failed) setResult(response.data);
      else onClose();
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  return <Modal open width={920} title={result ? 'Kết quả gửi hồ sơ' : preview ? 'Xem trước hồ sơ chuyển trường' : 'Tạo yêu cầu chuyển trường'}
    onCancel={busy ? undefined : onClose} closable={!busy} maskClosable={!busy}
    footer={result ? <Button type="primary" onClick={onClose}>Đóng</Button> : [
      <Button key="back" disabled={busy} onClick={preview ? () => { setPreview(null); setError(''); } : onClose}>{preview ? 'Quay lại' : 'Hủy'}</Button>,
      <Button key={preview ? 'send' : 'preview'} type="primary" loading={busy} disabled={preview ? !preview.succeeded : !selected.size}
        onClick={preview ? send : () => form.submit()}>{preview ? 'Gửi hồ sơ' : 'Xem trước'}</Button>,
    ]}>
    {error && <Alert type="error" showIcon role="alert" message={error} style={{ marginBottom: 16 }} />}
    {result ? <TransferResult report={result} done /> : preview ? <Space direction="vertical" style={{ width: '100%' }}>
      <p>{schools.find(school => school._id === payload.toSchoolId)?.name} · {educationLevelLabel(payload.toEducationLevel)}</p>
      <TransferResult report={preview} />
    </Space> : <>
      <Space wrap style={{ marginBottom: 12 }}>
        <Select aria-label="Trường đi" placeholder="Chọn trường đi" loading={loadingSchools} value={schoolId}
          disabled={busy || sourceSchools.length === 1} onChange={selectSchool} style={{ minWidth: 180 }} showSearch optionFilterProp="label"
          options={sourceSchools.map(school => ({ value: school._id, label: school.name }))} />
        <Input.Search aria-label="Tìm học sinh" placeholder="Tên hoặc mã học sinh" allowClear disabled={busy || !schoolId}
          onSearch={value => setFilter('q', value.trim())} />
        <Select aria-label="Lớp" placeholder="Tất cả lớp" allowClear style={{ minWidth: 125 }} value={filters.classId}
          disabled={busy || !schoolId} onChange={value => setFilter('classId', value)}
          options={classes.map(item => ({ value: item._id, label: item.name }))} />
        <Select aria-label="Khối" placeholder="Tất cả khối" allowClear style={{ minWidth: 125 }} value={filters.gradeLevel}
          disabled={busy || !schoolId} options={allGrades} onChange={value => setFilter('gradeLevel', value)} />
        <Select aria-label="Cấp học" placeholder="Tất cả cấp học" allowClear style={{ minWidth: 150 }} value={filters.educationLevel}
          disabled={busy || !schoolId} options={EDUCATION_LEVELS} onChange={value => setFilter('educationLevel', value)} />
      </Space>
      <Space wrap style={{ display: 'flex', marginBottom: 8 }}>
        <span aria-live="polite">Đã chọn {selected.size} học sinh</span>
        {directory.total > filters.limit && directory.total <= MAX_TRANSFER_BATCH &&
          <Button size="small" disabled={loading} loading={busy} onClick={selectAllMatches}>Chọn tất cả kết quả</Button>}
        {selected.size > 0 && <Button size="small" disabled={busy} onClick={() => selectStudents([...selected.values()], false)}>Bỏ chọn tất cả</Button>}
      </Space>
      <Table size="small" rowKey="_id" dataSource={directory.users} loading={Boolean(schoolId && loading)} scroll={{ x: 520 }}
        locale={{ emptyText: schoolId ? 'Không tìm thấy học sinh' : 'Chọn trường đi để tìm học sinh' }}
        pagination={{ current: filters.page, pageSize: filters.limit, total: directory.total, showSizeChanger: false, disabled: busy,
          onChange: page => { setLoading(true); setFilters(current => ({ ...current, page })); } }}
        columns={[
          { title: <Checkbox aria-label="Chọn tất cả học sinh trên trang" disabled={busy || !directory.users.length}
            checked={visibleCount > 0 && visibleCount === directory.users.length}
            indeterminate={visibleCount > 0 && visibleCount < directory.users.length}
            onChange={event => selectStudents(directory.users, event.target.checked)} />, width: 50,
          render: (_, student) => <Checkbox aria-label={`Chọn ${student.name}`} checked={selected.has(student._id)} disabled={busy}
            onChange={event => selectStudents([student], event.target.checked)} /> },
          { title: 'Học sinh', render: (_, student) => student.code ? `${student.name} (${student.code})` : student.name },
          { title: 'Lớp', render: (_, student) => student.classId?.name || '—' },
          { title: 'Cấp học', render: (_, student) => educationLevelLabel(student.educationLevel) },
          { title: 'Hồ sơ đang mở', render: (_, student) => student.hasOpenTransfer ? 'Có' : '—' },
        ]} />
      <Form form={form} layout="vertical" onFinish={check} scrollToFirstError disabled={busy} style={{ marginTop: 12 }}>
        <Form.Item name="toSchoolId" label="Trường đến" rules={[{ required: true, message: 'Chọn trường tiếp nhận' }]}
          extra={selected.size > 0 && !eligibleDestinations.length ? 'Không có trường tiếp nhận phù hợp với học sinh đã chọn.' : undefined}>
          <Select showSearch optionFilterProp="label" disabled={!eligibleDestinations.length} placeholder="Chọn trường tiếp nhận"
            options={eligibleDestinations.map(school => ({ value: school._id, label: `${school.name} (${school.code})` }))}
            onChange={id => {
              const levels = eligibleDestinations.find(school => school._id === id)?.levels || [];
              form.setFieldValue('toEducationLevel', levels.length === 1 ? levels[0] : undefined);
            }} />
        </Form.Item>
        <Form.Item name="toEducationLevel" label="Cấp học tiếp nhận" rules={[{ required: true, message: 'Chọn cấp học tiếp nhận' }]}>
          <Select disabled={!destination} options={(destination?.levels || []).map(value => ({ value, label: educationLevelLabel(value) }))} />
        </Form.Item>
        <Form.Item name="requestedDate" label="Ngày dự kiến chuyển" rules={[{ required: true, message: 'Chọn ngày dự kiến chuyển' }]}>
          <DatePicker format="DD/MM/YYYY" placeholder="Ngày/tháng/năm" />
        </Form.Item>
        <Form.Item name="reason" label="Lý do" rules={[{ required: true, whitespace: true, max: 1000, message: 'Nhập lý do chuyển trường' }]}>
          <Input.TextArea rows={2} maxLength={1000} />
        </Form.Item>
      </Form>
    </>}
  </Modal>;
}
