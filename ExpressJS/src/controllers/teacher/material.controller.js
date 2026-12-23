const { request: requestDto, response: responseDto } = require('../../dtos/teacher/material.dto');
const asyncHandler = require("../../utils/common/http/async-handler.util");
const { success } = require("../../utils/common/http/response.util");
const resourceService = require("../../config/container").services["resource"];

const listMaterials = asyncHandler(async (req, res) => {
  return success(res, responseDto.fromService(await resourceService.listMaterials(req.user, requestDto.query(req))));
});

const createMaterial = asyncHandler(async (req, res) => {
  return success(res, responseDto.fromService(await resourceService.createMaterial(req.user, requestDto.body(req))), 'Thêm học liệu thành công', 201);
});

const updateMaterial = asyncHandler(async (req, res) => success(res, responseDto.fromService(await resourceService.updateMaterial(req.user, req.params.id, requestDto.body(req))), 'Đã cập nhật học liệu'));

const deleteMaterial = asyncHandler(async (req, res) => {
  await resourceService.deleteMaterial(req.user, requestDto.params(req).id);
  return success(res, responseDto.fromService(true), 'Xóa học liệu thành công');
});

module.exports = { listMaterials, createMaterial, updateMaterial, deleteMaterial };
