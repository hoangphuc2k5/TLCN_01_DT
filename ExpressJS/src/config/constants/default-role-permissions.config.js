const { ROLE_PERMISSIONS } = require('./permissions.config');
const { legacyPermissionsToEntries, mergePermissionEntries } = require('./permission-catalog.config');

const view = ['view'];
const request = ['view', 'create'];
const propose = ['view', 'create', 'update'];
const teachingLimits = {
  announcements: [],
  leave: request,
  facilities: request,
  rewards: propose,
  clubs: view,
  retakes: view,
  appointments: propose,
};

const overrides = {
  CLUSTER_ADMIN: {
    clusters: view, jobs: [], monitoring: [], student_documents: [], leave: [], fees: [],
  },
  SCHOOL_ADMIN: {
    jobs: [], monitoring: [], attendance: view, grades: view, fees: view,
    exams: view, materials: view, assignments: view, contact_books: view,
    class_activities: view, parent_meetings: view, conduct: view, facilities: view,
    clubs: view, retakes: view, payroll: ['view', 'execute'], equipment: view,
  },
  ACADEMIC_AFFAIRS: {
    users: propose, grades: view, attendance: view, reports: [], materials: view, assignments: view,
    contact_books: view, class_activities: view, parent_meetings: view, facilities: view,
  },
  SUBJECT_TEACHER: {
    ...teachingLimits, contact_books: view, class_activities: [], parent_meetings: [],
  },
  HOMEROOM_TEACHER: { ...teachingLimits, reports: [], leave: ['view', 'create', 'execute'] },
  ACCOUNTANT: {
    announcements: [], reports: [], payroll: ['view', 'create', 'update'], leave: request,
  },
  LIBRARIAN: { equipment: ['view', 'create', 'update', 'execute'], leave: request },
  STUDENT: { leave: request, online_payments: [], clubs: propose },
  PARENT: { leave: request },
};

const defaultRolePermissions = (code) => {
  const entries = new Map(
    legacyPermissionsToEntries(ROLE_PERMISSIONS[code]).map(entry => [entry.resource, entry.actions]),
  );
  for (const [resource, actions] of Object.entries(overrides[code] || {})) {
    if (actions.length) entries.set(resource, actions);
    else entries.delete(resource);
  }
  return mergePermissionEntries(Array.from(entries, ([resource, actions]) => ({ resource, actions })));
};

module.exports = { defaultRolePermissions };
