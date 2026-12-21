const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { createHash } = require('node:crypto');
const { validateExamQuestions, validateExamSections, validatePublishTotal } = require('../../src/utils/common/academics/exam-question.util');

const same=(a,b)=>String(a)===String(b);
function valuesAt(value,parts) {
  if(Array.isArray(value))return value.flatMap(v=>valuesAt(v,parts));
  if(!parts.length)return value==null?[]:[value];
  return value==null?[]:valuesAt(value[parts[0]],parts.slice(1));
}
function references(schema,prefix='') {
  const result=[];
  for(const [key,p] of Object.entries(schema.paths)) {
    const path=prefix+key,ref=p.options.ref||(Array.isArray(p.options.type)?p.options.type[0]?.ref:null);
    if(ref)result.push({path,ref});
    if(p.schema)result.push(...references(p.schema,`${path}.`));
  }
  return result;
}
async function verifyDataset(container) {
  const {models:m,services:s}=container;
  const docs={},byModel={},counts={},checks={references:0,grades:0,invoices:0,files:0,exams:0,timetableSlots:0};
  for(const [key,model] of Object.entries(m)) {
    docs[key]=await model.collection.find({}).toArray();counts[key]=docs[key].length;
    assert.ok(counts[key]>0,`Missing demo collection: ${key}`);
    byModel[model.modelName]=new Set(docs[key].map(v=>String(v._id)));
  }
  for(const [key,model] of Object.entries(m))for(const {path,ref} of references(model.schema))for(const doc of docs[key])for(const value of valuesAt(doc,path.split('.'))) {
    assert.ok(byModel[ref]?.has(String(value)),`Dangling reference ${key}.${path}=${value}`);checks.references++;
  }
  const roles=new Set(docs.role.map(v=>v.code));for(const u of docs.user)assert.ok(roles.has(u.role),`Unknown role ${u.role}`);
  const classById=new Map(docs.class.map(v=>[String(v._id),v]));
  for(const user of docs.user.filter(v=>v.classId))assert.ok(same(classById.get(String(user.classId)).schoolId,user.schoolId),'User/class school mismatch');
  const strategy=s['grade-strategy'].getGradeStrategy('weighted');
  for(const grade of docs.grade){assert.equal(grade.average,strategy.calculateAverage(grade.scores));assert.equal(grade.classification,strategy.classify(grade.average));checks.grades++;}
  const paid=new Map();for(const row of docs.payment)paid.set(String(row.invoiceId),(paid.get(String(row.invoiceId))||0)+row.amount);
  for(const row of docs['fee-invoice']) {
    assert.equal(row.amount,row.lineItems.reduce((n,v)=>n+v.amount,0));assert.equal(row.paidAmount,row.lineItems.reduce((n,v)=>n+v.paidAmount,0));
    assert.equal(row.paidAmount,paid.get(String(row._id))||0);assert.ok(row.paidAmount<=row.amount);
    const expected=row.paidAmount>=row.amount?'PAID':row.dueDate<new Date()?'OVERDUE':row.paidAmount>0?'PARTIAL':'UNPAID';
    assert.equal(row.status,expected);checks.invoices++;
  }
  for(const exam of docs.exam){assert.equal(validateExamSections(exam.sections),null);assert.equal(validateExamQuestions(exam.questions,exam.sections),null);if(exam.template==='THPT_2025'&&exam.status==='PUBLISHED')assert.equal(validatePublishTotal(exam,exam.questions),null);checks.exams++;}
  for(const attempt of docs['exam-attempt']) {
    const exam=docs.exam.find(v=>same(v._id,attempt.examId));const valid=new Set(exam.questions.map(v=>String(v._id)));
    assert.ok(attempt.answers.every(v=>valid.has(String(v.questionId))));assert.ok(attempt.score>=0&&attempt.score<=attempt.maxScore);
    assert.equal(attempt.score,attempt.answers.reduce((sum,a)=>sum+a.pointsAwarded,0));
  }
  const occupied=new Set();
  for(const row of docs.timetable.filter(v=>v.status==='APPROVED'))for(const slot of row.slots) {
    for(const resource of [`teacher:${slot.teacherId}`,`room:${slot.room}`,`class:${row.classId}`]){
      const key=`${row.schoolId}:${row.academicYearId}:${slot.dayOfWeek}:${slot.period}:${resource}`;
      assert.ok(!occupied.has(key),`Timetable conflict ${key}`);occupied.add(key);
    }checks.timetableSlots++;
  }
  const storage=s['file-storage'];
  for(const asset of docs['file-asset']) {
    const bytes=await fs.readFile(storage.localPath(asset.key));assert.equal(bytes.length,asset.sizeBytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),asset.sha256);checks.files++;
  }
  for(const school of docs.school)assert.equal(school.storageUsedBytes,docs['file-asset'].filter(v=>same(v.schoolId,school._id)).reduce((sum,v)=>sum+v.sizeBytes,0));
  for(const book of docs['library-book'])assert.equal(book.available,book.quantity-docs['book-loan'].filter(v=>same(v.bookId,book._id)&&['BORROWED','OVERDUE'].includes(v.status)).length);
  return {counts,totalDocuments:Object.values(counts).reduce((a,b)=>a+b,0),collections:Object.keys(counts).length,checks};
}
module.exports={verifyDataset};
