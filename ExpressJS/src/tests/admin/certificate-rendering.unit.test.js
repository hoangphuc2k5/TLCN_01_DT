const { test } = require('node:test');
const assert = require('node:assert/strict');
const JSZip = require('jszip');
const Certificate = require('../../services/admin/certificate.service');

const service = new Certificate({ persistence: {}, services: { 'data-scope': {} } });
const empty = () => ({ school: {}, student: { name: 'Nguyễn Văn A' }, classHistory: [], grades: [], conduct: [], records: [], generatedAt: '2026-12-20' });
const populated = () => ({
  school: { name: 'Trường kiểm thử', code: 'COV', address: 'Địa chỉ', phone: '123' },
  student: { name: 'Nguyễn Văn A', code: 'ST-01', dateOfBirth: '2008-01-01', gender: 'MALE', classId: { name: '10A', gradeLevel: 10, academicYearId: { name: '2026-2027' } } },
  classHistory: [{ fromClassName: '9A', toClassName: '10A', academicYearName: '2026-2027', semester: 1, reason: 'Chuyển lớp' }],
  grades: [{ year: '2026-2027', semester: 1, className: '10A', subject: 'Toán học', scores: [{ type: 'ORAL', score: 9, weight: 1, note: 'Tiến bộ' }], average: 9, classification: 'Giỏi', transferHistory: [{ className: '9A', average: 8, scores: [{ type: 'ORAL', score: 8, weight: 1 }] }] }],
  conduct: [{ year: '2026-2027', semester: 1, className: '10A', rating: 'TOT', comment: 'Tích cực' }],
  records: [{ year: '2026-2027', awardedAt: '2026-12-01', type: 'REWARD', title: 'Học sinh xuất sắc', description: 'Thành tích học tập', points: 5 }],
  generatedAt: '2026-12-20',
});

test('text rendering preserves student identity, grades, conduct, awards and explicit empty states', () => {
  const missing = service.linesFor(empty()).join('\n');
  for (const value of ['Nguyễn Văn A', '(Chua co diem)', '(Chua co du lieu ren luyen)', '(Khong co ban ghi da duyet)', 'N/A']) assert.ok(missing.includes(value), value);
  const complete = service.linesFor(populated()).join('\n');
  for (const value of ['Trường kiểm thử (COV)', 'Toán học', 'ORAL: 9 (x1) - Tiến bộ', 'Tích cực', 'Học sinh xuất sắc - Thành tích học tập']) assert.ok(complete.includes(value), value);
});

test('populated PDF and DOCX include transfer history and remain valid files', async () => {
  const transcript = populated();
  const result = await service.renderCertificate(transcript, 'docx');
  const zip = await JSZip.loadAsync(result.buffer);
  const xml = await zip.file('word/document.xml').async('string');
  for (const value of ['Nguyễn Văn A', '9A', 'Chuyển lớp', 'Bản sao điểm trước chuyển lớp', 'Tiến bộ', 'Tích cực', 'Học sinh xuất sắc']) assert.ok(xml.includes(value), value);
  assert.equal(result.extension, 'docx');
  const pdf = await service.renderCertificate(transcript, 'pdf');
  assert.equal(pdf.buffer.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdf.buffer.length > 5000);
  assert.equal(pdf.mimeType, 'application/pdf');
  assert.equal((await service.renderCertificate(empty(), 'doc')).extension, 'docx');
  assert.equal((await service.renderCertificate(empty(), 'pdf')).buffer.subarray(0, 5).toString(), '%PDF-');
  await assert.rejects(() => service.renderCertificate(transcript, 'txt'), error => error.statusCode === 400);
});
