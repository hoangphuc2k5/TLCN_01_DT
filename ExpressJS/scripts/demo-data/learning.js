const { gradeAnswers } = require('../../src/utils/common/academics/exam-question.util');

function thptQuestions() {
  const sections=[{key:'part1',title:'Phần I - Chọn đáp án',questionType:'MCQ',order:0},{key:'part2',title:'Phần II - Đúng/Sai',questionType:'TRUE_FALSE_4',order:1},{key:'part3',title:'Phần III - Trả lời ngắn',questionType:'SHORT_ANSWER',order:2}];
  const questions=[];
  for(let i=0;i<12;i++)questions.push({type:'MCQ',sectionKey:'part1',order:i,prompt:`DEMO ${i+1}. Giá trị của ${i+2}² bằng bao nhiêu?`,options:[0,1,2,3].map((offset,j)=>({key:'ABCD'[j],text:String((i+2)**2+offset)})),correctKey:'A',points:.25});
  for(let i=0;i<4;i++)questions.push({type:'TRUE_FALSE_4',sectionKey:'part2',order:i,prompt:`DEMO đúng/sai ${i+1}. Cho f(x) = x² + ${i}.`,statements:[{text:'Đạo hàm là 2x.',correctAnswer:true},{text:`f(0) = ${i+1}.`,correctAnswer:false},{text:'Hàm số đồng biến trên (0; +∞).',correctAnswer:true},{text:'Đồ thị là đường thẳng.',correctAnswer:false}],points:1});
  for(let i=0;i<6;i++)questions.push({type:'SHORT_ANSWER',sectionKey:'part3',order:i,prompt:`DEMO trả lời ngắn ${i+1}. Tính tích phân từ 0 đến ${i+1} của 2x dx.`,acceptedAnswers:[String((i+1)**2)],points:.5});
  return {template:'THPT_2025',sections,questions};
}
function mixedQuestions() {
  return [
    {type:'MCQ',prompt:'Tính đạo hàm của x².',options:[{key:'A',text:'2x'},{key:'B',text:'x'}],correctKey:'A',points:1},
    {type:'MCQ_MULTI',prompt:'Chọn tất cả số nguyên tố.',options:[{key:'A',text:'2'},{key:'B',text:'4'},{key:'C',text:'5'},{key:'D',text:'9'}],correctKeys:['A','C'],points:2},
    {type:'TRUE_FALSE_4',prompt:'Xét các khẳng định về số thực.',statements:[{text:'2 > 1',correctAnswer:true},{text:'0 > 1',correctAnswer:false},{text:'3² = 9',correctAnswer:true},{text:'√4 = 3',correctAnswer:false}],points:1},
    {type:'SHORT_ANSWER',prompt:'Giải phương trình 2x = 5. Ghi giá trị x.',acceptedAnswers:['2,5','2.5'],points:2},
    {type:'ESSAY',prompt:'Giải thích vì sao hàm số f(x) = x² có giá trị nhỏ nhất bằng 0.',points:4},
  ];
}
function correctAnswers(exam,wrong=false) {
  return exam.questions.map(q=>({questionId:q._id,answerKey:wrong?'D':q.correctKey,answerKeys:wrong?[]:q.correctKeys,answerFlags:wrong?[false,true,false,true]:q.statements.map(v=>v.correctAnswer),answerText:q.type==='ESSAY'?'Vì x² không âm với mọi x và bằng 0 tại x=0.':q.type==='SHORT_ANSWER'?(wrong?'999':q.acceptedAnswers[0]):''}));
}
async function seedLearning(ctx) {
  const {models:m,services:s,date,create,insert,asset}=ctx;
  for(const u of ctx.schools.filter(v=>v.students.length)) {
    const schoolId=u.school._id,academicYearId=u.year._id;
    u.exams=[];u.homeworks=[];
    for(let ci=0;ci<u.classes.length;ci++) {
      const c=u.classes[ci],classId=c.cls._id,teacher=u.staff.find(v=>String(v._id)===String(c.assignments[0].teacherId)),subjectId=u.subjects[0]._id;
      const course = await create('course', { schoolId, classId, subjectId, academicYearId });
      const section = await create('course-section', { schoolId, courseId: course._id, title: 'Chương 1 - Khảo sát hàm số', semester: 1, order: 0 });
      const cases=[
        {name:'01 - Đang mở - Cấu trúc THPT 22 câu',status:'PUBLISHED',startAt:date(-1),endAt:date(30),...thptQuestions()},
        {name:'02 - Đang mở - Đủ 5 dạng câu hỏi',status:'PUBLISHED',startAt:date(-1),endAt:date(30),questions:mixedQuestions()},
        {name:'03 - Bản nháp có thể chỉnh sửa',status:'DRAFT',questions:mixedQuestions()},
        {name:'04 - Chưa đến giờ làm bài',status:'PUBLISHED',startAt:date(7),endAt:date(14),questions:mixedQuestions()},
        {name:'05 - Đã hết hạn làm bài',status:'PUBLISHED',startAt:date(-10),endAt:date(-2),questions:mixedQuestions()},
        {name:'06 - Đề đã đóng',status:'CLOSED',startAt:date(-20),endAt:date(-10),questions:mixedQuestions()},
        {name:'07 - Bài tập câu hỏi',activityType:'HOMEWORK',status:'PUBLISHED',startAt:date(-1),endAt:date(14),questions:mixedQuestions()},
      ];
      for(let ei=0;ei<cases.length;ei++) {
        const config=cases[ei];
        const exam=await s.exam.createExam(teacher,{...config,title:`DEMO ${c.cls.name} ${config.name}`,classId,subjectId,durationMinutes:90,maxAttempts:3,showResults:ei===0,shuffleQuestions:ei===0});u.exams.push(exam);
        await create('course-item', { schoolId, courseId: course._id, sectionId: section._id, type: 'EXAM', resourceId: exam._id });
        if(ei>1)continue;
        for(let ai=2;ai<Math.min(9,c.students.length);ai++) {
          const wrong=ai%3===0,graded=gradeAnswers(exam,correctAnswers(exam,wrong));
          const inProgress=ai===2;
          const manualDone=ei===1&&ai===4;
          if(manualDone)for(const answer of graded.graded){const q=exam.questions.id(answer.questionId);if(q.type==='ESSAY'){answer.pointsAwarded=3;answer.isCorrect=true;}}
          const answers=inProgress?correctAnswers(exam).map(a=>({...a,isCorrect:null,pointsAwarded:0})):graded.graded;
          await create('exam-attempt',{schoolId,examId:exam._id,studentId:c.students[ai]._id,attemptNumber:1,answers,maxScore:10,score:answers.reduce((sum,a)=>sum+a.pointsAwarded,0),pendingManualGrading:inProgress||manualDone?0:graded.pendingManualGrading,status:inProgress?'IN_PROGRESS':manualDone?'GRADED':'SUBMITTED',startedAt:date(inProgress?-10/1440:-.2),expiresAt:date(inProgress?80/1440:-.2+90/1440),submittedAt:inProgress?null:date(ai===6?-.2+90/1440:-.15),questionOrder:exam.questions.map(q=>q._id),autoSubmitted:ai===6,submissionReason:ai===6?'TIMEOUT':'MANUAL'});
        }
      }
      const hwCases=[
        {name:'Bản nháp',status:'DRAFT',dueAt:date(7),availableFrom:date(-1)},
        {name:'Đang nhận bài',status:'PUBLISHED',dueAt:date(14),availableFrom:date(-7)},
        {name:'Quá hạn nhưng được nộp trễ',status:'PUBLISHED',dueAt:date(-1),availableFrom:date(-14),allowLate:true,lateUntil:date(7)},
        {name:'Quá hạn không nhận bài',status:'PUBLISHED',dueAt:date(-2),availableFrom:date(-14)},
        {name:'Đã đóng',status:'CLOSED',dueAt:date(-5),availableFrom:date(-20)},
        {name:'Chưa đến ngày mở',status:'PUBLISHED',dueAt:date(20),availableFrom:date(10)},
      ];
      for(let hi=0;hi<hwCases.length;hi++) {
        const config=hwCases[hi],hw=await create('homework',{schoolId,classId,subjectId,academicYearId,teacherId:teacher._id,title:`DEMO ${c.cls.name} - ${config.name}`,instructions:'Bài tập DEMO: khảo sát f(x)=x³−3x. Trình bày lời giải hoặc nộp tệp.',maxScore:10,...config});u.homeworks.push(hw);
        await create('course-item', { schoolId, courseId: course._id, sectionId: section._id, type: 'ASSIGNMENT', resourceId: hw._id });
        if(![1,2,4].includes(hi))continue;
        for(let ai=2;ai<Math.min(12,c.students.length);ai++) {
          const graded=ai%3===0,student=c.students[ai];
          const submission=await create('homework-submission',{schoolId,homeworkId:hw._id,studentId:student._id,answerText:'Đạo hàm f′(x)=3x²−3. Các điểm tới hạn là x=−1 và x=1.',submissionMode:'WEB',submittedAt:date(hi===2?-.5:-6),late:hi===2,status:graded?'GRADED':'SUBMITTED',score:graded?(ai%2?8.5:4):null,feedback:graded?'Đã chấm bài DEMO. Cần bổ sung bảng biến thiên.':'',gradedBy:graded?teacher._id:null,gradedAt:graded?date(-.2):null});
          if(ai===2&&ci===0&&hi===1){
            const file=await asset(u,student,'HOMEWORK_SUBMISSION',`bai-lam-${c.cls.name}.txt`,Buffer.from('Bai lam DEMO: f\u2032(x)=3x^2-3. Cac diem toi han -1 va 1.','utf8'),'text/plain');
            submission.attachmentIds=[file._id];submission.submissionMode='MIXED';await submission.save();
          }
          if(graded&&hi===1){
            const grade=await m.grade.findOne({studentId:student._id,subjectId,academicYearId,semester:1});
            grade.scores.push({type:'QUIZ_15',score:submission.score,weight:1,note:'Đồng bộ bài tập DEMO',sourceSubmissionId:submission._id});
            const strategy=s['grade-strategy'].getGradeStrategy('weighted');grade.average=strategy.calculateAverage(grade.scores);grade.classification=strategy.classify(grade.average);await grade.save();
          }
        }
      }
      for(let li=0;li<4;li++) {
        const status=['DRAFT','SUBMITTED','APPROVED','REJECTED'][li],reviewed=li>=2;
        await create('lesson-plan',{schoolId,classId,subjectId,academicYearId,teacherId:teacher._id,title:`DEMO ${c.cls.name} - Giáo án ${status}`,lessonDate:date(li+1),durationMinutes:45,objectives:'Nhận biết, tính đạo hàm và vận dụng để khảo sát hàm số.',preparation:'Máy chiếu, phiếu học tập DEMO.',content:'1. Khởi động. 2. Hình thành kiến thức. 3. Luyện tập. 4. Vận dụng.',activities:[{title:'Khởi động',durationMinutes:5,teacherActivities:'Giao câu hỏi nhanh.',studentActivities:'Trả lời câu hỏi.',assessment:'Quan sát'},{title:'Luyện tập',durationMinutes:30,teacherActivities:'Hướng dẫn nhóm.',studentActivities:'Khảo sát hàm số.',assessment:'Phiếu học tập'},{title:'Vận dụng',durationMinutes:10,teacherActivities:'Nêu bài toán thực tế.',studentActivities:'Thảo luận kết quả.',assessment:'Trình bày'}],status,revision:li?1:0,submittedAt:li?date(-2):null,reviewedBy:reviewed?u.academic._id:null,reviewedAt:reviewed?date(-1):null,reviewNote:li===3?'Bổ sung hoạt động đánh giá.':'',reviews:reviewed?[{revision:1,status,note:li===3?'Bổ sung hoạt động đánh giá.':'Đã duyệt DEMO',reviewedBy:u.academic._id,reviewedAt:date(-1)}]:[]});
      }
      for(let mi=0;mi<3;mi++) {
        const file=await asset(u,teacher,'MATERIAL',`hoc-lieu-${c.cls.name}-${mi+1}.pdf`,ctx.pdf,'application/pdf');
        const material=await create('learning-material',{schoolId,classId,subjectId,uploadedBy:mi===2?u.admin._id:teacher._id,title:`DEMO ${c.cls.name} - ${['Tài liệu ôn tập','Bài giảng có dấu tiếng Việt','Tài liệu riêng của quản trị'][mi]}`,fileAssetId:file._id,fileType:'PDF',topic:'Khảo sát hàm số',description:'Tệp PDF thật, có thể xem và tải trong local.',isShared:mi!==2});
        await create('course-item', { schoolId, courseId: course._id, sectionId: section._id, type: 'MATERIAL', resourceId: material._id });
        if(mi===0)await insert('material-download',['COMPLETED','STARTED','FAILED'].map((status,k)=>({schoolId,materialId:material._id,fileAssetId:file._id,userId:c.students[k%c.students.length]._id,status,sizeBytes:file.sizeBytes,completedAt:status==='COMPLETED'?date(-1):null,ip:'127.0.0.1',userAgent:'EduMoet demo fixture'})));
      }
      for(let si=0;si<c.students.length;si++) {
        const student=c.students[si],parent=u.parents.find(v=>v.parentOf.some(id=>String(id)===String(student._id)));
        await create('contact-book-entry',{schoolId,classId,studentId:student._id,academicYearId,authorId:c.home._id,periodType:'MONTH',periodKey:ctx.month,academicSummary:si%2?'Cần củng cố kiến thức nền.':'Hoàn thành tốt các bài tập.',attendanceSummary:'Dữ liệu giả lập có đi trễ và vắng có phép.',conductSummary:'Tích cực tham gia hoạt động lớp.',teacherNote:'Trao đổi cuối tháng DEMO.',parentReply:si%3?'':'Phụ huynh đã nhận thông tin.',status:si%5===0?'DRAFT':'PUBLISHED',publishedAt:si%5===0?null:date(-1)});
        if(si<3)await create('reward-discipline-record',{schoolId,academicYearId,classId,studentId:student._id,type:si===1?'DISCIPLINE':'REWARD',title:si===1?'DEMO Đi trễ nhiều lần':'DEMO Tiến bộ trong học tập',description:'Hồ sơ giả lập để kiểm tra luồng duyệt.',points:si===1?-5:10,status:['PENDING','APPROVED','REJECTED'][si],recordedBy:c.home._id,reviewedBy:si?u.admin._id:null,reviewedAt:si?date(-1):null});
        if(si===0){
          for(let ap=0;ap<5;ap++){
            const status=['REQUESTED','CONFIRMED','DECLINED','CANCELLED','COMPLETED'][ap];
            const appointment=await create('teacher-appointment',{schoolId,parentId:parent._id,studentId:student._id,teacherId:c.home._id,scheduledAt:date(ap===4?-3:ap+1),durationMinutes:30,mode:ap%2?'ONLINE':'OFFLINE',meetingUrl:'',reason:`DEMO Trao đổi tiến độ ${c.cls.name}`,status,responseNote:ap?'Phản hồi DEMO':'',respondedAt:ap?date(-1):null});
            if(ap===4)await create('satisfaction-survey',{schoolId,appointmentId:appointment._id,respondentId:parent._id,rating:ci%5+1,comment:'Đánh giá giả lập buổi trao đổi.'});
          }
        }
      }
      for(let pi=0;pi<3;pi++) {
        const status=['SCHEDULED','CANCELLED','COMPLETED'][pi];
        const meeting=await create('parent-meeting',{schoolId,classId,academicYearId,organizerId:c.home._id,title:`DEMO ${c.cls.name} - Họp phụ huynh ${status}`,scheduledAt:date(pi===2?-7:pi+7),agenda:'Kết quả học tập, học phí và kế hoạch cuối kì.',minutes:pi===2?'Đã thống nhất kế hoạch hỗ trợ học sinh.':'',status});
        const parents=u.parents.filter(p=>p.parentOf.some(id=>c.students.some(st=>String(st._id)===String(id))));
        await insert('parent-meeting-response',parents.slice(0,9).map((p,i)=>({schoolId,meetingId:meeting._id,parentId:p._id,status:['GOING','MAYBE','DECLINED'][i%3],note:'Phản hồi DEMO'})));
        await create('class-activity',{schoolId,classId,academicYearId,organizerId:c.home._id,title:`DEMO ${c.cls.name} - Sinh hoạt ${pi+1}`,scheduledAt:date(pi-3),agenda:'Nề nếp, học tập, hoạt động tập thể.',minutes:pi?'Nhận xét và kế hoạch DEMO.':'',status:pi?'PUBLISHED':'DRAFT',publishedAt:pi?date(-1):null});
      }
    }
    for(let i=0;i<Math.min(12,u.students.length);i++) {
      const student=u.students[i];
      const file=await asset(u,u.academic,'STUDENT_DOCUMENT',`ho-so-demo-${i+1}.pdf`,ctx.pdf,'application/pdf');
      await create('student-document',{schoolId,studentId:student._id,documentType:['IDENTITY','BIRTH_CERTIFICATE','TRANSCRIPT','HEALTH','OTHER'][i%5],title:`DEMO Hồ sơ ${student.code}`,fileAssetId:file._id,uploadedBy:u.academic._id});
      if(i<4)await s['transcript-history'].capture(u.academic,student._id);
      await create('retake-request',{schoolId,studentId:student._id,subjectId:u.subjects[i%6]._id,academicYearId,requestType:i%2?'REPEAT_COURSE':'RETAKE_EXAM',reason:'Hồ sơ xin thi lại/học lại DEMO.',status:['REQUESTED','APPROVED','REJECTED','COMPLETED'][i%4],reviewedBy:i%4?u.academic._id:null,reviewedAt:i%4?date(-1):null});
    }
    for(let i=0;i<4;i++) {
      const club=await create('club',{schoolId,name:`DEMO ${['CLB Toán','CLB Tiếng Anh','CLB đủ chỗ','CLB đã đóng'][i]}`,description:'Câu lạc bộ giả lập.',capacity:i===2?5:30,coordinatorId:u.teachers[i]._id,status:i===3?'CLOSED':'OPEN'});
      await insert('club-registration',u.students.slice(2,7).map((st,j)=>({schoolId,clubId:club._id,studentId:st._id,status:i===2?'REGISTERED':j===4?'CANCELLED':'REGISTERED'})));
    }
  }
}
module.exports={seedLearning,thptQuestions,mixedQuestions};
