const { request: requestDto, response: responseDto } = require('../../dtos/teacher/attendance.dto');
const asyncHandler = require("../../utils/common/http/async-handler.util");
const { success } = require("../../utils/common/http/response.util");
const { services } = require("../../config/container");
const attendanceService = services.attendance;

const listAttendance = asyncHandler(async (req, res) => {
  return success(res, responseDto.fromService(await attendanceService.listAttendance(req.user, requestDto.query(req))));
});

const recordAttendance = asyncHandler(async (req, res) => {
  const data = requestDto.body(req);
  const course = data.courseId ? await services.course.resolve(req.user, data.courseId) : undefined;
  const payload = course ? { ...data, classId: course.classId, subjectId: course.subjectId, academicYearId: course.academicYearId } : data;
  return success(res, responseDto.fromService(await attendanceService.recordAttendance(req.user, payload, { strictSubject: !!course })), 'Lưu điểm danh thành công');
});

module.exports = { listAttendance, recordAttendance };
