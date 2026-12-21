const bcrypt = require('bcrypt');
const { ROLE_LABELS } = require('../../src/config/constants/roles.config');
const { defaultRolePermissions } = require('../../src/config/constants/default-role-permissions.config');
const { DEFAULT_ROLE_LEVELS } = require('../../src/config/constants/permission-catalog.config');

async function seedCore(ctx) {
  const { models: m, services: s, date, create, insert, account, studentsPerClass } = ctx;
  await insert('role', Object.keys(ROLE_LABELS).map(code => ({ code, name: ROLE_LABELS[code], level: DEFAULT_ROLE_LEVELS[code], isSystem: true, permissions: defaultRolePermissions(code) })));
  await insert('role', [
    { code: 'DEMO_READ_ONLY', name: 'DEMO Chỉ xem', level: 35, permissions: ['classes','grades','attendance','fees','exams','materials','library','conduct','support'].map(resource => ({ resource, actions: ['view'] })) },
    { code: 'DEMO_MATERIAL_CREATOR', name: 'DEMO Chỉ tạo học liệu', level: 35, permissions: [{resource:'materials',actions:['view','create']}] },
  ]);
  ctx.passwordHash = await bcrypt.hash(ctx.password, 10);
  ctx.superadmin = await account('superadmin@demo.invalid','Quản trị hệ thống DEMO','SUPER_ADMIN');
  ctx.clusters = [];
  for(let i=1;i<=2;i++) {
    const cluster = await create('cluster',{name:`DEMO Cụm ${i} - ${i===1?'Ánh Dương':'Bình Minh'}`,code:`DEMO_CUM${i}`,description:'Dữ liệu giả lập dùng kiểm thử phân quyền giữa các cụm.'});
    cluster.admin = await account(`cum${i}@demo.invalid`, `Quản lý cụm ${i} DEMO`,'CLUSTER_ADMIN',{clusterId:cluster._id});
    ctx.clusters.push(cluster);
  }
  ctx.schools=[];
  const schoolNames=['Ánh Dương','Hòa Bình','Bình Minh','Trường mới chưa tuyển sinh'];
  const subjectNames=[['MATH','Toán'],['LIT','Ngữ văn'],['ENG','Tiếng Anh'],['PHY','Vật lí'],['CHEM','Hóa học'],['BIO','Sinh học']];
  const prefixNames=['Nguyễn Minh','Trần Ngọc','Lê Hoàng','Phạm Thanh','Võ Gia','Đặng Khánh'];
  const firstNames=['An','Bình','Châu','Duy','Hà','Huy','Linh','Minh','Nam','Phúc','Quân','Trang','Tú','Vy','Yến'];
  for(let index=1;index<=4;index++) {
    const cluster=ctx.clusters[index<=2?0:1];
    const school=await create('school',{name:`DEMO THPT ${schoolNames[index-1]} (CS${index})`,code:`DEMO_CS${index}`,subdomain:`demo-cs${index}`,clusterId:cluster._id,schoolType:'HIGH',address:`Cơ sở giả lập ${index}`,email:`vanphong@cs${index}.demo.invalid`});
    const unit={school,cluster,index,staff:[],classes:[],students:[],parents:[],subjects:[],teachers:[]};ctx.schools.push(unit);
    const extra={schoolId:school._id,clusterId:cluster._id};
    for(const [key,local,name,role] of [
      ['admin','hieutruong','Hiệu trưởng','SCHOOL_ADMIN'],['academic','giaovu','Giáo vụ','ACADEMIC_AFFAIRS'],
      ['accountant','ketoan','Kế toán','ACCOUNTANT'],['librarian','thuthu','Thủ thư','LIBRARIAN'],
    ]) { unit[key]=await account(`${local}@cs${index}.demo.invalid`,`${name} CS${index} DEMO`,role,extra);unit.staff.push(unit[key]); }
    unit.year=await create('academic-year',{...extra,name:ctx.yearName,startDate:ctx.yearStart,endDate:ctx.yearEnd,isCurrent:true});
    unit.oldYear=await create('academic-year',{...extra,name:`${ctx.year-1}-${ctx.year}`,startDate:new Date(Date.UTC(ctx.year-1,7,1)),endDate:new Date(Date.UTC(ctx.year,6,31)),isCurrent:false,status:'INACTIVE'});
    const subscription=await create('subscription',{schoolId:school._id,plan:index===4?'FREE':index===2?'BASIC':'PREMIUM',maxStudents:index===4?50:1500,maxTeachers:150,storageGb:index===4?1:20,features:['exams','library','materials'],expiresAt:date(index===3?-15:365),status:index===3?'EXPIRED':'ACTIVE'});
    for(let p=0;p<3;p++) await create('subscription-invoice',{schoolId:school._id,subscriptionId:subscription._id,plan:subscription.plan,amount:p===2?0:4500000,periodStart:date(-365+p*120),periodEnd:date(-245+p*120),status:['PAID','UNPAID','CANCELLED'][p],paidAt:p===0?date(-364):null,note:'Hóa đơn dịch vụ DEMO'});
    if(index===4)continue;
    for(let j=0;j<subjectNames.length;j++) {
      const [code,name]=subjectNames[j];
      const subject=await create('subject',{schoolId:school._id,code,name,gradeLevels:[10,11,12]});unit.subjects.push(subject);
      const teacher=await account(`${['gvtoan','gvvan','gvanh','gvly','gvhoa','gvsinh'][j]}@cs${index}.demo.invalid`,`GV ${name} CS${index} DEMO`,'SUBJECT_TEACHER',extra);
      unit.teachers.push(teacher);unit.staff.push(teacher);
    }
    unit.extraMath=await account(`gvtoan2@cs${index}.demo.invalid`,`GV Toán nhóm 2 CS${index} DEMO`,'SUBJECT_TEACHER',extra);unit.staff.push(unit.extraMath);
    for(const grade of [12,11,10])for(let number=1;number<=3;number++) {
      const name=`${grade}A${number}`;
      const home=await account(`gvcn${name.toLowerCase()}@cs${index}.demo.invalid`,`GVCN ${name} CS${index} DEMO`,'HOMEROOM_TEACHER',extra);unit.staff.push(home);
      const cls=await create('class',{schoolId:school._id,academicYearId:unit.year._id,name,gradeLevel:grade,homeroomTeacherId:home._id,room:`P${grade}${number}`,maxStudents:studentsPerClass+10});
      const item={cls,home,students:[],assignments:[]};unit.classes.push(item);
      await m.user.updateOne({_id:home._id},{$set:{classId:cls._id}});
      for(let j=0;j<unit.subjects.length;j++) {
        const teacher=j===0&&number===3?unit.extraMath:unit.teachers[j];
        item.assignments.push(await create('teacher-assignment',{schoolId:school._id,academicYearId:unit.year._id,classId:cls._id,subjectId:unit.subjects[j]._id,teacherId:teacher._id}));
      }
      // Give each homeroom teacher a real subject assignment for exam creation.
      await create('teacher-assignment',{schoolId:school._id,academicYearId:unit.year._id,classId:cls._id,subjectId:unit.subjects[1]._id,teacherId:home._id});
      for(let n=0;n<studentsPerClass;n++) {
        const ordinal=unit.students.length+1;
        const student=await account(`hs${String(ordinal).padStart(3,'0')}@cs${index}.demo.invalid`,`${prefixNames[(ordinal+index)%6]} ${firstNames[ordinal%15]} DEMO ${ordinal}`,'STUDENT',{
          ...extra,classId:cls._id,code:`CS${index}-HS${String(ordinal).padStart(4,'0')}`,gender:ordinal%2?'Male':'Female',dateOfBirth:new Date(Date.UTC(ctx.year-grade-6,ordinal%12,(ordinal%27)+1)),
        });item.students.push(student);unit.students.push(student);
      }
    }
    const half=Math.ceil(unit.students.length/2);
    for(let i=0;i<half;i++) {
      const children=[unit.students[i],unit.students[i+half]].filter(Boolean);
      const parent=await account(`ph${String(i+1).padStart(3,'0')}@cs${index}.demo.invalid`,`Phụ huynh ${i+1} CS${index} DEMO`,'PARENT',{...extra,parentOf:children.map(v=>v._id)});unit.parents.push(parent);
    }
    await account(`chixem@cs${index}.demo.invalid`,`Tài khoản chỉ xem CS${index} DEMO`,'DEMO_READ_ONLY',extra);
    await account(`taohoclieu@cs${index}.demo.invalid`,`Tài khoản chỉ tạo học liệu CS${index} DEMO`,'DEMO_MATERIAL_CREATOR',extra);
    await account(`chuaphancong@cs${index}.demo.invalid`,`Giáo viên chưa phân công CS${index} DEMO`,'SUBJECT_TEACHER',extra);
    for(const status of ['SUSPENDED','INACTIVE','PENDING'])await account(`${status.toLowerCase()}@cs${index}.demo.invalid`,`Tài khoản ${status} DEMO`,'STUDENT',{...extra,status,classId:unit.classes[0].cls._id});
    await account(`doimatkhau@cs${index}.demo.invalid`,'Tài khoản buộc đổi mật khẩu DEMO','SUBJECT_TEACHER',{...extra,security:{mustChangePassword:true}});
    const mfa=await account(`mfa@cs${index}.demo.invalid`,'Tài khoản xác thực hai bước DEMO','SCHOOL_ADMIN',extra);
    const factor=s['totp-provider'].create(mfa);
    await m.user.updateOne({_id:mfa._id},{$set:{'security.mfaEnabled':true,'security.secret':factor.encrypted}});
    ctx.mfa.push({email:mfa.email,secret:factor.secret,uri:factor.uri});

    const grades=[],conduct=[],attendance=[],timetables=[];
    const strategy=s['grade-strategy'].getGradeStrategy('weighted');
    const used=new Set();
    for(let ci=0;ci<unit.classes.length;ci++) {
      const item=unit.classes[ci],classId=item.cls._id,slots=[];
      for(const assignment of item.assignments)for(let repeat=0;repeat<2;repeat++) {
        let found=false;
        for(let day=1;day<=5&&!found;day++)for(let period=1;period<=8&&!found;period++) {
          const key=`${assignment.teacherId}:${day}:${period}`;
          if(used.has(key)||slots.some(v=>v.dayOfWeek===day&&v.period===period))continue;
          used.add(key);slots.push({dayOfWeek:day,period,subjectId:assignment.subjectId,teacherId:assignment.teacherId,room:item.cls.room,locked:repeat===0&&slots.length===0});found=true;
        }
        if(!found)throw new Error('Not enough timetable slots for demo assignments');
      }
      timetables.push({schoolId:school._id,classId,academicYearId:unit.year._id,slots,status:ci===8?'DRAFT':'APPROVED',approvedBy:ci===8?null:unit.admin._id,effectiveFrom:ctx.yearStart,effectiveTo:ctx.yearEnd});
      for(let si=0;si<item.students.length;si++) {
        const student=item.students[si];
        for(let sub=0;sub<unit.subjects.length;sub++)for(const semester of [1,2]) {
          const base=si===0?8.8:si===1?4:si===2?0:si===3?10:3+((si*7+sub*3+ci)%65)/10;
          const count=semester===2?si%5:4;
          const scores=Array.from({length:count},(_,j)=>({type:['ORAL','QUIZ_15','MIDTERM','FINAL'][j],weight:[1,1,2,3][j],score:Math.min(10,Math.max(0,Math.round((base+j*.2)*10)/10)),recordedAt:date(-30+j*5)}));
          const average=strategy.calculateAverage(scores);
          grades.push({schoolId:school._id,academicYearId:unit.year._id,classId,subjectId:unit.subjects[sub]._id,studentId:student._id,teacherId:item.assignments[sub].teacherId,semester,scores,average,classification:strategy.classify(average)});
        }
        conduct.push({schoolId:school._id,academicYearId:unit.year._id,classId,studentId:student._id,semester:1,rating:['TOT','KHA','TRUNG_BINH','YEU'][si%4],recordedBy:item.home._id,comment:'Nhận xét giả lập phục vụ kiểm thử học bạ.'});
      }
      for(let day=1;day<=25;day++)attendance.push({schoolId:school._id,classId,subjectId:unit.subjects[0]._id,teacherId:item.assignments[0].teacherId,date:date(-day),period:1,records:item.students.map((student,si)=>({studentId:student._id,status:si===0?'PRESENT':['PRESENT','PRESENT','PRESENT','LATE','ABSENT_EXCUSED','ABSENT_UNEXCUSED'][(si+day)%6],note:si%6===3?'Ghi chú DEMO':''}))});
    }
    await insert('grade',grades);await insert('conduct-record',conduct);await insert('attendance',attendance);
    unit.timetables=await insert('timetable',timetables);
    console.log(`DEMO CS${index}: ${unit.classes.length} classes, ${unit.students.length} students, ${grades.length} gradebooks`);
  }
  await s['role-permission-cache'].reload();
}
module.exports={seedCore};
