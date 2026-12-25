const asyncHandler = require('../../../utils/common/http/async-handler.util');
const { success } = require('../../../utils/common/http/response.util');
const service = require('../../../config/container').services.course;

const list = asyncHandler(async (req, res) => success(res, await service.list(req.user)));
const detail = asyncHandler(async (req, res) => success(res, await service.detail(req.user, req.params.id)));
const createSection = asyncHandler(async (req, res) => success(res, await service.createSection(req.user, req.params.id, req.body), 'Đã tạo chương', 201));
const updateSection = asyncHandler(async (req, res) => success(res, await service.updateSection(req.user, req.params.id, req.params.sectionId, req.body), 'Đã cập nhật chương'));
const place = asyncHandler(async (req, res) => success(res, await service.place(req.user, req.params.id, req.body), 'Đã sắp xếp hoạt động'));
module.exports = { list, detail, createSection, updateSection, place };
