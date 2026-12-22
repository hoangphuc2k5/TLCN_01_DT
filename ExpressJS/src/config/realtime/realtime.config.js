const { WebSocketServer, WebSocket } = require('ws');
const eventBus = require("../events/event-bus.config");
const realtime = require("../container").services["message-realtime"];
const MAX_SOCKETS_PER_USER = Number(process.env.WS_MAX_SOCKETS_PER_USER || 10);
const HTTP_STATUS_TEXT = { 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found' };

const rejectUpgrade = (socket, status = 401) => {
  if (!socket.destroyed) socket.end(`HTTP/1.1 ${status} ${HTTP_STATUS_TEXT[status] || 'Error'}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
};

const attachMessageGateway = (server, { heartbeatIntervalMs = 25000 } = {}) => {
  if (!Number.isInteger(heartbeatIntervalMs) || heartbeatIntervalMs < 10) throw new Error('Invalid heartbeat interval');
  const clients = new Map();
  let closed = false, checkingHeartbeat = false;
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const addClient = (user, socket) => {
    socket.session = realtime.sessionFor(user);
    socket.delivery = Promise.resolve(true);
    const key = String(user._id); const group = clients.get(key) || new Set();
    if (group.size >= MAX_SOCKETS_PER_USER) { socket.close(1008, 'Too many connections'); return false; }
    group.add(socket); clients.set(key, group);
    socket.once('close', () => { group.delete(socket); if (!group.size) clients.delete(key); });
    return true;
  };
  const authorized = async socket => {
    if (closed || socket.readyState !== WebSocket.OPEN) return false;
    try {
      await realtime.authenticateSession(socket.session);
      return !closed && socket.readyState === WebSocket.OPEN;
    } catch (error) {
      socket.close(error.isOperational ? 1008 : 1011, 'Session unavailable');
      return false;
    }
  };
  const send = (socket, payload) => {
    // Serialize delivery per connection, rechecking account/session state for
    // live events, replay frames and ready/resync messages alike.
    socket.delivery = socket.delivery.then(async () => {
      if (!await authorized(socket)) return false;
      if (socket.bufferedAmount >= 1024 * 1024) { socket.close(1013, 'Delivery unavailable'); return false; }
      socket.send(JSON.stringify(payload));
      return true;
    }).catch(() => { socket.close(1011, 'Delivery unavailable'); return false; });
    return socket.delivery;
  };
  const onCreated = message => {
    const payload = realtime.serializeEvent(message);
    for (const userId of new Set([payload.message.senderId, payload.message.receiverId])) {
      for (const socket of clients.get(userId) || []) void send(socket, payload);
    }
  };
  const onUpgrade = async (request, socket, head) => {
    try {
      const url = new URL(request.url, 'http://localhost');
      if (url.pathname !== '/v1/ws/messages') return rejectUpgrade(socket, 404);
      const user = await realtime.authenticateTicket(url.searchParams.get('ticket') || '');
      const cursor = url.searchParams.get('cursor') || '';
      wss.handleUpgrade(request, socket, head, client => {
        wss.emit('connection', client, request);
        if (!addClient(user, client)) return;
        void (async () => {
          const through = await realtime.latestMessageId(user._id);
          let replayCursor = cursor; let replayed = 0;
          while (through && replayed < 1000 && client.readyState === WebSocket.OPEN) {
            const missed = await realtime.replayAfter(user._id, replayCursor, through, Math.min(100, 1000 - replayed));
            if (client.readyState !== WebSocket.OPEN) return;
            for (const message of missed) {
              if (!await send(client, realtime.serializeEvent(message, true))) return;
            }
            replayed += missed.length;
            if (missed.length) replayCursor = String(missed.at(-1)._id);
            if (missed.length < 100) break;
          }
          if (client.readyState !== WebSocket.OPEN) return;
          if (replayed === 1000 && replayCursor !== String(through)) {
            if (!await send(client, { type: 'resync.required' })) return;
          }
          await send(client, { type: 'ready', cursor: through ? String(through) : cursor || null });
        })().catch(() => {
          if (client.readyState === WebSocket.OPEN) client.close(1011, 'Replay unavailable');
        });
      });
    } catch (error) {
      rejectUpgrade(socket, error.statusCode === 403 ? 403 : 401);
    }
  };
  const heartbeat = setInterval(() => {
    if (closed || checkingHeartbeat) return;
    checkingHeartbeat = true;
    void Promise.all([...wss.clients].map(async socket => {
      if (socket.isAlive === false) { socket.terminate(); return; }
      if (!await authorized(socket)) return;
      socket.isAlive = false; socket.ping();
    })).catch(() => {
      for (const socket of wss.clients) socket.terminate();
    }).finally(() => { checkingHeartbeat = false; });
  }, heartbeatIntervalMs);
  heartbeat.unref?.();
  wss.on('connection', socket => {
    socket.isAlive = true;
    socket.on('pong', () => { socket.isAlive = true; });
    socket.on('error', () => { socket.terminate(); });
  });
  server.on('upgrade', onUpgrade);
  eventBus.on('message.created', onCreated);
  return {
    close: () => {
      closed = true;
      clearInterval(heartbeat);
      server.off('upgrade', onUpgrade);
      eventBus.off('message.created', onCreated);
      for (const socket of wss.clients) socket.terminate();
      wss.close();
    },
  };
};

module.exports = { attachMessageGateway };
