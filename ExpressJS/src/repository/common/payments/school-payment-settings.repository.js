/** Database operations for versioned school payment settings. */
class SchoolPaymentSettingsRepository {
  constructor({ models }) {
    this.Settings = models['school-payment-settings'];
  }

  findCurrentForSchool(schoolId) {
    return this.Settings.findOne({ schoolId, provider: 'VNPAY', isCurrent: true });
  }

  findCurrentForSchoolWithSecret(schoolId) {
    return this.Settings.findOne({ schoolId, provider: 'VNPAY', isCurrent: true })
      .select('+encryptedSecret +secretIv +secretTag');
  }

  findByIdWithSecret(id) {
    return this.Settings.findOne({ _id: id, provider: 'VNPAY' })
      .select('+encryptedSecret +secretIv +secretTag');
  }

  startSession() {
    return this.Settings.db.startSession();
  }

  deactivateCurrent(schoolId, session) {
    return this.Settings.updateOne(
      { schoolId, provider: 'VNPAY', isCurrent: true },
      { $set: { isCurrent: false } },
      { session }
    );
  }

  createVersion(data, session) {
    return this.Settings.create([data], { session }).then(rows => rows[0]);
  }

  disableCurrent(schoolId) {
    return this.Settings.findOneAndUpdate(
      { schoolId, provider: 'VNPAY', isCurrent: true },
      { $set: { enabled: false } },
      { new: true }
    );
  }
}

module.exports = SchoolPaymentSettingsRepository;
