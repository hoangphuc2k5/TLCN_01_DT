const { request: requestDto, response: responseDto } = require('../../../dtos/common/academics/exam.dto');
const asyncHandler = require("../../../utils/common/http/async-handler.util");
const { success } = require("../../../utils/common/http/response.util");
const examService = require("../../../config/container").services["exam"];

const listExams = asyncHandler(async (req, res) => {
  return success(res, responseDto.fromService(await examService.listExams(req.user, requestDto.query(req))));
});

const getExam = asyncHandler(async (req, res) => {
  return success(res, responseDto.fromService(await examService.getExam(req.user, requestDto.params(req).id)));
});

const createExam = asyncHandler(async (req, res) => {
  return success(res, responseDto.fromService(await examService.createExam(req.user, requestDto.body(req))), 'Tạo đề thi thành công', 201);
});

const updateExam = asyncHandler(async (req, res) => {
  return success(res, responseDto.fromService(await examService.updateExam(req.user, requestDto.params(req).id, requestDto.body(req))), 'Cập nhật đề thi thành công');
});

const deleteExam = asyncHandler(async (req, res) => success(res, await examService.deleteExam(req.user, req.params.id), 'Đã xóa đề nháp'));

const correctAnswers = asyncHandler(async (req, res) => {
  const result = await examService.correctAnswers(req.user, req.params.id, requestDto.body(req));
  return success(res, responseDto.fromService(result), 'Đã xử lý chấm lại và đồng bộ điểm');
});

const startAttempt = asyncHandler(async (req, res) => {
  return success(res, responseDto.fromService(await examService.startAttempt(req.user, requestDto.params(req).id)), 'Bắt đầu làm bài', 201);
});

const submitAttempt = asyncHandler(async (req, res) => {
  return success(res, responseDto.fromService(await examService.submitAttempt(req.user, requestDto.params(req).attemptId, requestDto.body(req).answers)), 'Nộp bài thành công');
});

const saveAttemptDraft = asyncHandler(async (req, res) => {
  return success(res, responseDto.fromService(await examService.saveDraft(req.user, requestDto.params(req).attemptId, requestDto.body(req).answers, requestDto.body(req).markedQuestionIds)), 'Đã lưu bản nháp');
});

const gradeAttempt = asyncHandler(async (req, res) => {
  return success(res, responseDto.fromService(await examService.gradeEssay(req.user, requestDto.params(req).attemptId, requestDto.body(req).grades, requestDto.body(req).expectedUpdatedAt)), 'Chấm bài thành công');
});

const listAttempts = asyncHandler(async (req, res) => {
  return success(res, responseDto.fromService(await examService.listAttempts(req.user, requestDto.query(req))));
});

const roster = asyncHandler(async (req, res) => success(res, responseDto.fromService(await examService.listRoster(req.user, req.params.id))));
module.exports = { roster, listExams, getExam, createExam, updateExam, deleteExam, correctAnswers, startAttempt, submitAttempt, saveAttemptDraft, gradeAttempt, listAttempts };
