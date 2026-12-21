async function seedOperations(ctx) {
  const {models:m,services:s,date,create,insert}=ctx;
  const accounting=s['fee-invoice-accounting'];
  ctx.transfers=[];
  for(const u of ctx.schools) {
    const schoolId=u.school._id;
    for(let i=0;i<4;i++)await create('support-ticket',{schoolId,clusterId:u.cluster._id,createdBy:u.admin._id,title:`DEMO CS${u.index} - ${['Chưa xử lý','Đang xử lý','Đã giải quyết','Đã đóng'][i]}`,description:'Yêu cầu giả lập về tài khoản, học phí và sử dụng hệ thống.',category:['TECHNICAL','BILLING','ACCOUNT','OTHER'][i],priority:['HIGH','MEDIUM','LOW','HIGH'][i],status:['OPEN','IN_PROGRESS','RESOLVED','CLOSED'][i],assignedTo:i?ctx.superadmin._id:null,resolution:i>1?'Đã hướng dẫn trong DEMO.':''});
    for(let i=0;i<3;i++) {
      const template=await create('shared-template',{name:`DEMO CS${u.index} - ${['Học bạ','Bảng điểm','Khung chương trình'][i]}`,type:['TRANSCRIPT','GRADE_SHEET','CURRICULUM'][i],scope:i===2?'CLUSTER':'SYSTEM',clusterId:i===2?u.cluster._id:null,content:'Biểu mẫu DEMO dùng kiểm tra áp dụng và cập nhật phiên bản.',version:'1.0',createdBy:ctx.superadmin._id});
      await create('template-deployment',{schoolId,templateId:template._id,name:template.name,type:template.type,version:'1.0',content:template.content,syncedAt:date(-1),sourceUpdatedAt:template.updatedAt});
      await m.school.updateOne({_id:schoolId},{$addToSet:{appliedTemplateIds:template._id}});
    }
    if(!u.students.length)continue;
    const academicYearId=u.year._id;
    const setting=await s['school-payment-settings'].saveVnpaySettings(u.admin,{merchantCode:`DEMOCS${u.index}`,hashSecret:'local-demo-not-a-real-vnpay-merchant-secret'});
    await s['school-payment-settings'].disableVnpaySettings(u.admin);
    const invoices=[],receipts=[],online=[];
    for(let i=0;i<u.students.length;i++)for(let kind=0;kind<(i<10?4:3);kind++) {
      const student=u.students[i],state=kind===3?3:(i+kind)%4;
      const lineItems=accounting.normalizeLineItems(kind===0?[
        {code:'HP',name:'Học phí chính khóa',category:'TUITION',quantity:1,unitAmount:3000000},
        {code:'BT',name:'Bán trú',category:'BOARDING',quantity:2,unitAmount:300000},
        {code:'XE',name:'Đưa đón học sinh',category:'TRANSPORT',quantity:1,unitAmount:150000},
      ]:[{code:`KHOAN${kind}`,name:['','Hoạt động trải nghiệm','Bảo hiểm và học liệu','Khoản đã hoàn tất'][kind],category:kind===1?'ACTIVITY':'OTHER',quantity:1,unitAmount:kind===1?250000:kind===2?480000:100000}]);
      const invoice=new m['fee-invoice']({schoolId,studentId:student._id,academicYearId,title:`DEMO ${['Học phí nhiều khoản','Hoạt động trải nghiệm','Học liệu học kì I','Khoản đã hoàn tất'][kind]}`,category:kind===0?'TUITION':kind===1?'ACTIVITY':'OTHER',lineItems,amount:accounting.totalOf(lineItems),paidAmount:0,dueDate:date(state===0?-20:30),status:['OVERDUE','UNPAID','PARTIAL','PAID'][state],reminderEnabled:true,note:'Hóa đơn giả lập. Không thu tiền thật.'});
      const paid=state===3?invoice.amount:state===0||state===2?Math.round(invoice.amount*.4):0;
      if(paid)accounting.allocatePayment(invoice,paid);
      const isOnline=state===3&&i%3===0;
      if(paid) {
        if(isOnline) {
          const paymentId=new ctx.ObjectId(),gatewayTransactionId=`DEMO-PAID-${u.index}-${i}-${kind}`;
          online.push({_id:paymentId,schoolId,invoiceId:invoice._id,studentId:student._id,amount:paid,provider:'MOCK',providerOrderId:gatewayTransactionId,status:'PAID',checkoutUrl:`${ctx.frontend}/fees`,expiresAt:date(-1),paidAt:date(-2),gatewayTransactionId});
          receipts.push({schoolId,invoiceId:invoice._id,studentId:student._id,amount:paid,method:'ONLINE',recordedBy:u.accountant._id,onlinePaymentId:paymentId,gatewayTransactionId,paidAt:date(-2),note:'Giao dịch MOCK đã đối soát DEMO'});
        } else {
          const first=Math.floor(paid/2);
          for(const [amount,method] of [[first,'CASH'],[paid-first,'TRANSFER']])receipts.push({schoolId,invoiceId:invoice._id,studentId:student._id,amount,method,recordedBy:u.accountant._id,paidAt:date(-3),note:'Phiếu thu DEMO'});
        }
      }
      if(i<8&&state!==3)online.push({schoolId,invoiceId:invoice._id,studentId:student._id,amount:invoice.amount-paid,provider:'MOCK',providerOrderId:`DEMO-${u.index}-${i}-${kind}`,status:['PENDING','FAILED','CANCELLED'][kind%3],checkoutUrl:`${ctx.frontend}/fees`,expiresAt:date(kind===0?.25:-1),providerConfigId:setting?._id||null});
      invoices.push(invoice);
    }
    u.invoices=await insert('fee-invoice',invoices.map(v=>v.toObject()));await insert('online-payment',online);await insert('payment',receipts);
    for(let i=0;i<u.staff.length;i++)for(let month=0;month<3;month++) {
      const when=date(-month*32),period=`${when.getUTCFullYear()}-${String(when.getUTCMonth()+1).padStart(2,'0')}`,status=['DRAFT','APPROVED','PAID'][(i+month)%3];
      await create('payroll-record',{schoolId,employeeId:u.staff[i]._id,period,baseSalary:12000000+i*500000,allowances:1500000,deductions:500000,netAmount:13000000+i*500000,status,createdBy:u.accountant._id,approvedBy:status!=='DRAFT'?u.admin._id:null,paidAt:status==='PAID'?date(-1-month*32):null,note:'Bảng lương DEMO có người lập và người duyệt riêng.'});
    }
    for(let i=0;i<18;i++) {
      const book=await create('library-book',{schoolId,title:`DEMO ${['Toán nâng cao','Ngữ văn tuyển tập','Tiếng Anh giao tiếp','Vật lí thực nghiệm','Hóa học ứng dụng','Sinh học phổ thông'][i%6]} - Tập ${Math.floor(i/6)+1}`,author:'Tác giả giả lập',isbn:`DEMO-CS${u.index}-${i+1}`,quantity:i===0?2:8,available:i===0?0:6});
      for(let li=0;li<4;li++)await create('book-loan',{schoolId,bookId:book._id,borrowerId:u.students[(i+li)%u.students.length]._id,borrowedAt:date(-20),dueAt:date(li===1?-5:li===0?10:-10),status:['BORROWED','OVERDUE','RETURNED','LOST'][li],returnedAt:li===2?date(-12):null,processedBy:u.librarian._id,note:'Phiếu mượn DEMO'});
    }
    for(let i=0;i<12;i++) {
      const equipment=await create('equipment-asset',{schoolId,code:`TB-${i+1}`,name:`DEMO ${['Máy chiếu','Máy tính','Thiết bị thí nghiệm'][i%3]} ${i+1}`,category:['PROJECTOR','COMPUTER','LAB'][i%3],serialNumber:`DEMO-CS${u.index}-${i+1}`,location:`P${101+i}`,quantity:1,purchaseDate:date(-365),warrantyUntil:date(i%2?90:-10),status:['AVAILABLE','IN_USE','MAINTENANCE','RETIRED'][i%4],createdBy:u.librarian._id});
      await create('equipment-maintenance',{schoolId,equipmentId:equipment._id,reportedBy:u.teachers[0]._id,assignedTo:u.librarian._id,issue:`DEMO Kiểm tra thiết bị ${i+1}`,description:'Lịch sử xử lý thiết bị giả lập.',priority:['LOW','MEDIUM','HIGH','URGENT'][i%4],status:['OPEN','IN_PROGRESS','RESOLVED','CANCELLED'][i%4],resolution:i%4===2?'Đã thay linh kiện DEMO.':'',cost:i%4===2?250000:0,resolvedAt:i%4===2?date(-1):null});
      await create('facility-request',{schoolId,requesterId:u.teachers[i%6]._id,itemType:i%2?'ROOM':'EQUIPMENT',itemName:`DEMO Phòng/thiết bị ${i+1}`,from:date(i%4===3?-3:i+1),to:date(i%4===3?-2:i+1+.1),status:['PENDING','APPROVED','REJECTED','RETURNED'][i%4],reviewedBy:i%4?u.librarian._id:null,reviewNote:'Xử lý DEMO',returnedAt:i%4===3?date(-1):null,conditionOnReturn:i%4===3?'Nguyên vẹn DEMO':''});
    }
    for(let i=0;i<20;i++) {
      const cls=u.classes[i%9],student=cls.students[i%cls.students.length],parent=u.parents.find(v=>v.parentOf.some(id=>String(id)===String(student._id)));
      const status=['PENDING','APPROVED','REJECTED','CANCELLED'][i%4];
      await create('leave-request',{schoolId,requesterId:i%2?cls.home._id:parent._id,studentId:i%2?null:student._id,type:i%2?'TEACHER_ABSENCE':'STUDENT_ABSENCE',reason:`DEMO ${i%2?'Giáo viên nghỉ công tác':'Học sinh nghỉ có lý do'}`,fromDate:date(i%2?-7:1),toDate:date(i%2?-6:2),status,reviewedBy:i%4?u.admin._id:null,reviewNote:'Nhận xét DEMO',cancelledBy:i%4===3?parent._id:null,cancelledAt:i%4===3?date(-1):null});
      await create('calendar-event',{schoolId,classId:cls.cls._id,title:`DEMO ${['Lịch thi cuối kì','Họp phụ huynh','Nghỉ lễ','Dạy bù','Sinh hoạt ngoại khóa'][i%5]} ${i+1}`,description:'Sự kiện giả lập để kiểm thử lịch tuần/tháng.',type:['EXAM','MEETING','HOLIDAY','MAKEUP','EVENT'][i%5],startAt:date(i-5),endAt:date(i-5+.1),createdBy:u.admin._id});
      await create('announcement',{schoolId,clusterId:u.cluster._id,classId:i%3===0?cls.cls._id:null,title:`DEMO Thông báo ${i+1} CS${u.index}`,content:'Thông báo giả lập có dấu tiếng Việt. Kiểm tra lọc theo lớp, vai trò và trạng thái ghim.',scope:i%3===0?'CLASS':i%3===1?'SCHOOL':'CLUSTER',targetRoles:i%4===0?['PARENT']:[],createdBy:u.admin._id,isPinned:i<2});
      const message=await create('message',{schoolId,senderId:cls.home._id,receiverId:parent._id,subject:`DEMO Trao đổi ${cls.cls.name} ${i+1}`,body:'Giáo viên trao đổi về kế hoạch ôn tập và tiến độ học tập.',isRead:i%2===0});
      if(i%2===0)await create('message',{schoolId,senderId:parent._id,receiverId:cls.home._id,subject:'Phản hồi phụ huynh DEMO',body:'Đã nhận thông tin và sẽ phối hợp với giáo viên.',parentMessageId:message._id,isRead:false});
      const applicant=await create('admission-application',{schoolId,trackingCode:`DEMO-CS${u.index}-${String(i+1).padStart(4,'0')}`,applicantName:`Ứng viên ${i+1} CS${u.index} DEMO`,dateOfBirth:new Date(Date.UTC(ctx.year-16,0,i+1)),guardianName:`Người giám hộ ${i+1} DEMO`,guardianPhone:`+9999000${String(u.index*100+i).padStart(4,'0')}`,guardianEmail:`ungvien${i+1}@cs${u.index}.demo.invalid`,requestedGrade:[10,11,12][i%3],previousSchool:'Trường giả lập',status:['SUBMITTED','UNDER_REVIEW','ACCEPTED','REJECTED','WAITLISTED'][i%5],reviewNote:i%5>=2?'Kết quả đánh giá DEMO':'',reviewedBy:i%5>=2?u.academic._id:null,reviewedAt:i%5>=2?date(-1):null});
      if(i===2){await m['admission-application'].updateOne({_id:applicant._id},{$set:{enrolledStudentId:u.students[1]._id,requestedGrade:12}});await m.user.updateOne({_id:u.students[1]._id},{$set:{admissionApplicationId:applicant._id}});}
      await create('audit-log',{actorId:i%2?u.admin._id:u.academic._id,schoolId,action:['CREATE','UPDATE','IMPORT','APPROVE'][i%4],resource:['Exam','User','FeeInvoice','LessonPlan'][i%4],details:{demo:true,message:'Nhật ký giả lập phục vụ bộ lọc và phân trang.'},ip:'127.0.0.1'});
    }
    const notifications=[];
    for(const user of [u.admin,u.academic,u.accountant,u.teachers[0],u.classes[0].home,...u.students.slice(0,8),...u.parents.slice(0,8)])for(let i=0;i<8;i++)notifications.push({schoolId,userId:user._id,title:`DEMO ${['Nhắc học phí','Bài tập mới','Lịch thi','Nhắc lịch hẹn'][i%4]}`,message:'Thông báo giả lập trong hệ thống. Không gửi ra ngoài.',type:['FEE_REMINDER','HOMEWORK','EXAM','APPOINTMENT'][i%4],isRead:i%3===0,emailState:'NOT_REQUESTED'});
    const saved=await insert('notification',notifications);
    for(let i=0;i<6;i++)await create('job',{schoolId,kind:'NOTIFICATION_EMAIL',resourceId:saved[i]._id,label:`DEMO Tác vụ ${['đang chờ','đang xử lý','thành công','thất bại','đã hủy','bỏ qua'][i]}`,status:['QUEUED','RUNNING','SUCCEEDED','FAILED','CANCELLED','SKIPPED'][i],attempts:i===3?3:i?1:0,totalAttempts:i===3?3:i?1:0,maxAttempts:3,runAt:date(-.1),startedAt:i?date(-.1):null,finishedAt:i>=2?date(-.05):null,lastError:i===3?'SMTP_UNCONFIGURED (DEMO)':'',outcome:i===5?'Email gateway chưa cấu hình.':'',lockedUntil:i===1?date(-.01):null});
  }
  await create('announcement',{title:'DEMO Thông báo toàn hệ thống',content:'Đây là bộ dữ liệu giả lập, dùng cho kiểm thử các vai trò và nhiều trường.',scope:'SYSTEM',createdBy:ctx.superadmin._id,isPinned:true});
  await create('auth-attempt',{_id:'demo:unused-synthetic-counter',count:0,expiresAt:date(30)});
  await create('phone-login-challenge',{phone:'+999000000000',userId:ctx.schools[0].students[0]._id,codeHash:'DEMO-CONSUMED-NOT-A-USABLE-CODE',expiresAt:date(30),attempts:1,consumedAt:date(-1)});
  const from=ctx.schools[0],to=ctx.schools[1];
  for(let i=0;i<5;i++) {
    const st=from.students[from.students.length-1-i];
    const transfer=await s['school-transfer'].create(from.admin,{studentId:st._id,toSchoolId:to.school._id,reason:'DEMO kiểm thử chuyển trường có bàn giao học tập.',requestedDate:date(2)});
    if([1,4].includes(i))await s['school-transfer'].decide(from.admin,transfer._id,{action:'approve'});
    if(i===2)await s['school-transfer'].decide(from.admin,transfer._id,{action:'reject',note:'Từ chối DEMO'});
    if(i===3)await s['school-transfer'].decide(from.admin,transfer._id,{action:'cancel',note:'Hủy yêu cầu DEMO'});
    if(i===4){const target=to.classes.find(c=>c.cls.gradeLevel===10);await s['school-transfer'].decide(to.admin,transfer._id,{action:'accept',classId:target.cls._id});}
    ctx.transfers.push({id:String(transfer._id),student:st.email,status:['PENDING','APPROVED','REJECTED','CANCELLED','ACCEPTED'][i]});
  }
}
module.exports={seedOperations};
