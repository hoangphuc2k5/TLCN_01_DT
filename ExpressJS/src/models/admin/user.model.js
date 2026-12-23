const mongoose = require('mongoose');
const { STATUS } = require("../../config/constants/status.config");

const securitySchema = new mongoose.Schema({
  revision: { type: Number, default: 0 },
  sessionVersion: { type: Number, default: 0 },
  passwordHistory: { type: [String], default: [] },
  passwordChangedAt: Date,
  mustChangePassword: { type: Boolean, default: false },
  mfaEnabled: { type: Boolean, default: false },
  secret: String,
  lastCounter: { type: Number, default: -1 },
  recoveryHashes: { type: [String], default: [] },
  setup: { secret: String, expiresAt: Date },
  challenge: { hash: String, expiresAt: Date },
}, { _id: false });

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, default: null, select: false },
    security: { type: securitySchema, default: () => ({}), select: false },
    googleId: { type: String, default: null },
    authProvider: { type: String, enum: ['password', 'google', 'sso', 'both'], default: 'password' },
    ssoSubject: { type: String, default: '' },
    role: { type: String, required: true, uppercase: true, trim: true },
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', default: null },
    clusterId: { type: mongoose.Schema.Types.ObjectId, ref: 'Cluster', default: null },
    phone: { type: String, default: '' },
    address: { type: String, default: '' },
    avatar: { type: String, default: '' },
    bio: { type: String, default: '' },
    dateOfBirth: { type: Date, default: null },
    gender: { type: String, enum: ['Male', 'Female', 'Other'], default: 'Other' },
    status: { type: String, enum: Object.values(STATUS), default: STATUS.ACTIVE },
    parentOf: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    code: { type: String, default: '' },
    classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', default: null },
    pendingSchoolTransferId: { type: mongoose.Schema.Types.ObjectId, ref: 'SchoolTransfer', select: false },
    admissionApplicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'AdmissionApplication', default: undefined, select: false },
    academicRevision: { type: Number, default: 0, select: false },
    classHistory: [{
      fromClassId: mongoose.Schema.Types.ObjectId,
      toClassId: mongoose.Schema.Types.ObjectId,
      fromClassName: String,
      toClassName: String,
      academicYearId: mongoose.Schema.Types.ObjectId,
      academicYearName: String,
      semester: Number,
      reason: String,
      effectiveAt: Date,
      changedBy: mongoose.Schema.Types.ObjectId,
    }],
  },
  { timestamps: true }
);

userSchema.index({ schoolId: 1, role: 1 });
userSchema.index({ schoolId: 1, status: 1, role: 1 });
userSchema.index({ schoolId: 1, role: 1, parentOf: 1 });
userSchema.index({ schoolId: 1, classId: 1, role: 1, status: 1, name: 1 });
userSchema.index({ schoolId: 1, code: 1, role: 1 });
userSchema.index({ pendingSchoolTransferId: 1 }, { sparse: true });
userSchema.index({ clusterId: 1 });
userSchema.index({ googleId: 1 }, { name: 'googleId_partial', partialFilterExpression: { googleId: { $type: 'string' } } });
userSchema.index({ ssoSubject: 1 }, { name: 'ssoSubject_partial', partialFilterExpression: { ssoSubject: { $gt: '' } } });
userSchema.index({ phone: 1, status: 1 }, { partialFilterExpression: { phone: { $gt: '' } } });
userSchema.index({ 'security.challenge.hash': 1 }, { sparse: true });
userSchema.index({ admissionApplicationId: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('User', userSchema);
