class SystemRepository {
  constructor({ models, eventBus }) { this.models = models; this.eventBus = eventBus; }
  findAuthUser(id) {
    return this.models.user
      .findById(id)
      .select('name email role status schoolId clusterId parentOf classId phone gender avatar dateOfBirth bio address code authProvider googleId ssoSubject security.sessionVersion security.mustChangePassword')
      .lean();
  }
  createAudit(data) { return this.models['audit-log'].create(data); }
  findSchoolBySubdomain(subdomain) { return this.models.school.findOne({ subdomain }).select('_id clusterId status subdomain').lean(); }
  findNotification(filter) { return this.models.notification.findOne(filter); }
  findUserById(id, select) {
    const query = this.models.user.findById(id);
    return select ? query.select(select) : query;
  }
  findRole(filter) { return this.models.role.findOne(filter); }
  schoolExists(filter) { return this.models.school.exists(filter); }
  findFileAsset(filter) { return this.models['file-asset'].findOne(filter); }
  findUsers(filter) { return this.models.user.find(filter); }
  async createNotification(data) {
    const document = await this.models.notification.create(data);
    this.eventBus.emit('notification.created', document.toObject());
    return document;
  }
  async insertNotifications(data) {
    const documents = await this.models.notification.insertMany(data);
    for (const document of documents) {
      this.eventBus.emit('notification.created', document.toObject ? document.toObject() : document);
    }
    return documents;
  }
  async initializeModels(names = Object.keys(this.models)) {
    await Promise.all(names.map(async name => {
      const model = this.models[name];
      await model.init();
      const autoIndex = model.schema.options.autoIndex ?? model.db.config.autoIndex;
      if (autoIndex !== false) return;

      // Production can defer performance indexes, but must enforce uniqueness before accepting writes.
      for (const [keys, options] of model.schema.indexes()) {
        if (options.unique) await model.collection.createIndex(keys, options);
      }
    }));
  }
}

module.exports = SystemRepository;
