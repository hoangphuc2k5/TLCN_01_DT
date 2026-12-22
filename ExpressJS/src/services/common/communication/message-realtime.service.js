function createMessageRealtimeService(dependencies) {
  const persistence = dependencies.persistence;
  const jwt = require('jsonwebtoken');
  const ApiError = require("../../../utils/common/http/api-error.util");
  const { STATUS } = require("../../../config/constants/status.config");
  const roleCache = dependencies.services["role-permission-cache"];
  const { visibleRole } = dependencies.services["role"];
  const { objectId } = dependencies.services["data-scope"];
  
  const TICKET_AUDIENCE = 'message-realtime';
  const TICKET_ISSUER = 'school-management-api';
  const TICKET_TTL_SECONDS = 60;

  const sessionFor = user => Object.freeze({
    userId: String(user._id), sessionVersion: user.security?.sessionVersion || 0,
    role: user.role, schoolId: String(user.schoolId || ''), clusterId: String(user.clusterId || ''),
  });
  const authenticateSession = async session => {
    const user = await persistence.userFindById2(session.userId);
    if (!user || user.status !== STATUS.ACTIVE || user.security?.mustChangePassword
      || session.sessionVersion !== (user.security?.sessionVersion || 0)
      || (session.role !== undefined && session.role !== user.role)
      || (session.schoolId !== undefined && session.schoolId !== String(user.schoolId || ''))
      || (session.clusterId !== undefined && session.clusterId !== String(user.clusterId || ''))) {
      throw new ApiError(401, 'Phiên realtime đã bị thu hồi');
    }
    const role = await roleCache.getRole(user.role);
    if (!role || !visibleRole(user, role)) throw new ApiError(403, 'Vai trò không tồn tại hoặc đã bị vô hiệu hóa');
    return user;
  };
  
  const issueTicket = async actor => {
    const user = await persistence.userFindById(actor._id);
    if (!user || user.status !== STATUS.ACTIVE) throw new ApiError(401, 'Tài khoản không hợp lệ hoặc đã bị khóa');
    const ticket = jwt.sign({
      sub: String(user._id),
      purpose: TICKET_AUDIENCE,
      sessionVersion: user.security?.sessionVersion || 0,
    }, process.env.JWT_SECRET, {
      algorithm: 'HS256', audience: TICKET_AUDIENCE, issuer: TICKET_ISSUER, expiresIn: TICKET_TTL_SECONDS,
    });
    return { ticket, expiresInSeconds: TICKET_TTL_SECONDS, path: '/v1/ws/messages' };
  };
  
  const authenticateTicket = async ticket => {
    let decoded;
    try {
      decoded = jwt.verify(ticket, process.env.JWT_SECRET, {
        algorithms: ['HS256'], audience: TICKET_AUDIENCE, issuer: TICKET_ISSUER,
      });
    } catch {
      throw new ApiError(401, 'Ticket realtime hết hạn hoặc không hợp lệ');
    }
    if (decoded.purpose !== TICKET_AUDIENCE || !decoded.sub) throw new ApiError(401, 'Ticket realtime không hợp lệ');
    return authenticateSession({ userId: decoded.sub, sessionVersion: decoded.sessionVersion || 0 });
  };
  
  const serializeEvent = (message, replay = false) => ({
    type: 'message.created',
    replay,
    message: {
      _id: String(message._id),
      senderId: String(message.senderId?._id || message.senderId),
      receiverId: String(message.receiverId?._id || message.receiverId),
      createdAt: message.createdAt,
    },
  });
  
  const participantFilter = userId => ({ $or: [{ senderId: userId }, { receiverId: userId }] });
  const latestMessageId = async userId => (await persistence.latestMessageIdFindOne(participantFilter(userId), { _id: -1 }))?._id || null;
  const replayAfter = async (userId, cursor, through, limit = 100) => {
    const filter = participantFilter(userId);
    if (cursor || through) filter._id = { ...(cursor ? { $gt: objectId(cursor, 'cursor') } : {}), ...(through ? { $lte: through } : {}) };
    return persistence.replayAfterFind(filter, { _id: 1 }, limit);
  };
  
  return { issueTicket, authenticateTicket, authenticateSession, sessionFor, serializeEvent, latestMessageId, replayAfter };
  
}

class MessageRealtimeService {
  constructor(dependencies) {
    Object.assign(this, createMessageRealtimeService(dependencies));
  }
}

module.exports = MessageRealtimeService;
