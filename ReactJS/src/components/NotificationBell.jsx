import { useEffect, useState } from 'react';
import { Alert, Badge, Button, Empty, List, Popover, Space, Tag, Typography, message } from 'antd';
import { BellOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { getNotificationsApi, markNotificationReadApi, openNotificationStream } from '../services/api.service';
import { canVisit } from '../utils/permissions';

const POLL_FALLBACK_MS = 30000;
const BASE_RETRY_MS = 2000;
const MAX_RETRY_MS = 60000;
const FOCUS_COOLDOWN_MS = 15000;

const NotificationBell = ({ user }) => {
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const userId = user?._id;
  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    let retryTimer;
    let fallbackTimer;
    let sseConnected = false;
    let retryMs = BASE_RETRY_MS;
    let lastLoadAt = 0;
    const controller = new AbortController();
    setRows([]);

    const load = async (force = false) => {
      if (!active || (!force && document.visibilityState === 'hidden')) return;
      const now = Date.now();
      if (!force && now - lastLoadAt < FOCUS_COOLDOWN_MS) return;
      lastLoadAt = now;
      try {
        const result = await getNotificationsApi({ signal: controller.signal });
        if (!active) return;
        if (result?.EC !== 0) { setError(result?.EM || 'Không tải được thông báo'); return; }
        setRows(result.data || []);
        setError('');
      } catch (err) {
        if (active && err?.name !== 'CanceledError' && err?.code !== 'ERR_CANCELED') {
          setError('Không tải được thông báo');
        }
      }
    };

    const startFallbackPolling = () => {
      if (fallbackTimer) return;
      fallbackTimer = window.setInterval(() => {
        if (!sseConnected && document.visibilityState === 'visible') load(false);
      }, POLL_FALLBACK_MS);
    };

    const stopFallbackPolling = () => {
      if (fallbackTimer) {
        window.clearInterval(fallbackTimer);
        fallbackTimer = undefined;
      }
    };

    const connect = async () => {
      if (!active) return;
      try {
        await openNotificationStream(notification => {
          if (!active || String(notification.userId) !== String(userId)) return;
          setRows(current => [notification, ...current.filter(row => row._id !== notification._id)]
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 50));
        }, {
          signal: controller.signal,
          onOpen: () => {
            sseConnected = true;
            retryMs = BASE_RETRY_MS;
            stopFallbackPolling();
          },
        });
      } catch (err) {
        if (err?.status === 401 || err?.status === 403) {
          sseConnected = false;
          stopFallbackPolling();
          return;
        }
      }
      sseConnected = false;
      if (!active) return;
      startFallbackPolling();
      const jitter = Math.floor(Math.random() * Math.min(2000, retryMs));
      retryTimer = window.setTimeout(connect, retryMs + jitter);
      retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
    };

    const onFocus = () => {
      if (!sseConnected) load(false);
    };

    load(true);
    connect();
    startFallbackPolling();
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(retryTimer);
      stopFallbackPolling();
      window.removeEventListener('focus', onFocus);
    };
  }, [userId]);

  const select = async row => {
    if (!row.isRead) {
      try {
        const result = await markNotificationReadApi(row._id);
        if (result?.EC !== 0) return message.error(result?.EM || 'Không đánh dấu được thông báo');
        setRows(current => current.map(item => item._id === row._id ? { ...item, isRead: true } : item));
      } catch (failure) { message.error(failure.message); return; }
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
      {canVisit(user, '/announcements') && <Button type="link" onClick={() => { setOpen(false); navigate('/announcements'); }}>Xem thông báo chung</Button>}
    </div>
  }>
    <Badge count={unread} size="small"><Button className="dashboard-notification-button" aria-label="Thông báo" title={unread ? `${unread} thông báo chưa đọc` : 'Thông báo'}><BellOutlined aria-hidden="true" /></Button></Badge>
  </Popover>;
};
export default NotificationBell;
