export const EDUCATION_LEVELS = [
  { value: 'PRIMARY', label: 'Tiểu học', min: 1, max: 5 },
  { value: 'SECONDARY', label: 'THCS', min: 6, max: 9 },
  { value: 'HIGH', label: 'THPT', min: 10, max: 12 },
];

export const educationLevelLabel = value =>
  EDUCATION_LEVELS.find(level => level.value === value)?.label || '—';

export const schoolEducationLevels = school => {
  if (!school) return [];
  if (Array.isArray(school.educationLevels)) return school.educationLevels;
  if (school.schoolType === 'PRESCHOOL') return [];
  const legacy = EDUCATION_LEVELS.find(level => level.value === school.schoolType);
  return legacy ? [legacy.value] : EDUCATION_LEVELS.map(level => level.value);
};

export const gradeOptions = levels => EDUCATION_LEVELS
  .filter(level => levels.includes(level.value))
  .flatMap(({ min, max }) => Array.from({ length: max - min + 1 }, (_, index) => ({
    value: min + index,
    label: `Khối ${min + index}`,
  })));

export const canTransferToLevel = (from, to) => {
  const sourceIndex = EDUCATION_LEVELS.findIndex(level => level.value === from);
  const targetIndex = EDUCATION_LEVELS.findIndex(level => level.value === to);
  return sourceIndex >= 0 && (targetIndex === sourceIndex || targetIndex === sourceIndex + 1);
};
