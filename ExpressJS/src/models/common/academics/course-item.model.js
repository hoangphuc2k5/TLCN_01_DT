const mongoose = require('mongoose');

const itemSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, required: true },
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  sectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'CourseSection', required: true },
  type: { type: String, enum: ['MATERIAL', 'ASSIGNMENT', 'EXAM'], required: true },
  resourceId: { type: mongoose.Schema.Types.ObjectId, required: true },
}, { timestamps: true });
itemSchema.index({ courseId: 1, type: 1, resourceId: 1 }, { unique: true });
module.exports = mongoose.model('CourseItem', itemSchema);
