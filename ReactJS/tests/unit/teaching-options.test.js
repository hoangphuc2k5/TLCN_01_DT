import { test } from 'node:test';
import assert from 'node:assert/strict';
import { teachingOptions } from '../../src/utils/teaching-options.js';

const classes = [{ _id: 'a', name: '12A1' }, { _id: 'b', name: '12A2' }, { _id: 'home', name: '12A3' }];
const subjects = [{ _id: 'lit' }, { _id: 'math' }, { _id: 'chem' }];
const years = [{ _id: 'current' }, { _id: 'old' }];
const assignments = [
  { teacherId: 'teacher', classId: { _id: 'a' }, subjectId: { _id: 'lit' }, academicYearId: { _id: 'current' } },
  { teacherId: { _id: 'teacher' }, classId: 'b', subjectId: 'math', academicYearId: 'current' },
  { teacherId: 'teacher', classId: 'a', subjectId: 'chem', academicYearId: 'old' },
  { teacherId: 'other', classId: 'home', subjectId: 'chem', academicYearId: 'current' },
];
const options = input => teachingOptions({ user: { _id: 'teacher', role: 'SUBJECT_TEACHER' }, assignments, classes, subjects, years, ...input });
const ids = values => values.map(item => item._id);

const course = {
  classId: 'a', className: '12A1', subjectId: 'lit', subjectName: 'Ngữ văn',
  academicYearId: 'current', academicYearName: '2026-2027',
};

test('locked course choices do not depend on the general selector lists', () => {
  const result = options({ course, classes: [], subjects: [], years: [] });
  assert.equal(result.courseDenied, false);
  assert.deepEqual(result.classes, [{ _id: 'a', name: '12A1' }]);
  assert.deepEqual(result.subjects, [{ _id: 'lit', name: 'Ngữ văn' }]);
  assert.deepEqual(result.years, [{ _id: 'current', name: '2026-2027' }]);
});

test('a locked course requires one assignment matching the teacher, class, subject and year', () => {
  assert.equal(options({ course, assignments: [] }).courseDenied, true);
  assert.equal(options({ course: { ...course, subjectId: 'math' } }).courseDenied, true);
  assert.equal(options({ course: { ...course, academicYearId: 'old' } }).courseDenied, true);
  assert.equal(options({ course, user: { _id: 'other', role: 'HOMEROOM_TEACHER' } }).courseDenied, true);
  assert.equal(options({ course, assignments: [], user: { role: 'SCHOOL_ADMIN' } }).courseDenied, false);
});

test('teacher subject choices follow the exact class and academic year combination', () => {
  const result = options({ classId: 'a', academicYearId: 'current' });
  assert.deepEqual(ids(result.subjects), ['lit']);
  assert.deepEqual(ids(options({ classId: 'b', academicYearId: 'current' }).subjects), ['math']);
  assert.deepEqual(ids(options({ classId: 'a', academicYearId: 'old' }).subjects), ['chem']);
  assert.deepEqual(ids(options({ academicYearId: 'old' }).classes), ['a']);
  assert.deepEqual(ids(options({ classId: 'b', academicYearId: 'current' }).years), ['current', 'old']);
});

test('homeroom status does not grant write choices for another teacher or unassigned subject', () => {
  const result = options({ user: { _id: 'teacher', role: 'HOMEROOM_TEACHER' }, classId: 'home', academicYearId: 'current' });
  assert.deepEqual(result.subjects, []);
  assert.deepEqual(ids(result.classes), ['a', 'b']);
});

test('missing assignments and failed lookups offer no teacher write choices', () => {
  const result = options({ assignments: [] });
  assert.deepEqual(result.classes, []); assert.deepEqual(result.subjects, []); assert.deepEqual(result.years, []);
});

test('administrative users retain existing choices even without teaching assignments', () => {
  for (const role of ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACADEMIC_AFFAIRS']) {
    const result = options({ user: { _id: 'admin', role }, assignments: [] });
    assert.deepEqual(result.classes, classes); assert.deepEqual(result.subjects, subjects); assert.deepEqual(result.years, years);
  }
});
