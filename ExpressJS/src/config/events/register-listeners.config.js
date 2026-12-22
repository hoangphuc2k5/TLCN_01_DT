const eventBus = require("./event-bus.config");
const container = require("../container");
const systemRepository = container.repositories.system;
const logger = container.logger;
const { ROLES } = require("../constants/roles.config");
const { ATTENDANCE_STATUS } = require("../constants/status.config");

const registerEventListeners = () => {
  if (eventBus.listenerCount('attendance.recorded') > 0 && eventBus.listenerCount('announcement.created') > 0 && eventBus.listenerCount('leave.reviewed') > 0) {
    return;
  }

  eventBus.on('attendance.recorded', async ({ schoolId, classId, records, date }) => {
    try {
      const absent = (records || []).filter(
        (r) =>
          r.status === ATTENDANCE_STATUS.ABSENT_UNEXCUSED ||
          r.status === ATTENDANCE_STATUS.LATE
      );
      if (!absent.length) return;
      const studentIds = [...new Set(absent.map((item) => String(item.studentId)))];
      const [parents, students] = await Promise.all([
        systemRepository.findUsers({
          role: ROLES.PARENT,
          parentOf: { $in: studentIds },
          schoolId,
        }).select('_id parentOf').lean(),
        systemRepository.findUsers({
          _id: { $in: studentIds },
          schoolId,
        }).select('name').lean(),
      ]);
      if (!parents.length) return;
      const studentNameById = new Map(students.map((s) => [String(s._id), s.name]));
      const parentsByStudent = new Map();
      for (const parent of parents) {
        for (const childId of parent.parentOf || []) {
          const key = String(childId);
          const list = parentsByStudent.get(key) || [];
          list.push(parent._id);
          parentsByStudent.set(key, list);
        }
      }
      const dateText = new Date(date).toLocaleDateString('vi-VN');
      const notifications = [];
      for (const item of absent) {
        const parentIds = parentsByStudent.get(String(item.studentId));
        if (!parentIds?.length) continue;
        const message = `${studentNameById.get(String(item.studentId)) || 'Học sinh'} bị ghi nhận ${item.status} ngày ${dateText}`;
        for (const parentId of parentIds) {
          notifications.push({
            userId: parentId,
            schoolId,
            title: 'Cảnh báo chuyên cần',
            message,
            type: 'ATTENDANCE',
            emailState: 'PENDING',
            meta: { classId, studentId: item.studentId, status: item.status },
          });
        }
      }
      if (notifications.length) {
        await systemRepository.insertNotifications(notifications);
      }
    } catch (err) {
      logger.error('[eventBus] attendance.recorded', err.message);
    }
  });

  eventBus.on('announcement.created', async ({ announcement, recipients }) => {
    try {
      if (!recipients?.length) return;
      await systemRepository.insertNotifications(
        recipients.map((userId) => ({
          userId,
          schoolId: announcement.schoolId,
          title: announcement.title,
          message: announcement.content.slice(0, 200),
          type: 'ANNOUNCEMENT',
          emailState: 'PENDING',
          meta: { announcementId: announcement._id },
        }))
      );
    } catch (err) {
      logger.error('[eventBus] announcement.created', err.message);
    }
  });

  eventBus.on('leave.reviewed', async ({ leave, requesterId }) => {
    try {
      const title = 'Kết quả duyệt đơn';
      const message = `Đơn của bạn đã được ${leave.status === 'CANCELLED' ? 'hủy lịch bù' : leave.status === 'APPROVED' ? 'duyệt' : 'từ chối'}.`;
      await systemRepository.createNotification({
        userId: requesterId,
        schoolId: leave.schoolId,
        title,
        message,
        type: 'LEAVE',
        emailState: 'PENDING',
        meta: { leaveId: leave._id, status: leave.status },
      });
    } catch (err) {
      logger.error('[eventBus] leave.reviewed', err.message);
    }
  });

  logger.info('Event listeners registered (Observer + durable email intent)');
};

module.exports = registerEventListeners;
