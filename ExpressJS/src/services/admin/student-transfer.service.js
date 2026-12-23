function createStudentTransferService(dependencies) {
  const persistence = dependencies.persistence;
  const ApiError = require("../../utils/common/http/api-error.util");
  const transaction = dependencies.services["schedule-transaction"];
  
  // Carry only the selected semester forward. Other semesters remain attached to their original class.
  const transfer = async (actor, existing, update, metadata) => {
    if (!update.classId || String(update.schoolId) !== String(existing.schoolId)) throw new ApiError(400, 'Chuyển lớp cần lớp đích trong cùng trường; chuyển trường cần quy trình riêng');
    const reason = typeof metadata.transferReason === 'string' ? metadata.transferReason.trim() : '';
    if (!reason || reason.length > 1000 || ![1, 2].includes(metadata.transferSemester)) throw new ApiError(400, 'Cần lý do chuyển lớp và học kỳ 1 hoặc 2');
    return transaction(existing.schoolId, async session => {
      await persistence.transferUpdateOne({ _id: existing._id }, { $inc: { academicRevision: 1 } }, { session });
      const student = await persistence.studentFindOne({ _id: existing._id, role: 'STUDENT', schoolId: existing.schoolId, classId: existing.classId }, session);
      if (!student) throw new ApiError(409, 'Lớp của học sinh vừa thay đổi; tải lại trước khi chuyển');
      if (student.pendingSchoolTransferId) throw new ApiError(409, 'Hãy phân lớp từ hồ sơ tiếp nhận học sinh');
      const target = await persistence.targetFindOne({ _id: update.classId, schoolId: student.schoolId, status: 'ACTIVE' }, session);
      if (!target) throw new ApiError(400, 'Lớp đích không hoạt động trong trường');
      const previous = student.classId ? await persistence.previousFindById(student.classId, session) : null;
      const year = await persistence.yearFindOne({ _id: target.academicYearId, schoolId: student.schoolId }, session);
      if (!year) throw new ApiError(400, 'Năm học của lớp đích không hợp lệ');
      if (await persistence.transferCountDocuments({ classId: target._id, schoolId: student.schoolId, role: 'STUDENT', status: 'ACTIVE' }, session) >= target.maxStudents) throw new ApiError(409, 'Lớp đích đã đủ sĩ số');
      const now = new Date();
      const history = { fromClassId: student.classId, toClassId: target._id, fromClassName: previous?.name || '', toClassName: target.name, academicYearId: year._id, academicYearName: year.name, semester: metadata.transferSemester, reason, effectiveAt: now, changedBy: actor._id };
      const grades = await persistence.gradesFind({ schoolId: student.schoolId, studentId: student._id, academicYearId: year._id, semester: metadata.transferSemester }, session);
      const classNameById = new Map();
      if (previous) classNameById.set(String(previous._id), previous.name || '');
      for (const grade of grades) {
        if (String(grade.classId) === String(target._id)) continue;
        const oldClassKey = String(grade.classId);
        let oldClassName = classNameById.get(oldClassKey);
        if (oldClassName === undefined) {
          const oldClass = await persistence.oldClassFindById(grade.classId, session);
          oldClassName = oldClass?.name || '';
          classNameById.set(oldClassKey, oldClassName);
        }
        grade.transferHistory.push({ classId: grade.classId, className: oldClassName, transferredAt: now, scores: grade.scores, average: grade.average });
        grade.classId = target._id;
        await persistence.transferSave(grade, { session });
      }
      return persistence.transferFindOneAndUpdate({ _id: student._id, classId: student.classId }, { $set: update, $push: { classHistory: history } }, { new: true, runValidators: true, session });
    });
  };
  return { transfer };
  
}

class StudentTransferService {
  constructor(dependencies) {
    Object.assign(this, createStudentTransferService(dependencies));
  }
}

module.exports = StudentTransferService;
