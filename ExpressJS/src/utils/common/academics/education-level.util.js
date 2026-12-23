const EDUCATION_LEVELS = Object.freeze(['PRIMARY', 'SECONDARY', 'HIGH']);
const GRADE_RANGES = Object.freeze({
  PRIMARY: [1, 5],
  SECONDARY: [6, 9],
  HIGH: [10, 12],
});

function educationLevelForGrade(grade) {
  const number = typeof grade === 'string' && /^\d+$/.test(grade) ? Number(grade) : grade;
  if (!Number.isInteger(number)) return null;
  return EDUCATION_LEVELS.find(level => {
    const [min, max] = GRADE_RANGES[level];
    return number >= min && number <= max;
  }) ?? null;
}

function normalizeEducationLevels(levels) {
  if (!Array.isArray(levels) || !levels.length || new Set(levels).size !== levels.length) return null;
  const sorted = EDUCATION_LEVELS.filter(level => levels.includes(level));
  if (sorted.length !== levels.length) return null;
  const start = EDUCATION_LEVELS.indexOf(sorted[0]);
  return sorted.every((level, index) => level === EDUCATION_LEVELS[start + index]) ? sorted : null;
}

function getSchoolEducationLevels(school) {
  if (!school) return [];
  if (Array.isArray(school.educationLevels)) return [...school.educationLevels];
  if (EDUCATION_LEVELS.includes(school.schoolType)) return [school.schoolType];
  return school.schoolType === 'PRESCHOOL' ? [] : [...EDUCATION_LEVELS];
}

function gradesForEducationLevels(levels) {
  return Array.from({ length: 12 }, (_, index) => index + 1)
    .filter(grade => levels.includes(educationLevelForGrade(grade)));
}

module.exports = {
  EDUCATION_LEVELS,
  educationLevelForGrade,
  normalizeEducationLevels,
  getSchoolEducationLevels,
  gradesForEducationLevels,
};
