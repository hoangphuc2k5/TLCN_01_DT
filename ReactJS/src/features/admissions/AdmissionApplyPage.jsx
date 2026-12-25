import { useEffect, useState } from 'react';
import { Alert, Button, Card, Form, Input, Select, Typography, message } from 'antd';
import { useSearchParams } from 'react-router-dom';
import { createAdmissionApi, getAdmissionSchoolApi, getAdmissionStatusApi } from '../../services/api.service';
import { useAccessibleAntRegions } from '../../hooks/useAccessibleAntRegions';
import { gradeOptions, schoolEducationLevels } from '../../utils/education-levels';

const statusLabels = {
  SUBMITTED: 'Đã nộp',
  UNDER_REVIEW: 'Đang xét duyệt',
  ACCEPTED: 'Được nhận',
  REJECTED: 'Không được nhận',
  WAITLISTED: 'Danh sách chờ',
};

export default function AdmissionApplyPage() {
  useAccessibleAntRegions();
  const [result, setResult] = useState(null);
  const [status, setStatus] = useState(null);
  const [schoolInfo, setSchoolInfo] = useState(null);
  const [form] = Form.useForm();
  const [searchParams] = useSearchParams();
  const schoolCode = searchParams.get('schoolCode')?.trim().toUpperCase() || '';
  const enteredCode = Form.useWatch('schoolCode', form);
  const lookupCode = schoolCode || enteredCode?.trim().toUpperCase();
  const lookup = schoolInfo?.code === lookupCode ? schoolInfo : null;
  const grades = gradeOptions(schoolEducationLevels(lookup?.school));

  useEffect(() => {
    if (!lookupCode) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const response = await getAdmissionSchoolApi(lookupCode);
        if (!active) return;
        if (response?.EC === 0 && response.data?.name) {
          setSchoolInfo({ code: lookupCode, school: response.data });
        } else {
          setSchoolInfo({ code: lookupCode, error: response?.EM || 'Không tìm thấy trường' });
        }
      } catch {
        if (active) setSchoolInfo({ code: lookupCode, error: 'Không tải được thông tin trường' });
      }
    }, schoolCode ? 0 : 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [lookupCode, schoolCode]);

  async function submit(values) {
    const response = await createAdmissionApi(values);
    if (response?.EC === 0) {
      setResult(response.data);
      form.resetFields();
      message.success('Đã nộp hồ sơ');
    } else message.error(response?.EM || 'Không thể nộp hồ sơ');
  }

  async function track({ trackingCode }) {
    const response = await getAdmissionStatusApi(trackingCode.trim());
    if (response?.EC === 0) setStatus(response.data);
    else {
      setStatus(null);
      message.error(response?.EM || 'Không thể tra cứu hồ sơ');
    }
  }

  return <main style={{ maxWidth: 720, margin: '32px auto', padding: '0 16px' }}>
    <Typography.Title level={1}>Tuyển sinh trực tuyến</Typography.Title>
    <Card title="Nộp hồ sơ">
      <Form form={form} layout="vertical" initialValues={{ schoolCode }} onFinish={submit}>
        <Form.Item name="schoolCode" label="Mã trường" rules={[{ required: true, whitespace: true }]}
          extra={schoolCode ? 'Mã được điền từ liên kết của trường.' : 'Nhập mã riêng do trường bạn muốn đăng ký cung cấp.'}>
          <Input placeholder="Nhập mã do trường cung cấp" readOnly={Boolean(schoolCode)}
            onChange={() => form.setFieldValue('requestedGrade', undefined)} />
        </Form.Item>
        {lookupCode && (
          <Form.Item label="Tên trường" htmlFor="admissions-school-name" extra={lookup?.error}>
            <Input id="admissions-school-name" value={lookup?.school?.name || ''} readOnly
              placeholder={lookup?.error ? 'Chưa xác định được trường' : 'Đang tải tên trường…'} />
          </Form.Item>
        )}
        <Form.Item name="applicantName" label="Họ tên học sinh" rules={[{ required: true, whitespace: true }]}><Input placeholder="Ví dụ Nguyễn Minh Anh" /></Form.Item>
        <Form.Item name="dateOfBirth" label="Ngày sinh" rules={[{ required: true }]} extra="Chọn ngày sinh theo giấy khai sinh."><Input type="date" /></Form.Item>
        <Form.Item name="guardianName" label="Họ tên phụ huynh" rules={[{ required: true, whitespace: true }]}><Input placeholder="Nhập họ tên cha, mẹ hoặc người giám hộ" /></Form.Item>
        <Form.Item name="guardianPhone" label="Số điện thoại" rules={[{ required: true, whitespace: true }]}><Input type="tel" placeholder="Nhập số điện thoại để trường liên hệ" /></Form.Item>
        <Form.Item name="guardianEmail" label="Email"><Input type="email" placeholder="Ví dụ phuhuynh@example.com (không bắt buộc)" /></Form.Item>
        <Form.Item name="requestedGrade" label="Khối đăng ký" rules={[{ required: true, message: 'Vui lòng chọn khối đăng ký' }]}
          extra={lookup?.school && !grades.length ? 'Trường chưa có khối tuyển sinh phổ thông.' : undefined}>
          <Select virtual={false} options={grades} disabled={!grades.length} placeholder="Chọn khối đăng ký" />
        </Form.Item>
        <Form.Item name="previousSchool" label="Trường cũ"><Input placeholder="Nhập tên trường trước đây, nếu có" /></Form.Item>
        <Form.Item name="note" label="Ghi chú"><Input.TextArea maxLength={2000} placeholder="Thông tin bổ sung muốn gửi cho trường, nếu có" /></Form.Item>
        <Button type="primary" htmlType="submit">Nộp hồ sơ</Button>
      </Form>
    </Card>
    {result && <Alert style={{ marginTop: 16 }} type="success" message={'Mã tra cứu: ' + result.trackingCode}
      description="Lưu mã này để theo dõi kết quả tuyển sinh." />}
    <Card style={{ marginTop: 16 }} title="Tra cứu hồ sơ">
      <Form layout="vertical" onFinish={track}>
        <Form.Item name="trackingCode" label="Mã tra cứu" rules={[{ required: true, whitespace: true }]} extra="Dùng mã ADM hiển thị sau khi nộp hồ sơ.">
          <Input placeholder="ADM-..." />
        </Form.Item>
        <Button htmlType="submit">Tra cứu</Button>
      </Form>
      {status && <Alert style={{ marginTop: 12 }} type="info"
        message={status.applicantName + ' — ' + (statusLabels[status.status] || status.status)}
        description={status.reviewNote || 'Hồ sơ đang được xử lý'} />}
    </Card>
  </main>;
}
