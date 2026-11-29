function createSchoolPaymentSettingsService(dependencies) {
  const persistence = dependencies.persistence;
  const ApiError = require('../../../utils/common/http/api-error.util');
  const { ROLES } = require('../../../config/constants/roles.config');
  const crypto = dependencies.services['payment-secret-crypto'];

  const schoolIdFor = actor => {
    if (actor?.role !== ROLES.SCHOOL_ADMIN || !actor.schoolId) {
      throw new ApiError(403, 'Chỉ hiệu trưởng của trường mới được cấu hình tài khoản thanh toán');
    }
    return actor.schoolId;
  };

  const publicView = settings => ({
    provider: 'VNPAY',
    configured: Boolean(settings),
    enabled: Boolean(settings?.enabled),
    merchantCode: settings?.merchantCode || '',
    secretConfigured: Boolean(settings),
  });

  const getVnpaySettings = async actor => {
    const schoolId = schoolIdFor(actor);
    return publicView(await persistence.findCurrentForSchool(schoolId));
  };

  const getEnabledForSchool = async schoolId => {
    const settings = await persistence.findCurrentForSchoolWithSecret(schoolId);
    if (!settings?.enabled) return null;
    return {
      _id: settings._id,
      schoolId: settings.schoolId,
      merchantCode: settings.merchantCode,
      hashSecret: crypto.decrypt(settings, settings.schoolId),
    };
  };

  const getForTransaction = async id => {
    if (!id) return null;
    const settings = await persistence.findByIdWithSecret(id);
    if (!settings) return null;
    return {
      _id: settings._id,
      schoolId: settings.schoolId,
      merchantCode: settings.merchantCode,
      hashSecret: crypto.decrypt(settings, settings.schoolId),
    };
  };

  const saveVnpaySettings = async (actor, data = {}) => {
    const schoolId = schoolIdFor(actor);
    const merchantCode = String(data.merchantCode || '').trim();
    const suppliedSecret = typeof data.hashSecret === 'string' ? data.hashSecret.trim() : '';
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(merchantCode)) {
      throw new ApiError(400, 'Mã merchant VNPay không hợp lệ');
    }
    if (suppliedSecret && (suppliedSecret.length < 8 || suppliedSecret.length > 256)) {
      throw new ApiError(400, 'Secret VNPay phải dài từ 8 đến 256 ký tự');
    }

    const current = await persistence.findCurrentForSchoolWithSecret(schoolId);
    const hashSecret = suppliedSecret || (current && crypto.decrypt(current, schoolId));
    if (!hashSecret) throw new ApiError(400, 'Cần nhập secret VNPay để thiết lập lần đầu');
    const encrypted = crypto.encrypt(hashSecret, schoolId);
    const session = await persistence.startSession();
    let created;
    try {
      await session.withTransaction(async () => {
        await persistence.deactivateCurrent(schoolId, session);
        created = await persistence.createVersion({
          schoolId,
          provider: 'VNPAY',
          merchantCode,
          ...encrypted,
          enabled: true,
          isCurrent: true,
          configuredBy: actor._id,
        }, session);
      });
    } catch (error) {
      if (error.code === 11000) throw new ApiError(409, 'Merchant VNPay này đang được trường khác sử dụng');
      throw error;
    } finally {
      await session.endSession();
    }
    return publicView(created);
  };

  const disableVnpaySettings = async actor => {
    const schoolId = schoolIdFor(actor);
    const settings = await persistence.disableCurrent(schoolId);
    if (!settings) throw new ApiError(404, 'Trường chưa cấu hình tài khoản VNPay');
    return publicView(settings);
  };

  return { getVnpaySettings, getEnabledForSchool, getForTransaction, saveVnpaySettings, disableVnpaySettings };
}

class SchoolPaymentSettingsService {
  constructor(dependencies) {
    Object.assign(this, createSchoolPaymentSettingsService(dependencies));
  }
}

module.exports = SchoolPaymentSettingsService;
