const asyncHandler = require('../../utils/common/http/async-handler.util');
const { success } = require('../../utils/common/http/response.util');
const service = require('../../config/container').services['school-transfer'];
module.exports = {
  schools: asyncHandler(async (req, res) => success(res, await service.schools(req.user))),
  students: asyncHandler(async (req, res) => success(res, await service.students(req.user, req.query))),
  list: asyncHandler(async (req, res) => success(res, await service.list(req.user, req.query))),
  detail: asyncHandler(async (req, res) => success(res, await service.detail(req.user, req.params.id))),
  create: asyncHandler(async (req, res) => success(res, await service.create(req.user, req.body), 'Đã tạo yêu cầu chuyển trường', 201)),
  previewCreate: asyncHandler(async (req, res) => success(res, await service.previewCreate(req.user, req.body))),
  createBatch: asyncHandler(async (req, res) => success(res, await service.createBatch(req.user, req.body))),
  decide: asyncHandler(async (req, res) => success(res, await service.decide(req.user, req.params.id, req.body), 'Đã xử lý yêu cầu chuyển trường')),
  previewDecisions: asyncHandler(async (req, res) => success(res, await service.previewDecisions(req.user, req.body))),
  decideBatch: asyncHandler(async (req, res) => success(res, await service.decideBatch(req.user, req.body))),
};
