const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { Types } = require('mongoose');
const FileStorage = require('../../../services/common/files/file-storage.service');
const FileService = require('../../../services/common/files/file.service');
const f = require('../fixtures/business-fixture')();
let root;
const previous = {};
before(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'edumoet-coverage-files-'));
  for (const name of ['FILE_LOCAL_ROOT', 'FILE_STORAGE_DRIVER']) previous[name] = process.env[name];
  process.env.FILE_LOCAL_ROOT = root;
  process.env.FILE_STORAGE_DRIVER = 'local';
});
after(async () => {
  for (const [name, value] of Object.entries(previous)) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
  assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
  assert.ok(path.basename(root).startsWith('edumoet-coverage-files-'));
  await fs.rm(root, { recursive: true, force: true });
});
const file = () => ({ originalname: 'answer.txt', mimetype: 'text/plain', buffer: Buffer.from('A reasoned homework answer') });
const rejects = (operation, status) => assert.rejects(operation, error => error.statusCode === status);

test('recovery previews unfinished files without writes and applies durable removal with quota release', async () => {
  const s = f.services.file;
  const first = await s.uploadMaterial(f.admin, { title: 'First material' }, file());
  const second = await s.uploadMaterial(f.admin, { title: 'Second material' }, file());
  await f.models['file-asset'].updateOne({ _id: first.fileAssetId }, { status: 'UPLOADING' });
  await f.models['file-asset'].updateOne({ _id: second.fileAssetId }, { status: 'DELETING' });
  const preview = await s.recoverUnfinished();
  assert.equal(preview.length, 2);
  assert.equal(await f.models['file-asset'].countDocuments(), 2);
  assert.equal((await s.usage(f.admin)).usedBytes, file().buffer.length * 2);
  const applied = await s.recoverUnfinished({ apply: true });
  assert.deepEqual(new Set(applied.map(row => String(row._id))), new Set(preview.map(row => String(row._id))));
  assert.equal(await f.models['file-asset'].countDocuments(), 0);
  assert.equal(await f.models['learning-material'].countDocuments(), 0);
  assert.equal((await s.usage(f.admin)).usedBytes, 0);
  assert.deepEqual(await s.recoverUnfinished({ apply: true }), []);
});

test('homework attachment reads enforce ownership/readiness and deletion preserves the final file submission', async () => {
  const s = f.services.file;
  const homework = await f.models.homework.create({ schoolId: f.school._id, classId: f.cls._id, subjectId: f.subject._id, academicYearId: f.year._id, teacherId: f.teacher._id, title: 'Coverage homework', dueAt: '2099-01-01', status: 'PUBLISHED' });
  const submission = await f.models['homework-submission'].create({ homeworkId: homework._id, schoolId: f.school._id, studentId: f.student._id, answerText: 'Text solution', status: 'SUBMITTED' });
  const uploaded = await s.uploadHomeworkAttachment(f.student, homework._id, file());
  const asset = await s.accessibleHomeworkAttachment(f.student, uploaded._id);
  assert.equal(asset.originalName, 'answer.txt');
  const chunks = [];
  for await (const chunk of await s.download(asset)) chunks.push(chunk);
  assert.deepEqual(Buffer.concat(chunks), file().buffer);
  await rejects(() => s.accessibleHomeworkAttachment(f.peer, uploaded._id), 404);
  await rejects(() => s.accessibleHomeworkAttachment(f.student, new Types.ObjectId()), 404);
  await f.models['file-asset'].updateOne({ _id: uploaded._id }, { status: 'UPLOADING' });
  await rejects(() => s.accessibleHomeworkAttachment(f.student, uploaded._id), 409);
  await f.models['file-asset'].updateOne({ _id: uploaded._id }, { status: 'READY' });
  await rejects(() => s.deleteHomeworkAttachment(f.teacher, uploaded._id), 403);
  await f.models['homework-submission'].updateOne({ _id: submission._id }, { answerText: '' });
  await rejects(() => s.deleteHomeworkAttachment(f.student, uploaded._id), 409);
  const second = await s.uploadHomeworkAttachment(f.student, homework._id, file());
  assert.equal(String((await s.deleteHomeworkAttachment(f.student, uploaded._id)).id), String(uploaded._id));
  const stored = await f.models['homework-submission'].findById(submission._id);
  assert.deepEqual(stored.attachmentIds.map(String), [String(second._id)]);
  assert.equal(await f.models['file-asset'].findById(uploaded._id), null);
  await f.models['homework-submission'].updateOne({ _id: submission._id }, { status: 'GRADED' });
  await rejects(() => s.deleteHomeworkAttachment(f.student, second._id), 409);
  await f.models['homework-submission'].deleteOne({ _id: submission._id });
  await rejects(() => s.accessibleHomeworkAttachment(f.student, second._id), 404);
});

test('student document type filters and personal requests intersect instead of widening access', async () => {
  const s = f.services.file;
  await s.uploadStudentDocument(f.admin, { studentId: f.student._id, title: 'Health note', documentType: 'HEALTH' }, file());
  await s.uploadStudentDocument(f.admin, { studentId: f.student._id, title: 'Identity', documentType: 'IDENTITY' }, file());
  assert.equal((await s.listStudentDocuments(f.parent, { documentType: 'health' })).length, 1);
  assert.equal((await s.listStudentDocuments(f.parent, { studentId: f.student._id })).length, 2);
  assert.equal((await s.listStudentDocuments(f.parent, { studentId: f.peer._id })).length, 0);
});

test('S3 adapter can be selected and reused without making a network request', () => {
  const storage = new FileStorage({});
  const adapter = storage.adapter('s3');
  assert.equal(storage.adapter('s3'), adapter);
  assert.equal(typeof adapter.put, 'function');
  assert.equal(typeof adapter.read, 'function');
  assert.equal(typeof adapter.remove, 'function');
});

test('failed student-document and homework writes remove metadata and release reserved storage', async () => {
  const services = Object.create(f.services);
  const storage = f.services['file-storage'];
  services['file-storage'] = { adapter: driver => ({ ...storage.adapter(driver), put: async () => { throw new Error('storage unavailable'); } }) };
  const failing = new FileService({ persistence: f.repositories.file, services });
  await rejects(() => failing.uploadStudentDocument(f.admin, { studentId: f.student._id, title: 'Failed document', documentType: 'HEALTH' }, file()), 503);
  assert.equal(await f.models['student-document'].countDocuments(), 0);
  assert.equal(await f.models['file-asset'].countDocuments(), 0);
  const homework = await f.models.homework.create({ schoolId: f.school._id, classId: f.cls._id, subjectId: f.subject._id, academicYearId: f.year._id, teacherId: f.teacher._id, title: 'Upload failure', dueAt: '2099-01-01', status: 'PUBLISHED' });
  const submission = await f.models['homework-submission'].create({ schoolId: f.school._id, studentId: f.student._id, homeworkId: homework._id, status: 'UPLOADING', submissionMode: 'FILE' });
  await rejects(() => failing.uploadHomeworkAttachment(f.student, homework._id, file()), 503);
  assert.deepEqual((await f.models['homework-submission'].findById(submission._id)).attachmentIds, []);
  assert.equal(await f.models['file-asset'].countDocuments(), 0);
  assert.equal((await f.services.file.usage(f.admin)).usedBytes, 0);
});
