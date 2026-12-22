import { useState } from 'react';
import { Alert, Badge, Button, Empty, List, Popover, Space, Tag, Typography, message } from 'antd';
import { BellOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { canVisit } from '../utils/permissions';

const NotificationBell = ({ user, notifications }) => {
  const { rows, error, markRead } = notifications;
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  const select = async row => {
    try {
      await markRead(row);
    } catch (failure) {
      message.error(failure.message);
      return;
    }
    if (row.type === 'SCHOOL_TRANSFER' && /^[a-f\d]{24}$/i.test(row.meta?.transferId || '') && canVisit(user, '/users')) {
      setOpen(false);
      navigate(`/users?tab=school-transfers&transferId=${row.meta.transferId}`);
    }
  };
  const unread = rows.filter(row => !row.isRead).length;
  return <Popover trigger="click" placement="bottomRight" open={open} onOpenChange={setOpen} title="Thông báo" content={
    <div style={{ width: 'min(380px, 80vw)' }}>
      {error && <Alert type="error" message={error} showIcon />}
      <div style={{ maxHeight: '60vh', overflowY: 'auto' }}>
        <List dataSource={rows} locale={{ emptyText: <Empty description="Chưa có thông báo" image={Empty.PRESENTED_IMAGE_SIMPLE} /> }} renderItem={row => <List.Item>
          <button type="button" onClick={() => select(row)} style={{ border: 0, background: 'transparent', padding: 8, textAlign: 'left', width: '100%', cursor: 'pointer', color: 'inherit' }}>
            <Space wrap><Typography.Text strong={!row.isRead}>{row.title}</Typography.Text>{!row.isRead && <Tag color="blue">Chưa đọc</Tag>}</Space>
            <div style={{ whiteSpace: 'pre-wrap' }}>{row.message}</div>
            <Typography.Text type="secondary">{new Date(row.createdAt).toLocaleString('vi-VN')}</Typography.Text>
          </button>
        </List.Item>} />
      </div>
      {canVisit(user, '/announcements') && <Button type="link" onClick={() => { setOpen(false); navigate('/announcements'); }}>Xem tất cả thông báo</Button>}
    </div>
  }>
    <Badge count={unread} size="small"><Button className="dashboard-notification-button" aria-label="Thông báo" title={unread ? `${unread} thông báo chưa đọc` : 'Thông báo'}><BellOutlined aria-hidden="true" /></Button></Badge>
  </Popover>;
};
export default NotificationBell;
