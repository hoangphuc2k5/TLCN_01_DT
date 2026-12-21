const { request: requestDto, response: responseDto } = require('../../dtos/teacher/grade.dto');
const asyncHandler = require("../../utils/common/http/async-handler.util");
const { success } = require("../../utils/common/http/response.util");
const gradeService = require("../../config/container").services["grade"];

const listGrades = asyncHandler(async (req, res) => {
  return success(res, responseDto.fromService(await gradeService.listGrades(req.user, requestDto.query(req))));
});

const upsertGrade = asyncHandler(async (req, res) => {
  return success(res, responseDto.fromService(await gradeService.upsertGrade(req.user, requestDto.body(req))), 'Lưu điểm thành công');
});

const addScore = asyncHandler(async (req, res) => {
  return success(res, responseDto.fromService(await gradeService.addScore(req.user, requestDto.params(req).id, requestDto.body(req))), 'Thêm cột điểm thành công');
});

const syncHomeworkScore = asyncHandler(async (req, res) => {
  return success(res, responseDto.fromService(await gradeService.syncHomeworkScore(req.user, requestDto.params(req).submissionId, requestDto.body(req))), 'Đã đồng bộ điểm bài tập vào sổ điểm');
});

const syncExamScore = asyncHandler(async (req, res) => {
  return success(res, responseDto.fromService(await gradeService.syncExamScore(req.user, requestDto.params(req).attemptId)), 'Đã ghi kết quả kiểm tra vào sổ điểm');
});
module.exports = { listGrades, upsertGrade, addScore, syncHomeworkScore, syncExamScore };
