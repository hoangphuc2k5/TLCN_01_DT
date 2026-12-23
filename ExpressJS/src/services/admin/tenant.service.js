function createTenantService(dependencies) {
  const persistence = dependencies.persistence;
  const ApiError = require("../../utils/common/http/api-error.util");
  const { safeSearchRegex } = require("../../utils/common/http/regex.util");
  const { ROLES } = require("../../config/constants/roles.config");
  const {
    EDUCATION_LEVELS, normalizeEducationLevels, getSchoolEducationLevels, gradesForEducationLevels,
  } = require('../../utils/common/academics/education-level.util');
  const { pick } = dependencies.services["write-scope"];
  const { objectId } = dependencies.services["data-scope"];
  
  const listClusters = async (actor, query = {}) => {
    const filter = {};
    if (actor.role !== ROLES.SUPER_ADMIN) {
      filter._id = actor.clusterId;
    }
    if (query.q) {
      const pattern = safeSearchRegex(query.q);
      if (pattern) filter.name = pattern;
    }
    return persistence.listClustersFind(filter);
  };
  
  const createCluster = async (data) => {
    if (!data.name || !data.code) throw new ApiError(400, 'Thiếu name/code');
    return persistence.createClusterCreate(data);
  };
  
  const updateCluster = async (id, data) => {
    const allowed = {};
    for (const key of ['name', 'description', 'status']) {
      if (data[key] !== undefined) allowed[key] = data[key];
    }
    const cluster = await persistence.clusterUpdateById(id, allowed);
    if (!cluster) throw new ApiError(404, 'Không tìm thấy cụm');
    return cluster;
  };
  
  const deleteCluster = async (id) => {
    const schoolCount = await persistence.schoolCountCountDocuments({ clusterId: id });
    if (schoolCount > 0) {
      throw new ApiError(400, 'Không thể xóa cụm còn trường thành viên');
    }
    await persistence.deleteClusterDeleteById(id);
    return true;
  };
  
  const schoolFilter = (actor, query) => {
    const filter = {};
    if (actor.role === ROLES.SUPER_ADMIN) {
      if (query.clusterId) filter.clusterId = objectId(query.clusterId, 'clusterId');
    } else if (actor.role === ROLES.CLUSTER_ADMIN) {
      if (!actor.clusterId) throw new ApiError(403, 'Chưa được gán cụm');
      filter.clusterId = objectId(actor.clusterId, 'clusterId');
    } else {
      if (!actor.schoolId) throw new ApiError(403, 'Chưa được gán trường');
      filter._id = objectId(actor.schoolId, 'schoolId');
    }
    if (query.q) {
      const pattern = safeSearchRegex(query.q);
      if (pattern) filter.$or = [{ name: pattern }, { code: pattern }, { subdomain: pattern }];
    }
    if (query.status) {
      if (typeof query.status !== 'string') throw new ApiError(400, 'Trạng thái trường không hợp lệ');
      filter.status = query.status;
    }
    return filter;
  };

  const schoolData = school => ({ ...school.toJSON(), educationLevels: getSchoolEducationLevels(school) });

  const listSchools = async (actor, query = {}) => {
    const filter = schoolFilter(actor, query);
    const { educationLevel } = query;
    if (educationLevel) {
      if (!EDUCATION_LEVELS.includes(educationLevel)) throw new ApiError(400, 'Cấp học không hợp lệ');
      filter.$and = [{
        $or: [
          { educationLevels: educationLevel },
          { educationLevels: null, schoolType: { $in: [educationLevel, 'MULTI', null] } },
        ],
      }];
    }
    const rows = await persistence.listSchoolsFind(filter, { populate: 'clusterId', limit: 100 });
    return rows.map(schoolData);
  };

  const schoolEducationStats = async (actor, query = {}) => {
    const configurations = await persistence.countSchoolConfigurations(schoolFilter(actor, query));
    const stats = { total: 0, counts: { PRIMARY: 0, SECONDARY: 0, HIGH: 0 } };
    for (const { _id, count } of configurations) {
      stats.total += count;
      for (const level of getSchoolEducationLevels(_id)) stats.counts[level] += count;
    }
    return stats;
  };

  const educationConfiguration = data => {
    if (data.educationLevels !== undefined) {
      const educationLevels = normalizeEducationLevels(data.educationLevels);
      if (!educationLevels) throw new ApiError(400, 'Chọn một cấp học hoặc các cấp học liên tiếp');
      return { educationLevels, schoolType: educationLevels.length === 1 ? educationLevels[0] : 'MULTI' };
    }
    const { schoolType } = data;
    if (schoolType !== undefined && ![...EDUCATION_LEVELS, 'MULTI', 'PRESCHOOL'].includes(schoolType)) {
      throw new ApiError(400, 'Loại trường không hợp lệ');
    }
    return { schoolType: schoolType || 'MULTI', educationLevels: getSchoolEducationLevels({ schoolType }) };
  };
  
  const createSchool = async (actor, data) => {
    if (!data.name || !data.code || !data.subdomain) {
      throw new ApiError(400, 'Thiếu name/code/subdomain');
    }
    let clusterId = data.clusterId || null;
    if (actor.role === ROLES.CLUSTER_ADMIN) {
      clusterId = actor.clusterId;
    }
    if (clusterId && !(await persistence.createSchoolFindById(objectId(clusterId)))) throw new ApiError(400, 'Cụm không tồn tại');
    const { schoolType, educationLevels } = educationConfiguration(data);
    const school = await persistence.createSchoolCreate({
      ...pick(data, ['name', 'code', 'subdomain', 'address', 'phone', 'email', 'logo', 'status']),
      clusterId,
      schoolType,
      ...(educationLevels.length && { educationLevels }),
    });
    return schoolData(school);
  };

  const updateSchool = async (actor, id, data) => {
    const schoolId = objectId(id, 'schoolId');
    const initial = await persistence.schoolFindById(schoolId);
    if (!initial) throw new ApiError(404, 'Không tìm thấy trường');
    const checkScope = school => {
      if (actor.role === ROLES.SUPER_ADMIN) return;
      if (actor.role === ROLES.CLUSTER_ADMIN && actor.clusterId && String(school.clusterId) === String(actor.clusterId)) return;
      if (actor.role === ROLES.SCHOOL_ADMIN && String(school._id) === String(actor.schoolId)) return;
      throw new ApiError(403, 'Ngoài phạm vi quản lý trường');
    };
    checkScope(initial);
    const fields = ['name', 'address', 'phone', 'email', 'logo'];
    if (actor.role === ROLES.SUPER_ADMIN) fields.push('code', 'subdomain', 'status', 'clusterId');
    const allowed = pick(data, fields);
    if (data.educationLevels === undefined && data.schoolType === undefined) {
      const updated = await persistence.updatedUpdateById(schoolId, allowed);
      if (!updated) throw new ApiError(404, 'Không tìm thấy trường');
      return schoolData(updated);
    }

    const { schoolType, educationLevels } = educationConfiguration(data);
    return dependencies.services['schedule-transaction'](schoolId, async session => {
      const school = await persistence.schoolFindById(schoolId, session);
      checkScope(school);
      const removedLevels = getSchoolEducationLevels(school).filter(level => !educationLevels.includes(level));
      if (removedLevels.length) {
        const supportedGrades = gradesForEducationLevels(educationLevels);
        if (await persistence.schoolHasUnsupportedClasses(schoolId, supportedGrades, session)) {
          throw new ApiError(409, 'Cấp học mới không bao gồm khối của lớp đang hoạt động');
        }
        if (await persistence.schoolHasPendingPlacements(schoolId, removedLevels, session)) {
          throw new ApiError(409, 'Cấp học đang có học sinh chuyển đến chờ phân lớp');
        }
      }
      const changes = { $set: { ...allowed, schoolType } };
      if (educationLevels.length) changes.$set.educationLevels = educationLevels;
      else changes.$unset = { educationLevels: '' };
      return schoolData(await persistence.updatedUpdateById(schoolId, changes, session));
    });
  };
  
  const deleteSchool = async (id) => {
    await persistence.deleteSchoolDeleteById(id);
    return true;
  };
  
  return {
    listClusters,
    createCluster,
    updateCluster,
    deleteCluster,
    listSchools,
    schoolEducationStats,
    createSchool,
    updateSchool,
    deleteSchool,
  };
  
}

class TenantService {
  constructor(dependencies) {
    Object.assign(this, createTenantService(dependencies));
  }
}

module.exports = TenantService;
