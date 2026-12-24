class CourseRepository {
  constructor({ models }) { this.models = models; }

  assignments(filter) {
    return this.models['teacher-assignment'].find(filter)
      .populate('classId', 'name schoolId academicYearId')
      .populate('subjectId', 'name code schoolId')
      .populate('academicYearId', 'name schoolId isCurrent')
      .populate('teacherId', 'name').lean();
  }

  students(filter) { return this.models.user.find(filter).select('classId').lean(); }

  async ensureCourse(key) {
    try {
      return await this.models.course.findOneAndUpdate(key, { $setOnInsert: key }, { upsert: true, new: true, runValidators: true }).lean();
    } catch (error) {
      if (error.code !== 11000) throw error;
      return this.models.course.findOne(key).lean();
    }
  }

  course(filter) { return this.models.course.findOne(filter).lean(); }
  sections(courseId) { return this.models['course-section'].find({ courseId }).sort({ semester: 1, order: 1, createdAt: 1 }).lean(); }
  section(filter) { return this.models['course-section'].findOne(filter).lean(); }
  createSection(data) { return this.models['course-section'].create(data); }
  updateSection(filter, data) { return this.models['course-section'].findOneAndUpdate(filter, { $set: data }, { new: true, runValidators: true }); }
  placements(courseId) { return this.models['course-item'].find({ courseId }).lean(); }
  async place(filter, sectionId, schoolId) {
    try {
      return await this.models['course-item'].findOneAndUpdate(filter, { $set: { sectionId, schoolId } }, { upsert: true, new: true, runValidators: true });
    } catch (error) {
      if (error.code !== 11000) throw error;
      return this.models['course-item'].findOneAndUpdate(filter, { $set: { sectionId, schoolId } }, { new: true, runValidators: true });
    }
  }
  unplace(filter) { return this.models['course-item'].deleteOne(filter); }
}
module.exports = CourseRepository;
