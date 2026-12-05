const mongoose = require('mongoose');

const schoolPaymentSettingsSchema = new mongoose.Schema(
  {
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    provider: { type: String, enum: ['VNPAY'], required: true },
    merchantCode: { type: String, required: true, trim: true },
    encryptedSecret: { type: String, required: true, select: false },
    secretIv: { type: String, required: true, select: false },
    secretTag: { type: String, required: true, select: false },
    enabled: { type: Boolean, default: true },
    isCurrent: { type: Boolean, default: true },
    configuredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

schoolPaymentSettingsSchema.index(
  { schoolId: 1, provider: 1 },
  { unique: true, partialFilterExpression: { isCurrent: true } }
);
schoolPaymentSettingsSchema.index(
  { provider: 1, merchantCode: 1 },
  { unique: true, partialFilterExpression: { isCurrent: true } }
);

module.exports = mongoose.model('SchoolPaymentSettings', schoolPaymentSettingsSchema);
