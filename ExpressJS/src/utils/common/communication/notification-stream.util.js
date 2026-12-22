const ApiError = require('../http/api-error.util');

const createNotificationStream = ({ eventBus, authenticateSession, heartbeatIntervalMs = 25000, maxStreamsPerUser = 5 }) => {
  if (!Number.isInteger(heartbeatIntervalMs) || heartbeatIntervalMs < 10 || !Number.isInteger(maxStreamsPerUser) || maxStreamsPerUser < 1) throw new RangeError('Invalid notification stream limits');
  const streamsByUser = new Map();
  let heartbeatTimer;

  const close = stream => {
    if (stream.closed) return;
    stream.closed = true;
    stream.cleanup();
    const group = streamsByUser.get(stream.session.userId);
    group.delete(stream);
    if (!group.size) streamsByUser.delete(stream.session.userId);
    if (!streamsByUser.size) {
      clearInterval(heartbeatTimer); heartbeatTimer = undefined;
      eventBus.off('notification.created', onNotification);
    }
    if (!stream.res.writableEnded && !stream.res.destroyed) {
      try { stream.res.end(); } catch { stream.res.destroy(); }
    }
  };

  const enqueue = (stream, chunk) => {
    // Check current authority immediately before every queued write.
    stream.delivery = stream.delivery.then(async () => {
      if (stream.closed) return;
      await authenticateSession(stream.session);
      if (stream.closed) return;
      if (stream.res.writableEnded || stream.res.destroyed) return close(stream);
      stream.res.write(chunk);
    }).catch(() => close(stream));
    return stream.delivery;
  };
  const onNotification = notification => {
    const group = streamsByUser.get(String(notification?.userId || ''));
    if (!group) return;
    const payload = `event: notification\ndata: ${JSON.stringify(notification)}\n\n`;
    for (const stream of group) void enqueue(stream, payload);
  };
  const startDispatcher = () => {
    if (heartbeatTimer) return;
    eventBus.on('notification.created', onNotification);
    heartbeatTimer = setInterval(() => {
      for (const group of streamsByUser.values()) for (const stream of group) {
        if (stream.heartbeatPending) continue;
        stream.heartbeatPending = true;
        void enqueue(stream, ': heartbeat\n\n').finally(() => { stream.heartbeatPending = false; });
      }
    }, heartbeatIntervalMs);
    heartbeatTimer.unref?.();
  };

  return async (req, res) => {
    if (!req.authSession) throw new ApiError(401, 'Chưa xác thực phiên thông báo');
    const session = req.authSession;
    await authenticateSession(session);
    if (req.aborted || res.destroyed) return;
    const group = streamsByUser.get(session.userId) || new Set();
    if (group.size >= maxStreamsPerUser) throw new ApiError(429, 'Quá nhiều kết nối thông báo đồng thời');
    res.status(200).set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    const stream = { session, res, closed: false, delivery: Promise.resolve(), heartbeatPending: false };
    const cleanup = () => close(stream);
    stream.cleanup = () => { req.off('close', cleanup); res.off('close', cleanup); res.off('error', cleanup); };
    group.add(stream); streamsByUser.set(session.userId, group);
    req.once('close', cleanup); res.once('close', cleanup); res.once('error', cleanup);
    startDispatcher();
    res.flushHeaders?.();
    await enqueue(stream, 'retry: 5000\n\n');
  };
};

module.exports = { createNotificationStream };
