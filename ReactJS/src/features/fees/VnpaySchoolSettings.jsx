import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, Form, Input, message, Popconfirm, Space, Tag, Typography } from 'antd';
import './vnpay-settings.css';
import {
  disableVnpaySchoolSettingsApi,
  getVnpaySchoolSettingsApi,
  saveVnpaySchoolSettingsApi,
} from '../../services/api.service';

const VnpaySchoolSettings = () => {
  const [form] = Form.useForm();
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await getVnpaySchoolSettingsApi();
      if (response?.EC === 0) {
        setSettings(response.data);
        form.setFieldsValue({ merchantCode: response.data?.merchantCode || '' });
      }
      else message.error(response?.EM || 'Không tải được cấu hình VNPay');
    } catch (error) {
      message.error(error?.response?.data?.EM || 'Không tải được cấu hình VNPay');
    } finally {
      setLoading(false);
    }
  }, [form]);

  useEffect(() => { load(); }, [load]);

  const save = async values => {
    setSaving(true);
    try {
      const response = await saveVnpaySchoolSettingsApi(values);
      if (response?.EC !== 0) throw new Error(response?.EM || 'Không lưu được cấu hình VNPay');
      setSettings(response.data);
      form.resetFields(['hashSecret']);
      message.success('Đã lưu cấu hình VNPay');
    } catch (error) {
      message.error(error?.response?.data?.EM || error.message || 'Không lưu được cấu hình VNPay');
    } finally {
      setSaving(false);
    }
  };

  const disable = async () => {
    try {
      const response = await disableVnpaySchoolSettingsApi();
      if (response?.EC !== 0) throw new Error(response?.EM || 'Không tắt được VNPay');
      setSettings(response.data);
      message.success('Đã tắt thanh toán VNPay');
    } catch (error) {
      message.error(error?.response?.data?.EM || error.message || 'Không tắt được VNPay');
    }
  };

  return (
    <Card
      className="vnpay-settings"
      title="Cấu hình nhận thanh toán VNPay"
      loading={loading}
      style={{ marginBottom: 16 }}
      extra={settings?.configured && (
        <Tag color={settings.enabled ? 'green' : 'default'}>
          {settings.enabled ? 'Đang hoạt động' : 'Đã tắt'}
        </Tag>
      )}
    >
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Alert
          type={settings?.configured ? 'info' : 'warning'}
          showIcon
          message={settings?.configured
            ? `Merchant hiện tại: ${settings.merchantCode}`
            : 'Trường chưa cấu hình tài khoản VNPay. Học sinh và phụ huynh sẽ không thể thanh toán online.'}
          description="Trường cần đăng ký merchant với VNPay trước. Secret được mã hóa khi lưu và sẽ không hiển thị lại. Để giữ secret hiện tại, hãy để trống ô secret."
        />
        <Form form={form} layout="vertical" onFinish={save}>
          <Form.Item
            name="merchantCode"
            label="Mã merchant VNPay (TMN Code)"
            initialValue={settings?.merchantCode || ''}
            rules={[{ required: true, message: 'Nhập mã merchant VNPay' }]}
          >
            <Input autoComplete="off" maxLength={64} placeholder="Ví dụ: ABCD1234" />
          </Form.Item>
          <Form.Item
            name="hashSecret"
            label="Secret VNPay"
            rules={settings?.configured ? [] : [{ required: true, message: 'Nhập secret VNPay' }]}
          >
            <Input.Password autoComplete="new-password" maxLength={256} placeholder={settings?.configured ? 'Để trống nếu giữ secret hiện tại' : 'Nhập secret do VNPay cấp'} />
          </Form.Item>
          <Space wrap>
            <Button type="primary" htmlType="submit" loading={saving}>
              {settings?.configured ? 'Lưu và bật VNPay' : 'Lưu cấu hình'}
            </Button>
            {settings?.configured && settings.enabled && (
              <Popconfirm title="Tắt thanh toán VNPay của trường?" onConfirm={disable}>
                <Button danger>Tắt VNPay</Button>
              </Popconfirm>
            )}
          </Space>
        </Form>
        <Typography.Text type="secondary">
          Chỉ hiệu trưởng của trường này có quyền thay đổi cấu hình. Giao dịch đã tạo vẫn được xác minh bằng merchant đã dùng lúc thanh toán.
        </Typography.Text>
      </Space>
    </Card>
  );
};

export default VnpaySchoolSettings;
