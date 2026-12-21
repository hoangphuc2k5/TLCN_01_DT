import { useState } from 'react';
import { Alert, Button, Card, Form, Input, InputNumber, Typography, message } from 'antd';
import { createAdmissionApi, getAdmissionStatusApi } from '../../services/api.service';

const statusLabels = {
  SUBMITTED: 'Đã nộp',
  UNDER_REVIEW: 'Đang xét duyệt',
  ACCEPTED: 'Được nhận',
  REJECTED: 'Không được nhận',
  WAITLISTED: 'Danh sách chờ',
};

export default function AdmissionApplyPage() {
  const [result, setResult] = useState(null);
  const [status, setStatus] = useState(null);
  const [form] = Form.useForm();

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
      <Form form={form} layout="vertical" onFinish={submit}>
        <Form.Item name="schoolCode" label="Mã trường hoặc tên miền phụ" rules={[{ required: true }]}><Input /></Form.Item>
        <Form.Item name="applicantName" label="Họ tên học sinh" rules={[{ required: true }]}><Input /></Form.Item>
        <Form.Item name="dateOfBirth" label="Ngày sinh" rules={[{ required: true }]}><Input type="date" /></Form.Item>
        <Form.Item name="guardianName" label="Họ tên phụ huynh" rules={[{ required: true }]}><Input /></Form.Item>
        <Form.Item name="guardianPhone" label="Số điện thoại" rules={[{ required: true }]}><Input type="tel" /></Form.Item>
        <Form.Item name="guardianEmail" label="Email"><Input type="email" /></Form.Item>
        <Form.Item name="requestedGrade" label="Khối đăng ký" rules={[{ required: true }]}><InputNumber min={1} max={12} /></Form.Item>
        <Form.Item name="previousSchool" label="Trường cũ"><Input /></Form.Item>
        <Form.Item name="note" label="Ghi chú"><Input.TextArea maxLength={2000} /></Form.Item>
        <Button type="primary" htmlType="submit">Nộp hồ sơ</Button>
      </Form>
    </Card>
    {result && <Alert style={{ marginTop: 16 }} type="success" message={'Mã tra cứu: ' + result.trackingCode}
      description="Lưu mã này để theo dõi kết quả tuyển sinh." />}
    <Card style={{ marginTop: 16 }} title="Tra cứu hồ sơ">
      <Form layout="vertical" onFinish={track}>
        <Form.Item name="trackingCode" label="Mã tra cứu" rules={[{ required: true, whitespace: true }]}>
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
