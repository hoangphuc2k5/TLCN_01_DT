const asyncHandler = require('../../../utils/common/http/async-handler.util');
const { success } = require('../../../utils/common/http/response.util');
const service = require('../../../config/container').services['school-payment-settings'];

const getVnpay = asyncHandler(async (req, res) =>
  success(res, await service.getVnpaySettings(req.user)));
const saveVnpay = asyncHandler(async (req, res) =>
  success(res, await service.saveVnpaySettings(req.user, req.body), 'Đã lưu cấu hình VNPay'));
const disableVnpay = asyncHandler(async (req, res) =>
  success(res, await service.disableVnpaySettings(req.user), 'Đã tắt thanh toán VNPay'));

module.exports = { getVnpay, saveVnpay, disableVnpay };
