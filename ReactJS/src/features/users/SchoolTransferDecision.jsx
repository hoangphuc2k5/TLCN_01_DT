import { useEffect, useState } from 'react';
import { Alert, Button, Form, Input, Modal, Select, Space } from 'antd';
import { getAcademicYearsApi, getClassesApi } from '../../services/api.service';
import { decideSchoolTransfer, decideSchoolTransfers, previewSchoolTransferDecisions } from '../../services/api/schoolTransfers.api';
import { educationLevelLabel, gradeOptions } from '../../utils/education-levels';
import { acceptanceEducationLevels, idOf, targetEducationLevel } from './school-transfer-options';
import TransferResult from './TransferResult';

export const actionLabels = {
  start: 'Bắt đầu xử lý',
  accept: 'Tiếp nhận',
  reject: 'Từ chối',
  cancel: 'Hủy yêu cầu',
  assign: 'Phân lớp',
  approve: 'Duyệt chuyển đi',
};

export default function SchoolTransferDecision({ action, records, onClose, onChanged }) {
  const [form] = Form.useForm();
  const [years, setYears] = useState([]);
  const [classes, setClasses] = useState([]);
  const [loadingYears, setLoadingYears] = useState(false);
  const [loadingClasses, setLoadingClasses] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const [payload, setPayload] = useState(null);
  const [result, setResult] = useState(null);
  const placement = action === 'accept' || action === 'assign';
  const gradeRequired = action === 'assign';
  const schoolId = idOf(records[0].toSchoolId);
  const plannedLevel = targetEducationLevel(records[0]);
  const hasCommonPlan = records.every(record => targetEducationLevel(record) === plannedLevel);
  const finalLevels = action === 'accept' && records.every(record => record.sentAt) ? acceptanceEducationLevels(records) : [];
  const chosenLevel = Form.useWatch('toEducationLevel', form);
  const destinationLevel = chosenLevel || (hasCommonPlan ? plannedLevel : undefined);
  const commonPlacement = placement && Boolean(destinationLevel) && records.every(record => idOf(record.toSchoolId) === schoolId);
  const yearId = Form.useWatch('academicYearId', form);
  const grade = Form.useWatch('gradeLevel', form);
  const legacyGrade = records.length === 1 && !records[0].sentAt ? records[0].gradeLevel : undefined;
  const direct = records.length === 1 && ['approve', 'start', 'cancel'].includes(action);
  const reviewedAssignment = payload?.assignments?.[records[0]._id];

  useEffect(() => {
    if (!commonPlacement) return;
    let active = true;
    setLoadingYears(true);
    getAcademicYearsApi({ schoolId }).then(response => {
      if (!active) return;
      if (response?.EC !== 0) throw new Error(response?.EM || 'Không tải được năm học');
      setYears((response.data || []).filter(year => year.status === 'ACTIVE'));
    }).catch(problem => { if (active) setError(problem.message); })
      .finally(() => { if (active) setLoadingYears(false); });
    return () => { active = false; };
  }, [commonPlacement, schoolId]);

  useEffect(() => {
    if (!commonPlacement || !yearId || !grade) return;
    let active = true;
    setLoadingClasses(true);
    getClassesApi({ schoolId, academicYearId: yearId, gradeLevel: grade }).then(response => {
      if (!active) return;
      if (response?.EC !== 0) throw new Error(response?.EM || 'Không tải được lớp tiếp nhận');
      setClasses((response.data || []).filter(item => item.status === 'ACTIVE'
        && idOf(item.schoolId) === schoolId && Number(item.gradeLevel) === grade));
    }).catch(problem => { if (active) setError(problem.message); })
      .finally(() => { if (active) setLoadingClasses(false); });
    return () => { active = false; };
  }, [commonPlacement, schoolId, yearId, grade]);

  async function check(values) {
    setBusy(true);
    setError('');
    try {
      if (direct) {
        const response = await decideSchoolTransfer(records[0]._id, { ...values, action });
        if (response?.EC !== 0) throw new Error(response?.EM || 'Không xử lý được hồ sơ');
        onChanged();
        onClose();
        return;
      }
      const { note, ...assignment } = values;
      const ids = records.map(row => row._id);
      const assignments = commonPlacement ? Object.fromEntries(ids.map(id => [id, assignment])) : undefined;
      const data = { ids, assignments, action, note };
      const response = await previewSchoolTransferDecisions(data);
      if (response?.EC !== 0) throw new Error(response?.EM || 'Không kiểm tra được hồ sơ');
      setPreview(response.data);
      setPayload(data);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      const ids = preview.results.filter(row => row.ok).map(row => row._id);
      const assignments = payload.assignments && Object.fromEntries(ids.map(id => [id, payload.assignments[id]]));
      const response = await decideSchoolTransfers({ ...payload, ids, assignments });
      if (response?.EC !== 0) throw new Error(response?.EM || 'Không xử lý được hồ sơ');
      onChanged();
      if (response.data.failed) setResult(response.data);
      else onClose();
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  return <Modal open width={680} title={result ? 'Kết quả xử lý hồ sơ' : actionLabels[action]}
    onCancel={busy ? undefined : onClose} closable={!busy} maskClosable={!busy}
    footer={result ? <Button type="primary" onClick={onClose}>Đóng</Button> : [
      <Button key="back" disabled={busy} onClick={preview ? () => { setPreview(null); setError(''); } : onClose}>{preview ? 'Quay lại' : 'Hủy'}</Button>,
      <Button key={preview ? 'confirm' : direct ? 'direct' : 'preview'} type="primary" danger={action === 'reject'} loading={busy} disabled={preview && !preview.succeeded}
        onClick={preview ? confirm : () => form.submit()}>{preview || direct ? 'Xác nhận' : 'Xem trước'}</Button>,
    ]}>
    {error && <Alert type="error" showIcon role="alert" message={error} style={{ marginBottom: 16 }} />}
    {result ? <TransferResult report={result} done /> : preview ? <>
      {placement && <p>{[
        (reviewedAssignment?.toEducationLevel || destinationLevel) && educationLevelLabel(reviewedAssignment?.toEducationLevel || destinationLevel),
        years.find(year => year._id === reviewedAssignment?.academicYearId)?.name,
        reviewedAssignment?.gradeLevel ? `Khối ${reviewedAssignment.gradeLevel}` : undefined,
        classes.find(item => item._id === reviewedAssignment?.classId)?.name || 'Chưa phân lớp',
      ].filter(Boolean).join(' · ')}</p>}
      <TransferResult report={preview} />
    </> :
      <Form form={form} layout="vertical" onFinish={check} scrollToFirstError disabled={busy} initialValues={records.length === 1 ? {
        academicYearId: idOf(records[0].toAcademicYearId), gradeLevel: records[0].toGradeLevel ?? legacyGrade,
      } : undefined}>
        <p>{records.length === 1
          ? `${records[0].studentName} · ${records[0].fromSchoolId?.name || '—'} → ${records[0].toSchoolId?.name || '—'}`
          : `${records.length} hồ sơ đã chọn`}</p>
        {placement && <Space direction="vertical" size="middle" style={{ width: '100%', marginBottom: 16 }}>
          {action === 'accept' && <Alert type="info" showIcon message={commonPlacement
            ? 'Có thể xác nhận tiếp nhận và phân lớp sau.'
            : 'Nếu giữ cấp học dự kiến của từng hồ sơ, bạn có thể tiếp nhận trước và phân lớp sau.'} />}
        </Space>}
        {finalLevels.length > 0 ? <Form.Item name="toEducationLevel" label="Cấp học tiếp nhận">
          <Select allowClear placeholder={hasCommonPlan ? `Giữ cấp học dự kiến · ${educationLevelLabel(plannedLevel)}` : 'Giữ cấp học dự kiến của từng hồ sơ'}
            options={finalLevels.map(value => ({ value, label: educationLevelLabel(value) }))}
            onChange={() => { setClasses([]); form.setFieldsValue({ gradeLevel: undefined, classId: undefined }); }} />
        </Form.Item> : commonPlacement && <p>Cấp học tiếp nhận · {educationLevelLabel(destinationLevel)}</p>}
        {commonPlacement && <>
          <Form.Item name="academicYearId" label="Năm học tiếp nhận" rules={[{ required: gradeRequired, message: 'Chọn năm học tiếp nhận' }]}>
            <Select allowClear={!gradeRequired} loading={loadingYears} options={years.map(year => ({ value: year._id, label: year.name }))}
              onChange={() => { setClasses([]); form.resetFields(['classId']); }} placeholder="Chọn năm học" />
          </Form.Item>
          <Form.Item name="gradeLevel" label="Khối tiếp nhận" rules={[{ required: gradeRequired, message: 'Chọn khối tiếp nhận' }]}>
            <Select allowClear={!gradeRequired && !legacyGrade} options={gradeOptions([destinationLevel]).filter(option => !legacyGrade || option.value === legacyGrade)}
              onChange={() => { setClasses([]); form.resetFields(['classId']); }} placeholder="Chọn khối" />
          </Form.Item>
          <Form.Item name="classId" label="Lớp tiếp nhận" rules={[{ required: gradeRequired, message: 'Chọn lớp tiếp nhận' }]}>
            <Select allowClear={!gradeRequired} loading={loadingClasses} disabled={!yearId || !grade}
              options={classes.map(item => ({ value: item._id, label: item.name }))} placeholder="Chọn lớp thuộc năm học và khối" />
          </Form.Item>
        </>}
        {['reject', 'cancel'].includes(action) && <Form.Item name="note" label="Lý do"
          rules={[{ required: true, whitespace: true, max: 1000, message: 'Nhập lý do xử lý hồ sơ' }]}>
          <Input.TextArea rows={3} maxLength={1000} />
        </Form.Item>}
      </Form>}
  </Modal>;
}
