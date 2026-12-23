const mongoose = require('mongoose');
const { STATUS } = require("../../config/constants/status.config");
const { EDUCATION_LEVELS, normalizeEducationLevels } = require('../../utils/common/academics/education-level.util');

const schoolSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    subdomain: { type: String, required: true, unique: true, lowercase: true, trim: true },
    clusterId: { type: mongoose.Schema.Types.ObjectId, ref: 'Cluster', default: null },
    address: { type: String, default: '' },
    phone: { type: String, default: '' },
    email: { type: String, default: '' },
    logo: { type: String, default: '' },
    storageUsedBytes: { type: Number, default: 0, min: 0, select: false },
    storageUsageReconciledAt: { type: Date, default: null, select: false },
    scheduleRevision: { type: Number, default: 0, select: false },
    schoolType: {
      type: String,
      enum: ['PRESCHOOL', 'PRIMARY', 'SECONDARY', 'HIGH', 'MULTI'],
      default: 'MULTI',
    },
    educationLevels: {
      type: [{ type: String, enum: EDUCATION_LEVELS }],
      default: undefined,
      validate: levels => normalizeEducationLevels(levels) !== null,
    },
    status: { type: String, enum: Object.values(STATUS), default: STATUS.ACTIVE },
    appliedTemplateIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'SharedTemplate' }],
  },
  { timestamps: true }
);

schoolSchema.index({ clusterId: 1 });
schoolSchema.index({ clusterId: 1, educationLevels: 1 });

module.exports = mongoose.model('School', schoolSchema);
