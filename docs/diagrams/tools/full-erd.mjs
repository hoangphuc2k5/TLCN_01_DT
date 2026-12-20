import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(root, '../..');
const runtime = process.env.DIAGRAM_RUNTIME_PACKAGES;
if (!runtime) throw new Error('Set DIAGRAM_RUNTIME_PACKAGES to a directory containing sharp.');
const sharp = require(require.resolve('sharp', { paths: [runtime] }));
const escape = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const output = path.join(root, 'export');
const source = path.join(root, 'source');
await fs.mkdir(output, { recursive: true });
const models = [];
const groups = [
  { name: '1. Đa tenant và người dùng', color: '#dbeafe', names: ['Cluster','School','Role','User'] },
  { name: '2. Xác thực, quản trị và vận hành', color: '#e2e8f0', names: ['AuthAttempt','PhoneLoginChallenge','AuditLog','Job','SharedTemplate','TemplateDeployment','SupportTicket'] },
  { name: '3. Học vụ, tuyển sinh và hồ sơ', color: '#dcfce7', names: ['AcademicYear','Class','Subject','TeacherAssignment','Timetable','AdmissionApplication','SchoolTransfer','StudentDocument','TranscriptSnapshot'] },
  { name: '4. Dạy học, bài tập và thi', color: '#fef3c7', names: ['Attendance','Grade','ConductRecord','RewardDisciplineRecord','LessonPlan','LearningMaterial','MaterialDownload','Exam','ExamAttempt','Homework','HomeworkSubmission','RetakeRequest'] },
  { name: '5. Giao tiếp, gia đình và lịch', color: '#ede9fe', names: ['Announcement','Notification','Message','ContactBookEntry','ClassActivity','ParentMeeting','ParentMeetingResponse','TeacherAppointment','LeaveRequest','CalendarEvent','SatisfactionSurvey'] },
  { name: '6. Tài chính và thanh toán', color: '#ffedd5', names: ['FeeInvoice','Payment','OnlinePayment','SchoolPaymentSettings','PayrollRecord','Subscription','SubscriptionInvoice'] },
  { name: '7. Tài nguyên, thư viện và hoạt động', color: '#cffafe', names: ['FileAsset','LibraryBook','BookLoan','EquipmentAsset','EquipmentMaintenance','FacilityRequest','Club','ClubRegistration'] },
];
async function scan(directory) {
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) await scan(filename);
    else if (filename.endsWith('.model.js')) {
      const model = require(filename);
      const indexes = model.schema.indexes().map(([keys, options]) => ({ keys, options }));
      const uniquePaths = new Set(indexes.filter(i => i.options.unique && Object.keys(i.keys).length === 1).map(i => Object.keys(i.keys)[0]));
      const fields = [];
      const walk = (schema, prefix = '', withinArray = false) => {
        for (const [local, field] of Object.entries(schema.paths)) {
          const fieldPath = prefix + local;
          const isArray = field.instance === 'Array';
          const child = field.$embeddedSchemaType || field.caster;
          const ref = field.options.ref || child?.options?.ref;
          const required = typeof field.options.required === 'function' ? 'conditional' : Boolean(Array.isArray(field.options.required) ? field.options.required[0] : field.options.required);
          const type = field.schema ? (isArray ? 'Embedded[]' : 'Embedded') : (isArray ? `${child?.instance || 'Mixed'}[]` : field.instance);
          fields.push({ path: fieldPath, type, required, unique: uniquePaths.has(fieldPath),
            ref: typeof ref === 'string' ? ref : null, array: isArray || withinArray,
            enum: field.enumValues || child?.enumValues || [], embedded: Boolean(field.schema),
            min: field.options.min, max: field.options.max, select: field.options.select });
          if (field.schema) walk(field.schema, fieldPath + (isArray ? '[].' : '.'), withinArray || isArray);
        }
      };
      walk(model.schema);
      fields.sort((a,b)=>a.path==='_id'?-1:b.path==='_id'?1:0);
      const group = groups.findIndex(g => g.names.includes(model.modelName));
      if (group < 0) throw new Error(`Assign a domain to ${model.modelName}`);
      models.push({ name: model.modelName, collection: model.collection.name, source: path.relative(repo, filename).replaceAll('\\','/'), group, fields, indexes });
    }
  }
}
await scan(path.join(repo, 'ExpressJS/src/models'));
models.sort((a,b) => a.group - b.group || groups[a.group].names.indexOf(a.name) - groups[b.group].names.indexOf(b.name));
const byName = new Map(models.map(m => [m.name, m]));
const relations = [];
for (const model of models) for (const field of model.fields) {
  if (!field.ref) continue;
  if (!byName.has(field.ref)) throw new Error(`Unknown ref ${model.name}.${field.path}: ${field.ref}`);
  relations.push({ from: model.name, field: field.path, to: field.ref, target: '_id', declared: true,
    required: field.required, array: field.array, unique: field.unique });
}
// These associations are supported by the implementation but are not Mongoose ref declarations.
const logical = [
  ['User','role','Role','code'],
  ['User','classHistory[].fromClassId','Class','_id'],
  ['User','classHistory[].toClassId','Class','_id'],
  ['User','classHistory[].academicYearId','AcademicYear','_id'],
  ['User','classHistory[].changedBy','User','_id'],
  ['Grade','transferHistory[].classId','Class','_id'],
  ['ExamAttempt','answers[].questionId','Exam','questions[]._id'],
  ['ExamAttempt','questionOrder','Exam','questions[]._id'],
  ['Job','resourceId','Notification','_id','kind = NOTIFICATION_EMAIL'],
  ['Job','resourceId','FileAsset','_id','kind = FILE_DELETE'],
];
for (const [from, field, to, target, condition] of logical) {
  const actual = byName.get(from)?.fields.find(f => f.path === field);
  if (!actual || !byName.get(to)?.fields.some(f => f.path === target)) throw new Error(`Missing logical association ${from}.${field}`);
  relations.push({ from, field, to, target, declared: false, condition, required: condition?'conditional':actual.required, array: actual.array, unique: actual.unique });
}
relations.forEach((r,i) => { r.id = `relation_${String(i+1).padStart(3,'0')}`; });

