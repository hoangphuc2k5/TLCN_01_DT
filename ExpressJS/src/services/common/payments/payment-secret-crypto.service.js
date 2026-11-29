function createPaymentSecretCryptoService() {
  const { randomBytes, createCipheriv, createDecipheriv } = require('node:crypto');
  const ApiError = require('../../../utils/common/http/api-error.util');

  const key = () => {
    const value = process.env.PAYMENT_CONFIG_ENCRYPTION_KEY || '';
    if (!/^[a-f0-9]{64}$/i.test(value)) {
      throw new ApiError(503, 'Chưa cấu hình khóa mã hóa thông tin thanh toán');
    }
    return Buffer.from(value, 'hex');
  };

  const encrypt = (secret, context) => {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key(), iv);
    cipher.setAAD(Buffer.from(String(context)));
    const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
    return {
      encryptedSecret: encrypted.toString('base64url'),
      secretIv: iv.toString('base64url'),
      secretTag: cipher.getAuthTag().toString('base64url'),
    };
  };

  const decrypt = (settings, context) => {
    try {
      const decipher = createDecipheriv(
        'aes-256-gcm',
        key(),
        Buffer.from(settings.secretIv, 'base64url')
      );
      decipher.setAAD(Buffer.from(String(context)));
      decipher.setAuthTag(Buffer.from(settings.secretTag, 'base64url'));
      return Buffer.concat([
        decipher.update(Buffer.from(settings.encryptedSecret, 'base64url')),
        decipher.final(),
      ]).toString('utf8');
    } catch (error) {
      if (error.statusCode) throw error;
      throw new ApiError(503, 'Không giải mã được cấu hình thanh toán của trường');
    }
  };

  return { encrypt, decrypt };
}

class PaymentSecretCryptoService {
  constructor(dependencies) {
    Object.assign(this, createPaymentSecretCryptoService(dependencies));
  }
}

module.exports = PaymentSecretCryptoService;
