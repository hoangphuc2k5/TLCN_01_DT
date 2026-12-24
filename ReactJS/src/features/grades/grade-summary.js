export function summarizeGradeAverages(values) {
  const scores = values.filter(Number.isFinite);
  if (!scores.length) return { average: null, classification: null };

  const average = Number((scores.reduce((sum, score) => sum + score, 0) / scores.length).toFixed(2));
  const minimum = Math.min(...scores);
  let classification = 'YẾU';
  if (average >= 8 && minimum >= 6.5) classification = 'GIỎI';
  else if (average >= 6.5 && minimum >= 5) classification = 'KHÁ';
  else if (average >= 5 && minimum >= 3.5) classification = 'TRUNG BÌNH';
  return { average, classification };
}

export function groupStudentSemesters(grades, conductRecords, years, { academicYearId, semester } = {}) {
  const yearMetadata = new Map(years.map(year => [String(year._id), year]));
  const grouped = new Map();

  const getPeriod = record => {
    const yearRef = record.academicYearId;
    const yearId = String(yearRef?._id ?? yearRef ?? '');
    const term = Number(record.semester);
    if (!yearId || ![1, 2].includes(term)) return null;
    if ((academicYearId && yearId !== String(academicYearId)) || (semester && term !== Number(semester))) return null;

    if (!grouped.has(yearId)) {
      const year = yearMetadata.get(yearId);
      grouped.set(yearId, { id: yearId, name: year?.name, startDate: year?.startDate, semesters: new Map() });
    }
    const year = grouped.get(yearId);
    year.name ||= yearRef?.name;
    if (!year.semesters.has(term)) year.semesters.set(term, { semester: term, grades: [], conduct: null });
    return year.semesters.get(term);
  };

  for (const grade of grades) getPeriod(grade)?.grades.push(grade);
  for (const record of conductRecords) {
    const period = getPeriod(record);
    if (period) period.conduct ||= record;
  }

  return [...grouped.values()]
    .sort((a, b) => (b.startDate || b.name || '').localeCompare(a.startDate || a.name || ''))
    .map(year => ({
      id: year.id,
      name: year.name || 'Chưa rõ năm học',
      semesters: [...year.semesters.values()].sort((a, b) => a.semester - b.semester),
    }));
}
