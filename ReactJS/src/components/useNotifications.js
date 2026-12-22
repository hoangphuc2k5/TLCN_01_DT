import { useEffect, useState } from 'react';
import { getNotificationsApi, markNotificationReadApi, openNotificationStream } from '../services/api.service';

const POLL_FALLBACK_MS = 30000;
const BASE_RETRY_MS = 2000;
const MAX_RETRY_MS = 60000;
const FOCUS_COOLDOWN_MS = 15000;

export default function useNotifications(user) {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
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
        const streamAvailable = await openNotificationStream(notification => {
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
        if (streamAvailable === false) {
          startFallbackPolling();
          return;
        }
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

  const markRead = async row => {
    if (!row.isRead) {
      const result = await markNotificationReadApi(row._id);
      if (result?.EC !== 0) throw new Error(result?.EM || 'Không đánh dấu được thông báo');
      setRows(current => current.map(item => item._id === row._id ? { ...item, isRead: true } : item));
    }
  };
  return { rows, error, markRead };
}
