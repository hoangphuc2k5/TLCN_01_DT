const mongoose = require('mongoose');

const courseSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
  classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true },
  subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
  academicYearId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
}, { timestamps: true });
courseSchema.index({ schoolId: 1, academicYearId: 1, classId: 1, subjectId: 1 }, { unique: true });
module.exports = mongoose.model('Course', courseSchema);