const { buildScene } = await import('./erd-scene.mjs');
const fullScene = buildScene(models, relations, groups);
const { width, height, svg, headerH, rowH } = fullScene;
for (const pos of fullScene.models) Object.assign(byName.get(pos.name), pos);
fullScene.relations.forEach((relation,i)=>Object.assign(relations[i],relation));
const compactScene = buildScene(structuredClone(models), structuredClone(relations), groups, { compact: true });
const countFields=models.reduce((n,m)=>n+m.fields.length,0),countRefs=relations.filter(r=>r.declared).length;
const fieldFlags=f=>[f.path==='_id'?'PK':'',f.unique?'U':'',f.required===true?'R':f.required==='conditional'?'C':'',f.ref?'REF':'',f.enum.length?'E':''].filter(Boolean).join(' ');
await fs.writeFile(path.join(output,'16-erd-overview.svg'),compactScene.svg);
await sharp(Buffer.from(compactScene.svg),{limitInputPixels:false}).resize({width:2600}).png({compressionLevel:3}).toFile(path.join(output,'16-erd-overview.png'));
await fs.writeFile(path.join(output,'16-erd-full.svg'),svg);
await sharp(Buffer.from(svg), { limitInputPixels: false }).resize({ width: 6000 }).png({ compressionLevel: 3 }).toFile(path.join(output,'16-erd-full.png'));
await sharp(Buffer.from(svg), { limitInputPixels: false }).resize({ width: 1600 }).png().toFile(path.join(output,'16-erd-full-preview.png'));

