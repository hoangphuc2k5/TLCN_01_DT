const { WebSocketServer, WebSocket } = require('ws');
const eventBus = require("../events/event-bus.config");
const realtime = require("../container").services["message-realtime"];

const HTTP_STATUS_TEXT = {
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
};
const MAX_SOCKETS_PER_USER = Number(process.env.WS_MAX_SOCKETS_PER_USER || 10);

const rejectUpgrade = (socket, status = 401) => {
  const text = HTTP_STATUS_TEXT[status] || 'Error';
  if (!socket.destroyed) socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
};

const attachMessageGateway = server => {
  const clients = new Map();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const addClient = (userId, socket) => {
    const key = String(userId);
    const group = clients.get(key) || new Set();
    if (group.size >= MAX_SOCKETS_PER_USER) {
      socket.close(1008, 'Too many connections');
      return false;
    }
    group.add(socket);
    clients.set(key, group);
    socket.once('close', () => {
      group.delete(socket);
      if (!group.size) clients.delete(key);
    });
    return true;
  };
  const send = (socket, payload) => {
    if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 1024 * 1024) {
      socket.send(JSON.stringify(payload));
    }
  };
  const onCreated = message => {
    const payload = realtime.serializeEvent(message);
    for (const userId of new Set([payload.message.senderId, payload.message.receiverId])) {
      for (const socket of clients.get(userId) || []) send(socket, payload);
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
        if (!addClient(user._id, client)) return;
        void (async () => {
          const through = await realtime.latestMessageId(user._id);
          let replayCursor = cursor;
          let replayed = 0;
          while (through && replayed < 1000 && client.readyState === WebSocket.OPEN) {
            const missed = await realtime.replayAfter(user._id, replayCursor, through, Math.min(100, 1000 - replayed));
            if (client.readyState !== WebSocket.OPEN) return;
            for (const message of missed) send(client, realtime.serializeEvent(message, true));
            replayed += missed.length;
            if (missed.length) replayCursor = String(missed.at(-1)._id);
            if (missed.length < 100) break;
          }
          if (client.readyState !== WebSocket.OPEN) return;
          if (replayed === 1000 && replayCursor !== String(through)) send(client, { type: 'resync.required' });
          send(client, { type: 'ready', cursor: through ? String(through) : cursor || null });
        })().catch(() => {
          if (client.readyState === WebSocket.OPEN) client.close(1011, 'Replay unavailable');
        });
      });
    } catch (error) {
      rejectUpgrade(socket, error.statusCode === 403 ? 403 : 401);
    }
  };
  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (socket.isAlive === false) { socket.terminate(); continue; }
      socket.isAlive = false;
      socket.ping();
    }
  }, 25000);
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
      clearInterval(heartbeat);
      server.off('upgrade', onUpgrade);
      eventBus.off('message.created', onCreated);
      for (const socket of wss.clients) socket.terminate();
      wss.close();
    },
  };
};

module.exports = { attachMessageGateway };
