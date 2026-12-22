const { request: requestDto, response: responseDto } = require('../../../dtos/common/communication/notification.dto');
const asyncHandler = require("../../../utils/common/http/async-handler.util");
const { success } = require("../../../utils/common/http/response.util");
const delivery = require("../../../config/container").services["notification-delivery"];
const eventBus = require("../../../config/container").eventBus;

const MAX_STREAMS_PER_USER = Number(process.env.SSE_MAX_STREAMS_PER_USER || 5);
const streamsByUser = new Map();
let dispatcherBound = false;
let heartbeatTimer = null;

const safeWrite = (res, chunk) => {
  if (res.writableEnded || res.destroyed) return false;
  try {
    res.write(chunk);
    return true;
  } catch {
    return false;
  }
};

const removeStream = (userId, res) => {
  const group = streamsByUser.get(userId);
  if (!group) return;
  group.delete(res);
  if (!group.size) streamsByUser.delete(userId);
  if (!streamsByUser.size && heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
};

const ensureDispatcher = () => {
  if (!dispatcherBound) {
    dispatcherBound = true;
    eventBus.on('notification.created', (notification) => {
      const userId = String(notification?.userId || '');
      const group = streamsByUser.get(userId);
      if (!group?.size) return;
      const payload = `event: notification\ndata: ${JSON.stringify(notification)}\n\n`;
      for (const res of [...group]) {
        if (!safeWrite(res, payload)) removeStream(userId, res);
      }
    });
  }
  if (!heartbeatTimer) {
    heartbeatTimer = setInterval(() => {
      for (const [userId, group] of [...streamsByUser.entries()]) {
        for (const res of [...group]) {
          if (!safeWrite(res, ': heartbeat\n\n')) removeStream(userId, res);
        }
      }
    }, 25000);
    heartbeatTimer.unref?.();
  }
};

exports.deliver = asyncHandler(async (req, res) => success(res, responseDto.fromService(await delivery.deliver(req.user, requestDto.params(req).id, requestDto.body(req)?.channels)), 'Notification delivery requested'));
exports.stream = (req, res) => {
  if (process.env.VERCEL === '1') {
    return res.set('Cache-Control', 'no-store').status(204).end();
  }
  const userId = String(req.user._id);
  const existing = streamsByUser.get(userId);
  if (existing && existing.size >= MAX_STREAMS_PER_USER) {
    return res.status(429).json({ EC: 429, EM: 'Quá nhiều kết nối thông báo đồng thời', data: null });
  }
  res.status(200).set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-store',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();
  if (!safeWrite(res, 'retry: 5000\n\n')) return;
  const group = existing || new Set();
  group.add(res);
  streamsByUser.set(userId, group);
  ensureDispatcher();
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    removeStream(userId, res);
  };
  req.on('close', cleanup);
  res.on('close', cleanup);
  res.on('error', cleanup);
};