// An uncompressed, local draw.io file keeps each collection and relation editable.
const htmlTable = m => `<table style="width:100%;border-collapse:collapse;font-family:Arial;font-size:12px"><tr style="height:${headerH}px;background:${groups[m.group].color}"><th colspan="3" style="text-align:left;padding:5px">${m.name}<br/><small>${m.collection}</small></th></tr>${m.fields.map(f=>`<tr style="height:${rowH}px;border-top:1px solid #d5dce4"><td style="padding-left:6px">${escape(f.path)}</td><td>${escape(f.type)}</td><td>${fieldFlags(f)}</td></tr>`).join('')}</table>`;
const drawNodes = models.map(m=>`<mxCell id="entity_${m.name}" value="${escape(htmlTable(m))}" style="rounded=0;whiteSpace=wrap;html=1;overflow=hidden;spacing=0;align=left;verticalAlign=top;fillColor=#ffffff;strokeColor=#334155;" vertex="1" parent="1"><mxGeometry x="${m.x}" y="${m.y}" width="${m.width}" height="${m.height}" as="geometry"/></mxCell>`).join('');
const drawEdges = relations.map(r=>{const a=byName.get(r.from),b=byName.get(r.to);const p=r.points[0],q=r.points.at(-1);return `<mxCell id="${r.id}" value="${escape(r.condition || '')}" source="entity_${r.from}" target="entity_${r.to}" style="html=1;rounded=0;exitX=${r.sourceSide==='right'?1:0};exitY=${(p.y-a.y)/a.height};entryX=${r.targetSide==='right'?1:0};entryY=${(q.y-b.y)/b.height};startArrow=${r.unique&&!r.array?'ERzeroToOne':'ERzeroToMany'};endArrow=${r.array?'ERzeroToMany':(r.required===true?'ERone':'ERzeroToOne')};strokeColor=${r.declared?'#72869c':'#b7791f'};dashed=${r.declared?0:1};" edge="1" parent="1"><mxGeometry relative="1" as="geometry"><Array as="points">${r.points.slice(1,-1).map(p=>`<mxPoint x="${p.x}" y="${p.y}"/>`).join('')}</Array></mxGeometry></mxCell>`;}).join('');
await fs.writeFile(path.join(source,'16-erd-full.drawio'),`<mxfile host="app.diagrams.net"><diagram id="edumoet-full-erd" name="ERD toàn bộ 58 collection"><mxGraphModel dx="1200" dy="800" grid="1" page="1" pageWidth="${width}" pageHeight="${height}"><root><mxCell id="0"/><mxCell id="1" parent="0"/>${drawEdges}${drawNodes}</root></mxGraphModel></diagram></mxfile>`);
const unresolved = models.flatMap(m=>m.fields.filter(f=>f.type.includes('ObjectId')&&!f.ref&&!f.path.endsWith('_id')&&!logical.some(l=>l[0]===m.name&&l[1]===f.path)).map(f=>`${m.name}.${f.path}`));
const data = { baseline:'388194a', date:'2026-12-14', collectionCount:models.length, fieldCount:countFields, declaredRelationCount:countRefs, logicalRelationCount:logical.length, width,height, models,relations,unresolvedObjectIds:unresolved, domains:fullScene.domains, routeFallbacks:fullScene.routeFallbacks, overview:{width:compactScene.width,height:compactScene.height,models:compactScene.models,domains:compactScene.domains,pairs:compactScene.relations.map(r=>({id:r.id,from:r.from,to:r.to,members:r.members})),routeFallbacks:compactScene.routeFallbacks} };
await fs.writeFile(path.join(source,'16-erd-full.schema.json'),JSON.stringify(data,null,2)+'\n');
const template = await fs.readFile(path.join(root,'tools/full-erd-viewer.html'),'utf8');
await fs.writeFile(path.join(root,'full-erd.html'),template.replace('<!--OVERVIEW_SVG-->',compactScene.svg).replace('<!--FULL_SVG-->',svg).replace('/*FULL_DATA*/',JSON.stringify(data).replaceAll('<','\\u003c')));
console.log(JSON.stringify({collections:models.length,fields:countFields,declaredRefs:countRefs,logicalRefs:logical.length,width,height,routeFallbacks:fullScene.routeFallbacks,overviewPairs:compactScene.relations.length,overviewFallbacks:compactScene.routeFallbacks,unresolvedObjectIds:unresolved},null,2));
