const mongoose = require('mongoose');

const sharedTemplateSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    type: {
      type: String,
      enum: ['TRANSCRIPT', 'GRADE_SHEET', 'CURRICULUM'],
      required: true,
    },
    scope: { type: String, enum: ['SYSTEM', 'CLUSTER'], default: 'SYSTEM' },
    clusterId: { type: mongoose.Schema.Types.ObjectId, ref: 'Cluster', default: null },
    content: { type: String, default: '' },
    version: { type: String, default: '1.0' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

sharedTemplateSchema.index({ isActive: 1, scope: 1, clusterId: 1, type: 1, createdAt: -1 });
sharedTemplateSchema.index({ type: 1, createdAt: -1 });

module.exports = mongoose.model('SharedTemplate', sharedTemplateSchema);
