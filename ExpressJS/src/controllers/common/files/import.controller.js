const { request: requestDto, response: responseDto } = require('../../../dtos/common/files/import.dto');
const asyncHandler = require("../../../utils/common/http/async-handler.util");
const { success } = require("../../../utils/common/http/response.util");
const ApiError = require("../../../utils/common/http/api-error.util");
const { services } = require("../../../config/container");
const importService = services["import"];

const downloadTemplate = asyncHandler(async (req, res) => {
  const { buffer, filename } = importService.buildTemplateBuffer(requestDto.params(req).type);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename=${filename}`);
  return res.send(buffer);
});

const requireFile = (req) => {
  if (!req.file?.buffer) throw new ApiError(400, 'Vui lòng chọn file Excel');
  return req.file.buffer;
};

const importUsers = asyncHandler(async (req, res) => {
  const data = await importService.importUsers(req.user, requireFile(req));
  return success(res, responseDto.fromService(data), `Import người dùng: ${data.success} thành công, ${data.failed} lỗi`);
});

const importGrades = asyncHandler(async (req, res) => {
  const buffer = requireFile(req);
  const course = req.query.courseId ? await services.course.resolve(req.user, req.query.courseId) : undefined;
  const data = await importService.importGrades(req.user, buffer, course);
  return success(res, responseDto.fromService(data), `Import điểm: ${data.success} thành công, ${data.failed} lỗi`);
});

const importFees = asyncHandler(async (req, res) => {
  const data = await importService.importFees(req.user, requireFile(req));
  return success(res, responseDto.fromService(data), `Import học phí: ${data.success} thành công, ${data.failed} lỗi`);
});

const importAttendance = asyncHandler(async (req, res) => {
  const buffer = requireFile(req);
  const course = req.query.courseId ? await services.course.resolve(req.user, req.query.courseId) : undefined;
  const data = await importService.importAttendance(req.user, buffer, course);
  return success(res, responseDto.fromService(data), `Import điểm danh: ${data.success} thành công, ${data.failed} lỗi`);
});

const parseExamQuestions = asyncHandler(async (req, res) => {
  const data = importService.parseExamQuestions(requireFile(req));
  return success(res, responseDto.fromService(data), `Đã đọc ${data.questions.length} câu hỏi từ file`);
});

const importExam = asyncHandler(async (req, res) => {
  const data = await importService.importExam(req.user, requireFile(req), requestDto.body(req));
  return success(res, responseDto.fromService(data), `Tạo đề thi thành công với ${data.success} câu hỏi`);
});

module.exports = {
  downloadTemplate,
  importUsers,
  importGrades,
  importFees,
  importAttendance,
  parseExamQuestions,
  importExam,
};

