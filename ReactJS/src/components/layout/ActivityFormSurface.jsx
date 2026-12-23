import { Button, Card, Modal, Space } from 'antd';

// Course activities use ordinary page cards. Existing module routes retain their dialogs.
export default function ActivityFormSurface({ inline, open, title, onCancel, onOk, confirmLoading, okText = 'Đồng ý', cancelText = 'Hủy', okButtonProps, cancelButtonProps, children, ...props }) {
  if (!inline) return <Modal open={open} title={title} onCancel={onCancel} onOk={onOk} confirmLoading={confirmLoading} okText={okText} cancelText={cancelText} okButtonProps={okButtonProps} cancelButtonProps={cancelButtonProps} {...props}>{children}</Modal>;
  if (!open) return null;
  return <Card title={title} className="activity-form-card">
    {children}
    <Space wrap style={{ marginTop: 16 }}>
      {onOk && <Button type="primary" loading={confirmLoading} onClick={onOk} {...okButtonProps}>{okText}</Button>}
      {onCancel && <Button onClick={onCancel} disabled={confirmLoading} {...cancelButtonProps}>{cancelText}</Button>}
    </Space>
  </Card>;
}
