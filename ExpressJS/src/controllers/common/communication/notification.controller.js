const { request: requestDto, response: responseDto } = require('../../../dtos/common/communication/notification.dto');
const asyncHandler = require('../../../utils/common/http/async-handler.util');
const { success } = require('../../../utils/common/http/response.util');
const { createNotificationStream } = require('../../../utils/common/communication/notification-stream.util');
const container = require('../../../config/container');
const delivery = container.services['notification-delivery'];

exports.deliver = asyncHandler(async (req, res) => success(res, responseDto.fromService(await delivery.deliver(req.user, requestDto.params(req).id, requestDto.body(req)?.channels)), 'Notification delivery requested'));
const stream = createNotificationStream({
  eventBus: container.eventBus,
  authenticateSession: session => container.services['message-realtime'].authenticateSession(session),
  maxStreamsPerUser: Number(process.env.SSE_MAX_STREAMS_PER_USER || 5),
});
exports.stream = asyncHandler(async (req, res) => {
  if (process.env.VERCEL === '1') {
    return res.set('Cache-Control', 'no-store').status(204).end();
  }
  return stream(req, res);
});
