class ImportGradeHandlers {
  constructor(dependencies) {
    const context = dependencies.context;
    const { persistence, gradeService, GRADE_TYPES, parseWorkbook, pick, requireSchoolActor, findClassByName, findStudentByCode, findYearByName } = context;
    const importGrades = async (actor, buffer, course) => {
      requireSchoolActor(actor);
      const rows = parseWorkbook(buffer);
      const groups = new Map();
      const result = { success: 0, failed: 0, errors: [] };
      const studentCache = new Map();
      const classCache = new Map();
      const subjectCache = new Map();
      const yearCache = new Map();

      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        const line = i + 2;
        try {
          const studentCode = String(pick(row, 'studentCode', 'MaHS', 'code')).trim();
          const className = String(pick(row, 'className', 'Lop')).trim();
          const subjectCode = String(pick(row, 'subjectCode', 'Mon', 'MaMon')).trim();
          const yearName = String(pick(row, 'academicYear', 'NamHoc')).trim();
          const semester = Number(pick(row, 'semester', 'HocKy') || 1);
          const type = String(pick(row, 'type', 'LoaiDiem') || GRADE_TYPES.ORAL)
            .toUpperCase()
            .trim();
          const score = Number(pick(row, 'score', 'Diem'));
          const weight = Number(pick(row, 'weight', 'HeSo') || 1);

          if (!studentCode || !className || !subjectCode || Number.isNaN(score)) {
            throw new Error('Thiếu studentCode/className/subjectCode/score');
          }
          if (!Object.values(GRADE_TYPES).includes(type)) {
            throw new Error(`Loại điểm không hợp lệ: ${type}`);
          }

          const student = await findStudentByCode(actor.schoolId, studentCode, studentCache);
          if (!student) throw new Error(`Không tìm thấy HS mã ${studentCode}`);
          if (course && className !== course.className) throw new Error('Dòng điểm không thuộc lớp đang mở');
          const cls = course ? { _id: course.classId } : await findClassByName(actor.schoolId, className, classCache);
          if (!cls) throw new Error(`Không tìm thấy lớp ${className}`);
          let subject = subjectCache.get(subjectCode);
          if (subject === undefined) {
            subject =
              (await persistence.subjectFindOne({ schoolId: actor.schoolId, code: subjectCode })) ||
              (await persistence.subjectFindOne2({ schoolId: actor.schoolId, name: subjectCode })) ||
              null;
            subjectCache.set(subjectCode, subject);
          }
          if (!subject) throw new Error(`Không tìm thấy môn ${subjectCode}`);
          if (course && yearName && yearName !== course.academicYearName) throw new Error('Dòng điểm không thuộc năm học đang mở');
          const year = course ? { _id: course.academicYearId } : await findYearByName(actor.schoolId, yearName, yearCache);
          if (!year) throw new Error('Không tìm thấy năm học');
          if (course && String(subject._id) !== String(course.subjectId)) {
            throw new Error('Dòng điểm không thuộc môn học đang mở');
          }

          const key = `${student._id}|${cls._id}|${subject._id}|${year._id}|${semester}`;
          if (!groups.has(key)) {
            groups.set(key, {
              academicYearId: year._id,
              classId: cls._id,
              subjectId: subject._id,
              studentId: student._id,
              semester,
              scores: [],
              lines: [],
            });
          }
          groups.get(key).scores.push({ type, score, weight });
          groups.get(key).lines.push(line);
        } catch (err) {
          result.failed += 1;
          result.errors.push({ line, message: err.message || String(err) });
        }
      }

      for (const group of groups.values()) {
        try {
          await gradeService.upsertGrade(actor, {
            academicYearId: group.academicYearId,
            classId: group.classId,
            subjectId: group.subjectId,
            studentId: group.studentId,
            semester: group.semester,
            scores: group.scores,
          });
          result.success += group.scores.length;
        } catch (err) {
          result.failed += group.scores.length;
          result.errors.push({
            line: group.lines[0],
            message: err.message || String(err),
          });
        }
      }

      return result;
    };
    Object.assign(this, { importGrades });
  }
}

module.exports = ImportGradeHandlers;
