const mongoose = require('mongoose');

const learningMaterialSchema = new mongoose.Schema(
  {
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    title: { type: String, required: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', default: null },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    fileUrl: { type: String, default: '' },
    fileAssetId: { type: mongoose.Schema.Types.ObjectId, ref: 'FileAsset', default: null },
    fileType: { type: String, default: 'LINK' },
    topic: { type: String, default: '' },
    description: { type: String, default: '' },
    isShared: { type: Boolean, default: true },
  },
  { timestamps: true }
);

learningMaterialSchema.index({ schoolId: 1, subjectId: 1 });
learningMaterialSchema.index({ schoolId: 1, fileAssetId: 1 }, { partialFilterExpression: { fileAssetId: { $type: 'objectId' } } });
learningMaterialSchema.index({ schoolId: 1, createdAt: -1 });
learningMaterialSchema.index({ schoolId: 1, classId: 1, isShared: 1, createdAt: -1 });

module.exports = mongoose.model('LearningMaterial', learningMaterialSchema);
