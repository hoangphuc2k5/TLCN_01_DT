const ACTIONS = ['view', 'create', 'update', 'delete', 'execute'];

const RESOURCES = [
  { key: 'clusters', label: 'Cụm trường' },
  { key: 'schools', label: 'Trường học' },
  { key: 'users', label: 'Người dùng' },
  { key: 'roles', label: 'Vai trò / Phân quyền' },
  { key: 'classes', label: 'Lớp & cấu trúc học vụ' },
  { key: 'timetable', label: 'Thời khóa biểu' },
  { key: 'attendance', label: 'Điểm danh' },
  { key: 'grades', label: 'Điểm số' },
  { key: 'fees', label: 'Học phí' },
  { key: 'payroll', label: 'Bảng lương' },
  { key: 'online_payments', label: 'Thanh toán online' },
  { key: 'payment_settings', label: 'Cấu hình thanh toán' },
  { key: 'appointments', label: 'Hẹn với giáo viên' },
  { key: 'surveys', label: 'Khảo sát hài lòng' },
  { key: 'rewards', label: 'Khen thưởng - kỷ luật' },
  { key: 'admissions', label: 'Tuyển sinh' },
  { key: 'student_documents', label: 'Hồ sơ học sinh' },
  { key: 'announcements', label: 'Thông báo' },
  { key: 'leave', label: 'Đơn từ' },
  { key: 'exams', label: 'Thi online' },
  { key: 'materials', label: 'Học liệu' },
  { key: 'assignments', label: 'Bài tập' },
  { key: 'lesson_plans', label: 'Giáo án' },
  { key: 'contact_books', label: 'Sổ liên lạc' },
  { key: 'class_activities', label: 'Sinh hoạt lớp' },
  { key: 'parent_meetings', label: 'Họp phụ huynh' },
  { key: 'clubs', label: 'Câu lạc bộ' },
  { key: 'retakes', label: 'Thi lại / học lại' },
  { key: 'library', label: 'Thư viện' },
  { key: 'facilities', label: 'CSVC' },
  { key: 'equipment', label: 'Thiết bị và bảo trì' },
  { key: 'conduct', label: 'Hạnh kiểm' },
  { key: 'audit', label: 'Nhật ký hệ thống' },
  { key: 'support', label: 'Hỗ trợ kỹ thuật' },
  { key: 'templates', label: 'Mẫu dùng chung' },
  { key: 'subscriptions', label: 'Gói dịch vụ' },
  { key: 'reports', label: 'Báo cáo' },
  { key: 'own_data', label: 'Dữ liệu cá nhân' },
  { key: 'jobs', label: 'Tác vụ nền' },
  { key: 'monitoring', label: 'Giám sát hệ thống' },
];

