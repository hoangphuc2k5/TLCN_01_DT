const ApiError = require('../../utils/common/http/api-error.util');
const { safeSearchRegex } = require('../../utils/common/http/regex.util');
const { educationLevelForGrade } = require('../../utils/common/academics/education-level.util');
const SchoolTransferDecisions = require('./school-transfer-decisions.service');
const {
  EDUCATION_LEVELS, STATUSES, admin, assertDestinationLevel, batchEntries, batchResult, byId, currentLevel,
  event, failure, getSchoolEducationLevels, key, notificationRows, pageOf, publishNotifications,
  same, snapshots, sourceScope, text, uniqueIds,
} = require('../../utils/common/academics/school-transfer.util');

class SchoolTransferService {
  constructor(dependencies) {
    const { persistence: repo, services } = dependencies;
    const { objectId, schoolScope } = services['data-scope'];
    const transaction = services['schedule-transaction'];
    const classAndTransferData = async (students, session) => {
      const classIds = uniqueIds(students.map(student => student.classId));
      const pendingIds = uniqueIds(students.map(student => student.pendingSchoolTransferId));
      const studentIds = students.map(student => student._id);
      const classQuery = () => repo.classrooms({ _id: { $in: classIds } }, session);
      const transferQuery = () => repo.findRows({
        $or: [{ _id: { $in: pendingIds }, status: 'ACCEPTED' }, { studentId: { $in: studentIds }, open: true }],
      }, session);
      // MongoDB sessions execute one operation at a time.
      const [classes, transfers] = session ? [await classQuery(), await transferQuery()] : await Promise.all([classQuery(), transferQuery()]);
      return {
        classes: byId(classes), transfers: byId(transfers),
        openStudents: new Set(transfers.filter(row => row.open).map(row => key(row.studentId))),
      };
    };

    this.schools = async actor => {
      admin(actor);
      return (await repo.schools()).map(school => ({ ...school, educationLevels: getSchoolEducationLevels(school) }));
    };

    const scopedSchool = async (actor, id) => {
      const school = await repo.school(objectId(id, 'schoolId'));
      if (!school) throw new ApiError(404, 'Không tìm thấy trường');
      if (!sourceScope(actor, school)) throw new ApiError(403, 'Ngoài phạm vi trường');
      return school._id;
    };

    this.students = async (actor, query) => {
      admin(actor);
      const paging = pageOf(query);
      const scope = query.schoolId ? { schoolId: await scopedSchool(actor, query.schoolId) } : await schoolScope(actor);
      const filter = { ...scope, status: 'ACTIVE' };
      const search = safeSearchRegex(query.q);
      if (search) filter.$or = [{ name: search }, { code: search }];
      if (query.educationLevel && !EDUCATION_LEVELS.includes(query.educationLevel)) throw new ApiError(400, 'Cấp học không hợp lệ');
      if (query.gradeLevel && !educationLevelForGrade(Number(query.gradeLevel))) throw new ApiError(400, 'Khối lớp không hợp lệ');
      if (query.classId || query.gradeLevel || query.educationLevel) {
        const grades = query.gradeLevel ? [Number(query.gradeLevel)] : Array.from({ length: 12 }, (_value, index) => index + 1);
        const matchedGrades = grades.filter(grade => !query.educationLevel || educationLevelForGrade(grade) === query.educationLevel);
        const classes = await repo.classrooms({
          ...scope, gradeLevel: { $in: matchedGrades },
          ...(query.classId && { _id: objectId(query.classId, 'classId') }),
        });
        const classPlacement = { classId: { $in: classes.map(row => row._id) } };
        if (query.classId) Object.assign(filter, classPlacement);
        else {
          const deferred = await repo.findRows({
            ...(scope.schoolId && { toSchoolId: scope.schoolId }),
            status: 'ACCEPTED', toClassId: null, placementClosedAt: null,
            ...(query.gradeLevel && { toGradeLevel: { $in: matchedGrades } }),
            ...(query.educationLevel && { toEducationLevel: query.educationLevel }),
          });
          filter.$and = [{ $or: [classPlacement, { pendingSchoolTransferId: { $in: deferred.map(row => row._id) } }] }];
        }
      }
      const [students, total] = await Promise.all([repo.students(filter, paging), repo.countStudents(filter)]);
      const { classes, transfers, openStudents } = await classAndTransferData(students);
      const users = students.map(student => {
        const classroom = classes.get(key(student.classId));
        const { grade, level } = currentLevel(student, classroom, transfers.get(key(student.pendingSchoolTransferId)));
        const { _id, name, code, schoolId } = student;
        return { _id, name, code, schoolId, classId: classroom || null, gradeLevel: grade, educationLevel: level, hasOpenTransfer: openStudents.has(key(_id)) };
      });
      return { users, total, page: paging.page, limit: paging.limit };
    };

    this.list = async (actor, query = {}) => {
      admin(actor);
      const scope = query.schoolId ? await scopedSchool(actor, query.schoolId) : (await schoolScope(actor)).schoolId;
      if (query.direction && !['incoming', 'outgoing'].includes(query.direction)) throw new ApiError(400, 'Chiều chuyển trường không hợp lệ');
      const filter = {};
      if (scope && query.direction) filter[query.direction === 'incoming' ? 'toSchoolId' : 'fromSchoolId'] = scope;
      else if (scope) filter.$or = [{ fromSchoolId: scope }, { toSchoolId: scope }];
      if (query.status) {
        if (!STATUSES.includes(query.status)) throw new ApiError(400, 'Trạng thái hồ sơ không hợp lệ');
        filter.status = query.status;
      }
      if (query.unassigned === 'true') Object.assign(filter, { status: 'ACCEPTED', toClassId: null, placementClosedAt: null });
      if (query.q) filter.studentName = safeSearchRegex(query.q) || { $exists: true };
      const schoolsWithLevels = rows => rows.map(row => {
        for (const field of ['fromSchoolId', 'toSchoolId']) {
          if (row[field]) row[field].educationLevels = getSchoolEducationLevels(row[field]);
        }
        return row;
      });
      if (!Object.keys(query).length) return schoolsWithLevels(await repo.list(filter));
      const paging = pageOf(query);
      const [rows, total] = await Promise.all([repo.list(filter, paging), repo.countRequests(filter)]);
      return { rows: schoolsWithLevels(rows), total, page: paging.page, limit: paging.limit };
    };

    this.detail = async (actor, id) => {
      admin(actor);
      const request = await repo.find(objectId(id));
      if (!request) throw new ApiError(404, 'Không tìm thấy yêu cầu');
      const schools = await repo.schools({ _id: { $in: [request.fromSchoolId, request.toSchoolId] } });
      if (!schools.some(school => sourceScope(actor, school))) throw new ApiError(403, 'Ngoài phạm vi yêu cầu');
      const result = (await repo.populateDetail(request)).toObject();
      const schoolsById = byId(schools);
      for (const field of ['fromSchoolId', 'toSchoolId']) {
        const school = schoolsById.get(key(result[field]));
        if (school) result[field] = { ...school, educationLevels: getSchoolEducationLevels(school) };
      }
      if (request.status === 'PENDING' && !request.sentAt) delete result.handover;
      return result;
    };

    const creationData = (data, legacy) => {
      const toSchoolId = objectId(data.toSchoolId, 'toSchoolId');
      const reason = text(data.reason, 'Lý do');
      const rawDate = data.requestedDate;
      const requestedDate = new Date(typeof rawDate === 'string' || rawDate instanceof Date ? rawDate : NaN);
      if (!Number.isFinite(requestedDate.getTime()) ||
          (/^\d{4}-\d{2}-\d{2}$/.test(rawDate) && requestedDate.toISOString().slice(0, 10) !== rawDate)) {
        throw new ApiError(400, 'Ngày dự kiến không hợp lệ');
      }
      if (!legacy && !EDUCATION_LEVELS.includes(data.toEducationLevel)) throw new ApiError(400, 'Cần chọn cấp học tiếp nhận');
      return { toSchoolId, reason, requestedDate, toEducationLevel: data.toEducationLevel };
    };

    const prepare = async (actor, ids, data, legacy, session) => {
      const students = await repo.students({ _id: { $in: ids } }, null, session);
      const schools = byId(await repo.schools({ _id: { $in: uniqueIds([data.toSchoolId, ...students.map(row => row.schoolId)]) } }, session));
      const { classes, transfers, openStudents } = await classAndTransferData(students, session);
      const found = byId(students);
      const rows = ids.map(id => {
        const student = found.get(key(id));
        let studentName;
        try {
          if (!student) throw new ApiError(404, 'Không tìm thấy học sinh');
          const source = schools.get(key(student.schoolId));
          if (!sourceScope(actor, source)) throw new ApiError(403, 'Học sinh ngoài phạm vi trường');
          studentName = student.name;
          if (student.status !== 'ACTIVE') throw new ApiError(400, 'Học sinh cần đang hoạt động');
          if (same(student.schoolId, data.toSchoolId)) throw new ApiError(400, 'Trường tiếp nhận phải khác trường hiện tại');
          if (openStudents.has(key(student))) throw new ApiError(409, 'Học sinh đã có yêu cầu chuyển trường đang xử lý');
          const classroom = classes.get(key(student.classId));
          const { grade, level } = currentLevel(student, classroom, transfers.get(key(student.pendingSchoolTransferId)));
          if (legacy && !classroom) throw new ApiError(400, 'Học sinh cần có lớp hợp lệ');
          const requestedLevel = legacy ? level : data.toEducationLevel;
          assertDestinationLevel(level, requestedLevel, schools.get(key(data.toSchoolId)));
          return { ok: true, studentId: id, studentName, fromSchoolId: student.schoolId, fromClassId: student.classId,
            gradeLevel: grade, fromEducationLevel: level, toEducationLevel: requestedLevel };
        } catch (error) {
          return failure('studentId', id, error, studentName);
        }
      });
      return { students: found, schools, rows };
    };

    const createForSchool = async (actor, schoolId, ids, data, legacy) => {
      const result = await transaction(schoolId, async session => {
        await repo.lockStudents(ids, session);
        const { rows, students, schools } = await prepare(actor, ids, data, legacy, session);
        const candidates = rows.filter(row => row.ok && same(row.fromSchoolId, schoolId));
        const declined = rows.filter(row => !row.ok);
        for (const row of rows.filter(row => row.ok && !same(row.fromSchoolId, schoolId))) {
          declined.push(failure('studentId', row.studentId, new ApiError(409, 'Trường hiện tại của học sinh vừa thay đổi'), row.studentName));
        }
        if (!candidates.length) return { rows: declined, notifications: [] };
        const handovers = legacy ? null : await snapshots(repo, candidates.map(row => students.get(key(row.studentId))), session);
        const requests = await repo.createMany(candidates.map(row => ({
          ...data, studentId: row.studentId, studentName: row.studentName, fromSchoolId: row.fromSchoolId,
          fromClassId: row.fromClassId, gradeLevel: row.gradeLevel, fromEducationLevel: row.fromEducationLevel,
          requestedEducationLevel: row.toEducationLevel, toEducationLevel: row.toEducationLevel, createdBy: actor._id,
          ...(legacy ? {} : { sentAt: new Date(), handover: handovers.get(key(row.studentId)) }),
          history: [event(legacy ? 'CREATE' : 'SUBMIT', actor, data.reason, { level: row.toEducationLevel })],
        })), session);
        if (legacy) return { rows: declined.concat(requests), notifications: [] };
        const recipients = await repo.activeSchoolAdmins([data.toSchoolId], session);
        const from = schools.get(key(schoolId));
        const notices = requests.flatMap(request => notificationRows(recipients, request.toSchoolId, request, actor,
          'Yêu cầu tiếp nhận học sinh chuyển trường',
          `${from.name} đề nghị chuyển học sinh ${request.studentName} đến trường bạn. Vui lòng xem hồ sơ và xác nhận tiếp nhận.`));
        const notifications = notices.length ? await repo.createNotifications(notices, session) : [];
        return { rows: declined.concat(requests), notifications };
      });
      publishNotifications(result.notifications, dependencies);
      return result.rows;
    };

    const preview = async (actor, data, legacy) => {
      admin(actor);
      const fields = creationData(data, legacy);
      const entries = batchEntries(data.studentIds, objectId, 'studentId');
      const { rows } = await prepare(actor, entries.filter(entry => entry.id).map(entry => entry.id), fields, legacy);
      return { fields, entries, rows };
    };
    this.previewCreate = async (actor, data = {}) => {
      const { entries, rows } = await preview(actor, data, false);
      const results = new Map(rows.map(row => [key(row.studentId), row]));
      return batchResult(entries.map(entry => entry.error ? failure('studentId', entry.rawId, entry.error) : results.get(key(entry.id))));
    };

    const createMany = async (actor, data, legacy) => {
      const { fields, entries, rows } = await preview(actor, data, legacy);
      const bySchool = new Map();
      const results = new Map();
      for (const row of rows) {
        if (!row.ok) { results.set(key(row.studentId), row); continue; }
        const group = bySchool.get(key(row.fromSchoolId)) || [];
        group.push(row);
        bySchool.set(key(row.fromSchoolId), group);
      }
      for (const group of bySchool.values()) {
        try {
          const created = await createForSchool(actor, group[0].fromSchoolId, group.map(row => row.studentId), fields, legacy);
          for (const row of created) {
            results.set(key(row.studentId), row.ok === false ? row : {
              studentId: row.studentId, studentName: row.studentName, _id: row._id, status: row.status, ok: true, request: row,
            });
          }
        } catch (error) {
          const operational = error.code === 11000 ? new ApiError(409, 'Hồ sơ đang được xử lý, hãy tải lại danh sách') : error;
          for (const row of group) results.set(key(row.studentId), failure('studentId', row.studentId, operational, row.studentName));
        }
      }
      return entries.map(entry => entry.error ? failure('studentId', entry.rawId, entry.error) : results.get(key(entry.id)));
    };
    this.createBatch = async (actor, data = {}) => {
      const rows = await createMany(actor, data, false);
      return batchResult(rows.map(row => row.ok ? {
        studentId: row.studentId, studentName: row.studentName, _id: row._id, status: row.status, ok: true,
      } : row));
    };
    this.create = async (actor, data = {}) => {
      // Previously deployed clients may still create a draft without a destination level.
      const [result] = await createMany(actor, { ...data, studentIds: [data.studentId] }, data.toEducationLevel === undefined);
      if (!result.ok) throw new ApiError(result.statusCode, result.reason);
      return result.request;
    };

    Object.assign(this, new SchoolTransferDecisions(dependencies));
  }
}

module.exports = SchoolTransferService;
