const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {startDemoFixture}=require('../../../../scripts/demo-fixture');

test('comprehensive demo is coherent, scopes live API data and preserves user edits after restart',{timeout:120000},async t=>{
  const dataDir=await fs.mkdtemp(path.join(os.tmpdir(),'edumoet-demo-test-'));
  let fixture;
  t.after(async()=>{
    await fixture?.close();
    const resolved=path.resolve(dataDir);
    assert.equal(path.dirname(resolved),path.resolve(os.tmpdir()));
    assert.ok(path.basename(resolved).startsWith('edumoet-demo-test-'));
    await fs.rm(resolved,{recursive:true,force:true});
  });
  fixture=await startDemoFixture({dataDir,port:0,mongoPort:0,studentsPerClass:4});
  const {manifest,container}=fixture;
  assert.equal(manifest.collections,61);
  assert.equal(manifest.counts.course,27);assert.ok(manifest.counts['course-item']>0);
  assert.equal(manifest.counts.school,4);assert.equal(manifest.counts.cluster,2);
  assert.equal(manifest.counts.class,27);assert.equal(manifest.counts.grade,1296);
  assert.ok(manifest.checks.references>10000);assert.ok(manifest.checks.files>100);
  const origin=`http://127.0.0.1:${fixture.server.address().port}`;
  const login=async email=>{
    const r=await fetch(`${origin}/v1/api/auth/login`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'Demo@123456789!'})});
    assert.equal(r.status,200);const b=await r.json();assert.equal(b.EC,0);return b.data.access_token;
  };
  const request=async(route,token,method='GET',body)=>{
    const r=await fetch(`${origin}/v1/api${route}`,{method,headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:r.status,body:await r.json()};
  };
  const teacher=await login('gvtoan@cs1.demo.invalid'),student=await login('hs001@cs1.demo.invalid'),parent=await login('ph001@cs1.demo.invalid'),reader=await login('chixem@cs1.demo.invalid');
  const classes=await request('/classes',teacher);assert.equal(classes.status,200);assert.equal(classes.body.data.length,6);
  assert.ok(classes.body.data.every(v=>!v.name.endsWith('A3')));
  const courses=await request('/courses',student);assert.equal(courses.status,200);assert.ok(courses.body.data.length>0);
  const exams=await request('/exams',student);assert.ok(exams.body.data.length>=5);assert.ok(exams.body.data.every(v=>v.status!=='DRAFT'));
  const exam=exams.body.data.find(v=>v.title.includes('01 - Đang mở'));
  const started=await request(`/exams/${exam._id}/attempts`,student,'POST',{});assert.equal(started.status,201);
  const fees=await request('/fees',student);assert.equal(fees.status,200);assert.equal(fees.body.data.length,4);
  assert.deepEqual(new Set(fees.body.data.map(v=>v.status)),new Set(['UNPAID','PARTIAL','PAID','OVERDUE']));
  const children=await request('/auth/me',parent);assert.equal(children.body.data.parentOf.length,2);
  const denied=await request('/exams',reader,'POST',{title:'Denied'});assert.equal(denied.status,403);
  const actor=await container.models.user.findOne({email:'giaovu@cs1.demo.invalid'});
  const target=await container.models.user.findOne({email:'hs001@cs1.demo.invalid'});
  const snapshot=await container.services['transcript-history'].currentCertificate(actor,target._id,'docx');
  assert.ok(snapshot.snapshot._id);
  const asset=await container.models['file-asset'].findOne({schoolId:actor.schoolId,purpose:'MATERIAL'});
  const download=await fetch(`${origin}/v1/api/files/${asset._id}/download`,{headers:{Authorization:`Bearer ${teacher}`}});
  assert.equal(download.status,200);const bytes=Buffer.from(await download.arrayBuffer());assert.equal(bytes.subarray(0,4).toString(),'%PDF');
  await container.models.user.updateOne({_id:target._id},{$set:{bio:'persist-demo-edit'}});
  const databasePort=Number(new URL(fixture.uri).port),originalId=String(target._id);
  await fixture.close();fixture=undefined;
  fixture=await startDemoFixture({dataDir,port:0,mongoPort:databasePort,studentsPerClass:4});
  const saved=await fixture.container.models.user.findOne({email:'hs001@cs1.demo.invalid'});
  assert.equal(saved.bio,'persist-demo-edit');assert.equal(String(saved._id),originalId);
  assert.equal(await fixture.container.models.class.countDocuments(),27);
  const exportData=JSON.parse(await fs.readFile(path.join(dataDir,'exports/manifest.json'),'utf8'));
  assert.equal(exportData.totalDocuments,manifest.totalDocuments);
});

test('demo refuses production execution before opening a database',async()=>{
  const previous=process.env.NODE_ENV;process.env.NODE_ENV='production';
  try{await assert.rejects(startDemoFixture(),/must not run in production/);}finally{if(previous===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=previous;}
});