/** Legacy flat permission → resource/actions */
const LEGACY_PERMISSION_MAP = {
  MANAGE_JOBS: { resource: 'jobs', actions: ['view', 'execute'] },
  VIEW_MONITORING: { resource: 'monitoring', actions: ['view'] },
  MANAGE_TENANTS: { resource: 'schools', actions: ['view', 'create', 'update', 'delete'] },
  MANAGE_CLUSTERS: { resource: 'clusters', actions: ['view', 'create', 'update', 'delete'] },
  MANAGE_USERS: { resource: 'users', actions: ['view', 'create', 'update', 'delete'] },
  MANAGE_STRUCTURE: { resource: 'classes', actions: ['view', 'create', 'update', 'delete'] },
  MANAGE_TIMETABLE: { resource: 'timetable', actions: ['view', 'create', 'update', 'delete', 'execute'] },
  TAKE_ATTENDANCE: { resource: 'attendance', actions: ['view', 'create', 'update', 'execute'] },
  ENTER_GRADES: { resource: 'grades', actions: ['view', 'create', 'update'] },
  MANAGE_FEES: { resource: 'fees', actions: ['view', 'create', 'update', 'delete', 'execute'] },
  MANAGE_PAYMENT_SETTINGS: { resource: 'payment_settings', actions: ['view', 'update'] },
  MANAGE_PAYROLL: { resource: 'payroll', actions: ['view', 'create', 'update', 'execute'] },
  PAY_ONLINE: { resource: 'online_payments', actions: ['view', 'create'] },
  MANAGE_APPOINTMENTS: { resource: 'appointments', actions: ['view', 'create', 'update', 'delete', 'execute'] },
  REQUEST_APPOINTMENTS: { resource: 'appointments', actions: ['view', 'create', 'update'] },
  SUBMIT_SURVEYS: { resource: 'surveys', actions: ['view', 'create'] },
  MANAGE_REWARDS: { resource: 'rewards', actions: ['view', 'create', 'update', 'delete', 'execute'] },
  MANAGE_ADMISSIONS: { resource: 'admissions', actions: ['view', 'create', 'update', 'delete', 'execute'] },
  MANAGE_DOCUMENTS: { resource: 'student_documents', actions: ['view', 'create', 'update', 'delete', 'execute'] },
  MANAGE_ANNOUNCEMENTS: { resource: 'announcements', actions: ['view', 'create', 'update', 'delete'] },
  MANAGE_LEAVE: { resource: 'leave', actions: ['view', 'create', 'update', 'execute'] },
  VIEW_REPORTS: { resource: 'reports', actions: ['view'] },
  VIEW_OWN_DATA: { resource: 'own_data', actions: ['view', 'update'] },
  MANAGE_SUBSCRIPTIONS: { resource: 'subscriptions', actions: ['view', 'create', 'update', 'delete', 'execute'] },
  MANAGE_EXAMS: { resource: 'exams', actions: ['view', 'create', 'update', 'delete'] },
  TAKE_EXAMS: { resource: 'exams', actions: ['view', 'execute'] },
  MANAGE_MATERIALS: { resource: 'materials', actions: ['view', 'create', 'update', 'delete'] },
  MANAGE_ASSIGNMENTS: { resource: 'assignments', actions: ['view', 'create', 'update', 'delete', 'execute'] },
  MANAGE_LESSON_PLANS: { resource: 'lesson_plans', actions: ['view', 'execute'] },
  AUTHOR_LESSON_PLANS: { resource: 'lesson_plans', actions: ['view', 'create', 'update', 'delete'] },
  SUBMIT_ASSIGNMENTS: { resource: 'assignments', actions: ['view', 'create'] },
  MANAGE_CONTACT_BOOKS: { resource: 'contact_books', actions: ['view', 'create', 'update', 'delete', 'execute'] },
  MANAGE_CLASS_ACTIVITIES: { resource: 'class_activities', actions: ['view', 'create', 'update', 'delete', 'execute'] },
  MANAGE_PARENT_MEETINGS: { resource: 'parent_meetings', actions: ['view', 'create', 'update', 'delete', 'execute'] },
  MANAGE_CLUBS: { resource: 'clubs', actions: ['view', 'create', 'update', 'delete', 'execute'] },
  MANAGE_RETAKES: { resource: 'retakes', actions: ['view', 'create', 'update', 'delete', 'execute'] },
  REGISTER_CLUBS: { resource: 'clubs', actions: ['view', 'create'] },
  REQUEST_RETAKES: { resource: 'retakes', actions: ['view', 'create'] },
  MANAGE_LIBRARY: { resource: 'library', actions: ['view', 'create', 'update', 'delete', 'execute'] },
  MANAGE_FACILITIES: { resource: 'facilities', actions: ['view', 'create', 'update', 'execute'] },
  MANAGE_EQUIPMENT: { resource: 'equipment', actions: ['view', 'create', 'update', 'execute'] },
  VIEW_AUDIT: { resource: 'audit', actions: ['view'] },
  MANAGE_SUPPORT: { resource: 'support', actions: ['view', 'create', 'update', 'execute'] },
  MANAGE_CONDUCT: { resource: 'conduct', actions: ['view', 'create', 'update'] },
  MANAGE_TEMPLATES: { resource: 'templates', actions: ['view', 'create', 'update', 'delete', 'execute'] },
  MANAGE_ROLES: { resource: 'roles', actions: ['view', 'create', 'update', 'delete'] },
};

const DEFAULT_ROLE_LEVELS = {
  SUPER_ADMIN: 0,
  CLUSTER_ADMIN: 10,
  SCHOOL_ADMIN: 20,
  ACADEMIC_AFFAIRS: 30,
  HOMEROOM_TEACHER: 40,
  SUBJECT_TEACHER: 40,
  ACCOUNTANT: 50,
  LIBRARIAN: 50,
  STUDENT: 60,
  PARENT: 60,
};

const mergePermissionEntries = (entries) => {
  const map = new Map();
  for (const entry of entries) {
    if (!entry?.resource) continue;
    const existing = map.get(entry.resource) || new Set();
    (entry.actions || []).forEach((a) => existing.add(a));
    map.set(entry.resource, existing);
  }
  return Array.from(map.entries()).map(([resource, actions]) => ({
    resource,
    actions: ACTIONS.filter((a) => actions.has(a)),
  }));
};

const legacyPermissionsToEntries = (legacyKeys = []) => {
  const entries = [];
  for (const key of legacyKeys) {
    const mapped = LEGACY_PERMISSION_MAP[key];
    if (mapped) entries.push(mapped);
  }
  // Always give roles managers roles resource when they have MANAGE_USERS at school+ level
  return mergePermissionEntries(entries);
};

const hasResourceAction = (permissionEntries, resource, action) => {
  const entry = (permissionEntries || []).find((p) => p.resource === resource);
  if (!entry) return false;
  return (entry.actions || []).includes(action);
};

const entriesSatisfyLegacy = (permissionEntries, legacyKey) => {
  const mapped = LEGACY_PERMISSION_MAP[legacyKey];
  if (!mapped) return false;
  return mapped.actions.every((action) => hasResourceAction(permissionEntries, mapped.resource, action));
};

module.exports = {
  ACTIONS,
  RESOURCES,
  LEGACY_PERMISSION_MAP,
  DEFAULT_ROLE_LEVELS,
  mergePermissionEntries,
  legacyPermissionsToEntries,
  hasResourceAction,
  entriesSatisfyLegacy,
};
