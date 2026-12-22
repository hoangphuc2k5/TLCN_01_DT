const { request: requestDto, response: responseDto } = require('../../dtos/admin/admission.dto');
const asyncHandler = require("../../utils/common/http/async-handler.util");
const { success } = require("../../utils/common/http/response.util");
const service = require("../../config/container").services["admission"];

const createPublic = asyncHandler(async (req, res) => success(res, responseDto.fromService(await service.createPublic(requestDto.body(req))), 'Nộp hồ sơ tuyển sinh thành công', 201));
const getPublic = asyncHandler(async (req, res) => success(res, responseDto.fromService(await service.getPublic(requestDto.params(req).code))));
const getPublicSchool = asyncHandler(async (req, res) => success(res, await service.getPublicSchool(requestDto.params(req).code)));
const list = asyncHandler(async (req, res) => success(res, responseDto.fromService(await service.list(req.user, requestDto.query(req)))));
const review = asyncHandler(async (req, res) => success(res, responseDto.fromService(await service.review(req.user, requestDto.params(req).id, requestDto.body(req))), 'Cập nhật hồ sơ thành công'));
const enroll = asyncHandler(async (req, res) => success(res, responseDto.fromService(await service.enroll(req.user, requestDto.params(req).id, requestDto.body(req))), 'Đã tạo và liên kết tài khoản học sinh'));

module.exports = { createPublic, getPublic, getPublicSchool, list, review, enroll };
