function createAdmissionService(dependencies) {
  const persistence = dependencies.persistence;
  const crypto = require('node:crypto');
  const mongoose = require('mongoose');
  const ApiError = require("../../utils/common/http/api-error.util");
  const { ROLES } = require("../../config/constants/roles.config");
  const { educationLevelForGrade, getSchoolEducationLevels } = require('../../utils/common/academics/education-level.util');
  const { objectId, schoolScope } = dependencies.services["data-scope"];

  const checkSchoolGrade = (school, grade) => {
    if (!getSchoolEducationLevels(school).includes(educationLevelForGrade(grade))) {
      throw new ApiError(409, 'Trường không tuyển sinh khối đã chọn');
    }
  };
  
  const resolveSchool = async data => {
    if (data.schoolId) {
      if (!mongoose.isObjectIdOrHexString(data.schoolId)) throw new ApiError(400, 'schoolId không hợp lệ');
      const school = await persistence.schoolFindById(data.schoolId);
      if (school) return school;
    }
    const code = String(data.schoolCode || '').trim();
    const subdomain = String(data.subdomain || '').trim();
    if (!code && !subdomain) throw new ApiError(400, 'Vui lòng nhập mã trường');
    const school = await persistence.schoolFindOne(code
      ? { code: code.toUpperCase() }
      : { subdomain: subdomain.toLowerCase() });
    if (!school) throw new ApiError(404, 'Không tìm thấy trường tuyển sinh');
    return school;
  };
  
  const trackingCode = () => `ADM-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  
  const createPublic = async (data = {}) => {
    const school = await resolveSchool(data);
    const required = ['applicantName', 'dateOfBirth', 'guardianName', 'guardianPhone', 'requestedGrade'];
    if (required.some(key => data[key] === undefined || data[key] === '')) throw new ApiError(400, 'Thiếu thông tin bắt buộc hồ sơ');
    const dateOfBirth = new Date(data.dateOfBirth);
    const requestedGrade = Number(data.requestedGrade);
    if (Number.isNaN(dateOfBirth.getTime()) || dateOfBirth > new Date()) throw new ApiError(400, 'Ngày sinh không hợp lệ');
    if (!Number.isInteger(requestedGrade) || requestedGrade < 1 || requestedGrade > 12) throw new ApiError(400, 'Khối tuyển sinh không hợp lệ');
    checkSchoolGrade(school, requestedGrade);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await persistence.createPublicCreate({ schoolId: school._id, trackingCode: trackingCode(), applicantName: String(data.applicantName).trim(), dateOfBirth, guardianName: String(data.guardianName).trim(), guardianPhone: String(data.guardianPhone).trim(), guardianEmail: String(data.guardianEmail || '').trim(), requestedGrade, previousSchool: String(data.previousSchool || '').trim(), note: String(data.note || '').trim() });
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
    }
    throw new ApiError(500, 'Không tạo được mã hồ sơ');
  };
  
  const getPublic = async code => {
    const row = await persistence.rowFindOne({ trackingCode: String(code).trim().toUpperCase() });
    if (!row) throw new ApiError(404, 'Không tìm thấy mã hồ sơ');
    return row;
  };
  
  const list = async (actor, query = {}) => {
    const filter = await schoolScope(actor);
    if (query.status) filter.status = String(query.status).toUpperCase();
    return persistence.listFind(filter, { createdAt: -1 });
  };
  
  const review = async (actor, id, data = {}) => {
    if (![ROLES.SUPER_ADMIN, ROLES.CLUSTER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.ACADEMIC_AFFAIRS].includes(actor.role)) throw new ApiError(403, 'Không có quyền duyệt hồ sơ tuyển sinh');
    const row = await persistence.rowFindOne2({ _id: objectId(id), ...(await schoolScope(actor)) });
    if (!row) throw new ApiError(404, 'Không tìm thấy hồ sơ trong phạm vi');
    const status = String(data.status || '').toUpperCase();
    if (!['UNDER_REVIEW', 'ACCEPTED', 'REJECTED', 'WAITLISTED'].includes(status)) throw new ApiError(400, 'Trạng thái tuyển sinh không hợp lệ');
    if (['ACCEPTED', 'REJECTED', 'WAITLISTED'].includes(row.status) && status !== row.status) throw new ApiError(409, 'Hồ sơ đã chốt kết quả');
    row.status = status; row.reviewNote = String(data.reviewNote || '').trim(); row.reviewedBy = actor._id; row.reviewedAt = new Date();
    return persistence.reviewSave(row);
  };

  const enroll = async (actor, id, data = {}) => {
    if (![ROLES.SUPER_ADMIN, ROLES.CLUSTER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.ACADEMIC_AFFAIRS].includes(actor.role)) throw new ApiError(403, 'Không có quyền tiếp nhận học sinh');
    const filter = { _id: objectId(id), ...(await schoolScope(actor)) };
    const existing = await persistence.rowFindOne2(filter);
    if (!existing) throw new ApiError(404, 'Không tìm thấy hồ sơ trong phạm vi');
    try {
      // Share the school lock with class transfers so the last available seat
      // is checked again after a concurrent enrollment or transfer commits.
      return await dependencies.services['schedule-transaction'](existing.schoolId, async session => {
        const row = await persistence.rowFindOne2(filter, session);
        if (!row) throw new ApiError(404, 'Không tìm thấy hồ sơ trong phạm vi');
        if (row.status !== 'ACCEPTED') throw new ApiError(409, 'Chỉ hồ sơ đã được nhận học mới tạo tài khoản');
        const previous = await persistence.studentFindByAdmissionId(row._id, session);
        if (previous) {
          // Repair a legacy partial enrollment without creating another account.
          if (!row.enrolledStudentId) {
            row.enrolledStudentId = previous._id;
            await persistence.reviewSave(row, { session });
          }
          return { student: previous, defaultPassword: null, alreadyEnrolled: true };
        }
        if (row.enrolledStudentId) throw new ApiError(409, 'Liên kết nhập học không hợp lệ; cần kiểm tra hồ sơ');
        if (!data.classId) throw new ApiError(400, 'Cần chọn lớp tiếp nhận');
        const classroom = await persistence.enrollmentClass(objectId(data.classId, 'classId'), row.schoolId, session);
        if (!classroom) throw new ApiError(400, 'Lớp tiếp nhận không thuộc trường tuyển sinh');
        if (classroom.status !== 'ACTIVE') throw new ApiError(409, 'Lớp tiếp nhận không hoạt động');
        if (classroom.gradeLevel !== row.requestedGrade) throw new ApiError(409, 'Lớp tiếp nhận không đúng khối đăng ký');
        checkSchoolGrade(await persistence.schoolFindById(row.schoolId, session), row.requestedGrade);
        if (!(await persistence.enrollmentYearExists(classroom.academicYearId, row.schoolId, session))) throw new ApiError(409, 'Năm học của lớp tiếp nhận không hoạt động');
        if (!Number.isInteger(classroom.maxStudents) || classroom.maxStudents < 1 ||
            await persistence.enrollmentStudentCount(classroom._id, row.schoolId, session) >= classroom.maxStudents) throw new ApiError(409, 'Lớp tiếp nhận đã đủ sĩ số');

        const userService = dependencies.services.user;
        const defaultPassword = userService.getDefaultPassword();
        const student = await userService.createUser(actor, {
          name: data.name || row.applicantName,
          email: data.email,
          password: defaultPassword,
          role: ROLES.STUDENT,
          schoolId: row.schoolId,
          phone: data.phone || row.guardianPhone,
          code: data.code,
          classId: classroom._id,
          dateOfBirth: data.dateOfBirth || row.dateOfBirth,
        }, { admissionApplicationId: row._id, session });
        row.enrolledStudentId = student._id;
        await persistence.reviewSave(row, { session });
        return { student, defaultPassword, alreadyEnrolled: false };
      });
    } catch (error) {
      if (error.code === 11000) throw new ApiError(409, 'Tài khoản hoặc hồ sơ nhập học đã tồn tại');
      throw error;
    }
  };
  
  const getPublicSchool = async schoolCode => {
    const school = await resolveSchool({ schoolCode });
    return { name: school.name, educationLevels: getSchoolEducationLevels(school) };
  };

  return { createPublic, getPublic, getPublicSchool, list, review, enroll };
  
}

class AdmissionService {
  constructor(dependencies) {
    Object.assign(this, createAdmissionService(dependencies));
  }
}

module.exports = AdmissionService;
