const mongoose = require('mongoose');
const { GRADE_TYPES } = require("../../config/constants/status.config");

const scoreItemSchema = new mongoose.Schema(
  {
    type: { type: String, enum: Object.values(GRADE_TYPES), required: true },
    score: { type: Number, required: true, min: 0, max: 10 },
    weight: { type: Number, default: 1 },
    oralSlot: { type: Number, enum: [1, 2, 3], default: undefined },
    note: { type: String, default: '' },
    sourceSubmissionId: { type: mongoose.Schema.Types.ObjectId, ref: 'HomeworkSubmission', default: undefined },
    sourceExamId: { type: mongoose.Schema.Types.ObjectId, ref: 'Exam', default: undefined },
    sourceAttemptId: { type: mongoose.Schema.Types.ObjectId, ref: 'ExamAttempt', default: undefined },
    targeted: { type: Boolean, default: false },
    recordedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const gradeSchema = new mongoose.Schema(
  {
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    academicYearId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
    classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    semester: { type: Number, enum: [1, 2], default: 1 },
    scores: [scoreItemSchema],
    average: { type: Number, default: null },
    classification: { type: String, default: null },
    transferHistory: [{
      classId: mongoose.Schema.Types.ObjectId,
      className: String,
      transferredAt: Date,
      scores: [scoreItemSchema],
      average: Number,
    }],
  },
  { timestamps: true }
);

gradeSchema.index(
  { schoolId: 1, studentId: 1, subjectId: 1, academicYearId: 1, semester: 1 },
  { unique: true }
);
gradeSchema.index({ schoolId: 1, academicYearId: 1, semester: 1 });
gradeSchema.index({ schoolId: 1, classId: 1, academicYearId: 1, subjectId: 1, semester: 1 });
gradeSchema.index({ schoolId: 1, studentId: 1, academicYearId: 1, semester: 1 });
gradeSchema.index({ schoolId: 1, teacherId: 1 });

module.exports = mongoose.model('Grade', gradeSchema);
