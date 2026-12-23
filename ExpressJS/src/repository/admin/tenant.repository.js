/** Database operations for tenant; dependencies are wired in config/container.js. */
class TenantRepository {
  constructor({ models, shared, database }) {
    this.models = models;
    this.shared = shared;
    this.database = database;
  }

  listClustersFind(arg1) {
    return this.shared.clusterRepo.find(arg1);
  }

  createClusterCreate(arg1) {
    return this.shared.clusterRepo.create(arg1);
  }

  clusterUpdateById(arg1, arg2) {
    return this.shared.clusterRepo.updateById(arg1, arg2);
  }

  schoolCountCountDocuments(arg1) {
    return this.models["school"].countDocuments(arg1);
  }

  deleteClusterDeleteById(arg1) {
    return this.shared.clusterRepo.deleteById(arg1);
  }

  listSchoolsFind(arg1, arg2) {
    return this.shared.schoolRepo.find(arg1, arg2);
  }

  countSchoolConfigurations(filter) {
    return this.models.school.aggregate([
      { $match: filter },
      { $group: { _id: { educationLevels: '$educationLevels', schoolType: '$schoolType' }, count: { $sum: 1 } } },
    ]);
  }

  createSchoolFindById(arg1) {
    return this.shared.clusterRepo.findById(arg1);
  }

  createSchoolCreate(arg1) {
    return this.shared.schoolRepo.create(arg1);
  }

  schoolFindById(id, session = null) {
    return this.shared.schoolRepo.findById(id).session(session);
  }

  schoolHasUnsupportedClasses(schoolId, grades, session) {
    return this.models.class.exists({ schoolId, status: { $in: ['ACTIVE', null] }, gradeLevel: { $nin: grades } }).session(session);
  }

  async schoolHasPendingPlacements(schoolId, levels, session) {
    const transferIds = await this.models.user.distinct('pendingSchoolTransferId', {
      schoolId, role: 'STUDENT', status: 'ACTIVE', pendingSchoolTransferId: { $ne: null },
    }).session(session);
    if (!transferIds.length) return false;
    return this.models['school-transfer'].exists({
      _id: { $in: transferIds }, toSchoolId: schoolId, toEducationLevel: { $in: levels },
    }).session(session);
  }

  updatedUpdateById(id, data, session = null) {
    return this.models.school.findByIdAndUpdate(id, data, {
      returnDocument: 'after', runValidators: true, session,
    }).populate('clusterId');
  }

  deleteSchoolDeleteById(arg1) {
    return this.shared.schoolRepo.deleteById(arg1);
  }
}

module.exports = TenantRepository;
