const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  purpose: { type: String, enum: ['MATERIAL', 'STUDENT_DOCUMENT', 'HOMEWORK_SUBMISSION'], default: 'MATERIAL' },
  originalName: { type: String, required: true },
  mimeType: { type: String, required: true },
  sizeBytes: { type: Number, required: true, min: 1 },
  sha256: { type: String, required: true },
  driver: { type: String, enum: ['local', 's3', 'vps'], required: true },
  bucket: { type: String, default: '' },
  key: { type: String, required: true, unique: true },
  status: { type: String, enum: ['UPLOADING', 'READY', 'DELETING'], default: 'UPLOADING', index: true },
  deleteJobEnqueued: { type: Boolean, default: false, select: false },
}, { timestamps: true });
schema.index({ schoolId: 1, status: 1, sizeBytes: 1 });
schema.index({ status: 1, deleteJobEnqueued: 1, updatedAt: 1 }, { partialFilterExpression: { status: 'DELETING' } });
module.exports = mongoose.model('FileAsset', schema);
