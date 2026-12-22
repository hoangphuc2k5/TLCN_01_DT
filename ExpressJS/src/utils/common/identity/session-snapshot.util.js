const sessionFor = user => Object.freeze({
  userId: String(user._id), sessionVersion: user.security?.sessionVersion || 0,
  role: user.role, schoolId: String(user.schoolId || ''), clusterId: String(user.clusterId || ''),
});

module.exports = { sessionFor };
