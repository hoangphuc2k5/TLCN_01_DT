const mongoose = require('mongoose');
const gradeTargetSchema = new mongoose.Schema({
  semester: { type: Number, enum: [1, 2], required: true },
  type: { type: String, enum: ['ORAL', 'QUIZ_15', 'MIDTERM', 'FINAL'], required: true },
  oralSlot: { type: Number, enum: [1, 2, 3], default: undefined },
}, { _id: false });
const gradeSyncFields = {
  gradeSyncStatus: { type: String, enum: ['NOT_REQUESTED', 'SYNCED', 'FAILED'], default: 'NOT_REQUESTED' },
  gradeSyncError: { type: String, default: '', maxlength: 1000 },
};
module.exports = { gradeTargetSchema, gradeSyncFields };
