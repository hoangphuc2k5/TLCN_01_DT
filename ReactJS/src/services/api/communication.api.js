import axios from '../../config/http-client';
import { apiOrigin } from './request-utils.js';

export const getNotificationsApi = (config) => axios.get('/v1/api/notifications', config);

export const markNotificationReadApi = (id) =>
  axios.patch(`/v1/api/notifications/${id}/read`);

export const deliverNotificationApi = (id, channels = ['SMS', 'ZALO', 'PUSH']) => axios.post(`/v1/api/notifications/${id}/deliver`, { channels });

export const openNotificationStream = async (onMessage, { signal, onOpen } = {}) => {
  const token = localStorage.getItem('access_token');
  if (!token) {
    const err = new Error('Missing access token');
    err.status = 401;
    throw err;
  }
  const response = await fetch(`${apiOrigin()}/v1/api/notifications/stream`, {
    signal,
    headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
  });
  if (response.status === 204) return false;
  if (!response.ok || !response.body) {
    const err = new Error('Notification stream unavailable');
    err.status = response.status;
    throw err;
  }
  onOpen?.();
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split('\n\n');
      buffer = events.pop() || '';
      for (const event of events) {
        const line = event.split('\n').find(item => item.startsWith('data:'));
        if (line) {
          try { onMessage(JSON.parse(line.slice(5).trim())); } catch { /* ignore malformed event */ }
        }
      }
    }
  } finally { reader.releaseLock(); }
  return true;
};

export const getAnnouncementsApi = () => axios.get('/v1/api/announcements');

export const createAnnouncementApi = (data) => axios.post('/v1/api/announcements', data);

export const deleteAnnouncementApi = (id) => axios.delete(`/v1/api/announcements/${id}`);

export const getMessagesApi = (params) => axios.get('/v1/api/messages', { params });

export const sendMessageApi = (data) => axios.post('/v1/api/messages', data);

export const markMessageReadApi = (id) => axios.patch(`/v1/api/messages/${id}/read`);

export const getMessageRealtimeTicketApi = () => axios.post('/v1/api/messages/realtime-ticket');

export const openMessageRealtime = ({ getCursor, onEvent, onStatus }) => {
  let socket; let retryTimer; let stopped = false; let retryMs = 1000;
  const scheduleRetry = () => {
    if (stopped) return;
    onStatus?.('RECONNECTING');
    const jitter = Math.floor(Math.random() * Math.min(1000, retryMs));
    retryTimer = window.setTimeout(connect, retryMs + jitter);
    retryMs = Math.min(retryMs * 2, 15000);
  };
  const connect = async () => {
    if (stopped) return;
    onStatus?.('CONNECTING');
    try {
      const response = await getMessageRealtimeTicketApi();
      if (response?.EC === 401 || response?.EC === 403 || response?.statusCode === 401 || response?.statusCode === 403) {
        stopped = true;
        onStatus?.('DISCONNECTED');
        return;
      }
      if (response?.EC !== 0 || !response.data?.ticket) throw new Error(response?.EM || 'Không lấy được ticket realtime');
      const base = apiOrigin() || window.location.origin;
      const url = new URL(response.data.path, base);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      url.searchParams.set('ticket', response.data.ticket);
      const cursor = getCursor?.(); if (cursor) url.searchParams.set('cursor', cursor);
      socket = new WebSocket(url);
      socket.onopen = () => { retryMs = 1000; onStatus?.('CONNECTED'); };
      socket.onmessage = event => { try { onEvent?.(JSON.parse(event.data)); } catch { /* ignore malformed events */ } };
      socket.onerror = () => socket?.close();
      socket.onclose = (ev) => {
        if (ev?.code === 1008 || ev?.code === 4401 || ev?.code === 4403) {
          stopped = true;
          onStatus?.('DISCONNECTED');
          return;
        }
        scheduleRetry();
      };
    } catch {
      scheduleRetry();
    }
  };
  connect();
  return () => { stopped = true; window.clearTimeout(retryTimer); socket?.close(); onStatus?.('DISCONNECTED'); };
};
