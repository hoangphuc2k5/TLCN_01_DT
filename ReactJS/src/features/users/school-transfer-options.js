import { ROLES } from '../../constants/roles.js';
import { can, sameId } from '../../utils/permissions.js';
import { canTransferToLevel, EDUCATION_LEVELS, schoolEducationLevels } from '../../utils/education-levels.js';

export const MAX_TRANSFER_BATCH = 100;

export const TRANSFER_STATUSES = [
  { value: 'PENDING', label: 'Chờ tiếp nhận', color: 'gold' },
  { value: 'IN_REVIEW', label: 'Đang xử lý', color: 'processing' },
  { value: 'APPROVED', label: 'Chờ tiếp nhận', color: 'gold' },
  { value: 'ACCEPTED', label: 'Đã tiếp nhận', color: 'success' },
  { value: 'REJECTED', label: 'Đã từ chối', color: 'error' },
  { value: 'CANCELLED', label: 'Đã hủy', color: 'default' },
];

export const transferStatus = (row) => row.status === 'PENDING' && !row.sentAt
  ? { label: 'Chờ trường đi duyệt', color: 'default' }
  : TRANSFER_STATUSES.find(status => status.value === row.status) || { label: row.status };

export const idOf = value => value?._id || value;
export const sourceEducationLevel = row => row.fromEducationLevel
  || EDUCATION_LEVELS.find(level => row.gradeLevel >= level.min && row.gradeLevel <= level.max)?.value;
export const targetEducationLevel = row => row.toEducationLevel || sourceEducationLevel(row);

export const acceptanceEducationLevels = records => {
  const destination = records[0]?.toSchoolId;
  if (!destination || !records.every(record => sameId(record.toSchoolId, destination))) return [];
  const allowed = schoolEducationLevels(destination);
  return allowed.filter(level => records.every(record => canTransferToLevel(sourceEducationLevel(record), level)));
};

export const managesTransferSchool = (user, school) => {
  if (!user || !school) return false;
  if (user.role === ROLES.SUPER_ADMIN) return true;
  if (user.role === ROLES.CLUSTER_ADMIN) return sameId(user.clusterId, school.clusterId);
  return user.role === ROLES.SCHOOL_ADMIN && sameId(user.schoolId, school);
};

export const transferActions = (user, row) => {
  if (!can(user, 'users', 'update')) return [];
  const sending = managesTransferSchool(user, row.fromSchoolId);
  const receiving = user?.role === ROLES.SCHOOL_ADMIN && managesTransferSchool(user, row.toSchoolId);
  if (row.status === 'ACCEPTED') return receiving && !row.toClassId && !row.placementClosedAt ? ['assign'] : [];
  if (!row.open) return [];
  const legacy = row.status === 'PENDING' && !row.sentAt;
  if (legacy && sending) return ['approve', 'cancel'];
  const pending = ['PENDING', 'APPROVED', 'IN_REVIEW'].includes(row.status) && !legacy;
  const actions = [];
  if (receiving && pending) {
    if (row.status === 'PENDING') actions.push('start');
    actions.push('accept', 'reject');
  }
  if (sending) actions.push('cancel');
  return actions;
};

export const destinationOptions = (schools, selectedStudents) => {
  if (!selectedStudents.length) return [];
  return schools.flatMap(school => {
    const levels = schoolEducationLevels(school).filter(level => selectedStudents.some(student =>
      !sameId(student.schoolId, school) && canTransferToLevel(student.educationLevel, level)));
    return levels.length ? [{ ...school, levels }] : [];
  });
};
