const mongoose = require('mongoose');

const sectionSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, required: true },
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  semester: { type: Number, enum: [1, 2], default: 1 },
  order: { type: Number, min: 0, default: 0 },
}, { timestamps: true });
sectionSchema.index({ courseId: 1, semester: 1, order: 1 });
module.exports = mongoose.model('CourseSection', sectionSchema);
