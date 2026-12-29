/** Database operations for dashboard; dependencies are wired in config/container.js. */
class DashboardRepository {
  constructor({ models, shared, database }) {
    this.models = models;
    this.shared = shared;
    this.database = database;
  }

  listNotificationsFind(arg1, arg2) {
    return this.shared.notificationRepo.find(arg1, arg2);
  }

  nFindById(arg1) {
    return this.shared.notificationRepo.findById(arg1);
  }

  markReadUpdateById(arg1, arg2) {
    return this.shared.notificationRepo.updateById(arg1, arg2);
  }

  markAllReadUpdateMany(arg1, arg2) {
    return this.models["notification"].updateMany(arg1, arg2);
  }

  count(model, filter = {}) {
    return this.models[model].countDocuments(filter);
  }

  findSchools(filter) {
    return this.models.school.find(filter).select('_id name code status').lean();
  }

  findGrades(filter, populations = [], options = {}) {
    let query = this.models.grade.find(filter).select('subjectId studentId average classification semester scores updatedAt');
    for (const [path, select] of populations) query = query.populate(path, select);
    if (options.sort) query = query.sort(options.sort);
    if (options.limit) query = query.limit(options.limit);
    return query.lean();
  }

  findGradedSubjectIds(filter) {
    return this.models.grade.distinct('subjectId', filter);
  }

  findInvoices(filter, options = {}) {
    let query = this.models['fee-invoice'].find(filter).select('studentId title amount paidAmount status dueDate createdAt').populate('studentId', 'name code');
    if (options.sort) query = query.sort(options.sort);
    if (options.limit) query = query.limit(options.limit);
    return query.lean();
  }
}

module.exports = DashboardRepository;
