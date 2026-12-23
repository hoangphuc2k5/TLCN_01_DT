const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID,createHash } = require('node:crypto');
const PDFDocument = require('pdfkit');
const {seedCore}=require('./core');
const {seedLearning}=require('./learning');
const {seedOperations}=require('./operations');
const {verifyDataset}=require('./verify');

const scenarios=[
 ['Đăng nhập','Dùng các vai trò trong danh sách tài khoản. Thử sai mật khẩu, tài khoản suspended/inactive/pending, buộc đổi mật khẩu và MFA.'],
 ['Phân quyền','chixem chỉ được đọc. taohoclieu chỉ thêm học liệu. chuaphancong không có lớp để tạo/import đề.'],
 ['Giữa trường và cụm','So sánh cùng vai trò ở cs1/cs2 (cùng cụm) và cs3 (khác cụm). Không thấy dữ liệu trường khác. cs4 là trường chưa có học sinh.'],
 ['Năm học, lớp, phân công','27 lớp khối 10–12. Mỗi lớp có GVCN, phòng, 6 môn và phân công thật. Toán 12A3 thuộc gvtoan2, giúp thử truy cập ngoài phân công.'],
 ['Đề thi','Mỗi lớp có đề cấu trúc THPT 22 câu, đề đủ 5 dạng câu hỏi, nháp, chưa mở, hết hạn, đóng. hs001 ở 12A1 chưa làm bài để tự test.'],
 ['Chấm bài','Có bài đang làm, đã nộp, điểm 0, điểm tối đa, hết giờ tự nộp, chờ chấm tự luận và đã chấm. Kiểm tra đáp án chỉ hiện đúng chính sách showResults.'],
 ['Import đề','GV Toán chọn 12A1, môn Toán, thời gian 90 phút và file Excel. Thử bỏ trống lớp, đổi tên đề, import lại. File 2 đề Toán đã tạo trước đó vẫn dùng được.'],
 ['Bài tập','Nháp, đang mở, chưa mở, quá hạn cho nộp trễ, quá hạn cấm nộp, đóng. Có bài nộp WEB/MIXED, tệp thật, bài đã chấm và điểm đã đồng bộ.'],
 ['Điểm, học bạ','Hai học kì. Điểm 0, 10, giỏi/khá/trung bình/yếu, học kì chưa đủ điểm. Xuất bảng điểm và học bạ PDF/DOCX, xem phiên bản lịch sử.'],
 ['Điểm danh','25 ngày/lớp với đi học, trễ, vắng có phép và không phép. Thử lọc lớp/ngày và kiểm tra phụ huynh chỉ xem con mình.'],
 ['Học phí','Mỗi học sinh có nhiều hóa đơn, hóa đơn nhiều khoản, chưa thu/thu một phần/đủ/quá hạn. Phiếu thu khớp từng đồng với số dư. hs001 có đủ cả 4 trạng thái.'],
 ['Thanh toán online','Có giao dịch MOCK PENDING/PAID/FAILED/CANCELLED, phiếu thu ONLINE và giao dịch hết hạn. VNPay chỉ có cấu hình mẫu đang tắt. Cần merchant sandbox riêng để thanh toán qua cổng thật.'],
 ['Lương','DRAFT/APPROVED/PAID, 3 tháng. Kế toán lập, BGH duyệt. Thử duyệt bằng người lập phải bị chặn.'],
 ['Thời khóa biểu','Bản đã duyệt và nháp, tiết khóa. Không có trùng giáo viên/phòng/lớp trong lịch đã duyệt. Thử kéo đổi tiết và cố tạo xung đột.'],
 ['Đơn từ','Học sinh xin nghỉ, giáo viên nghỉ công tác, chờ duyệt/duyệt/từ chối/hủy. Có ngày nghỉ trong quá khứ để thử tạo đề nghị dạy bù theo lịch.'],
 ['Giáo án','Nháp/chờ duyệt/đã duyệt/từ chối, có hoạt động và lịch sử nhận xét. Thử sửa bản bị từ chối rồi gửi lại.'],
 ['Sổ liên lạc','Mỗi học sinh có nhận xét tháng, nháp và công bố, có phản hồi phụ huynh. ph001 có 2 con ở 2 lớp khác nhau.'],
 ['Họp phụ huynh','Đã lên lịch/hủy/hoàn tất. GOING/MAYBE/DECLINED. Sinh hoạt lớp có nháp, công bố và biên bản.'],
 ['Lịch hẹn, khảo sát','REQUESTED/CONFIRMED/DECLINED/CANCELLED/COMPLETED, online và trực tiếp. Lịch hoàn tất có đánh giá 1–5 sao.'],
 ['CLB, thi lại','CLB mở/đóng/hết chỗ, đăng ký/hủy. Thi lại/học lại có yêu cầu/chấp nhận/từ chối/hoàn tất.'],
 ['Thi đua','Khen thưởng và kỷ luật, chờ duyệt/duyệt/từ chối, điểm cộng/trừ.'],
 ['Tuyển sinh','20 hồ sơ/trường đủ 5 trạng thái. Có hồ sơ được nhận nhưng chưa nhập học và hồ sơ đã liên kết tài khoản.'],
 ['Chuyển trường','5 hồ sơ đủ PENDING/APPROVED/REJECTED/CANCELLED/ACCEPTED. Hồ sơ ACCEPTED được xử lý bằng service thật và học sinh đã sang CS2.'],
 ['Tệp, học liệu, hồ sơ','PDF thật có thể xem/tải, tài liệu riêng/chia sẻ, lịch sử tải thành công/thất bại. Hồ sơ học sinh đủ loại và tệp bài tập.'],
 ['Thư viện','18 đầu sách/trường, có sách hết khả dụng. Mượn/đã trả/quá hạn/mất, số khả dụng khớp phiếu mượn.'],
 ['Thiết bị, CSVC','AVAILABLE/IN_USE/MAINTENANCE/RETIRED, yêu cầu sửa đủ 4 trạng thái và độ ưu tiên. Mượn phòng/thiết bị chờ duyệt/duyệt/từ chối/đã trả.'],
 ['Tin nhắn, thông báo, lịch','Hội thoại có trả lời và chưa đọc, thông báo hệ thống/cụm/trường/lớp và riêng phụ huynh, sự kiện quá khứ/tương lai.'],
 ['Gói dịch vụ, hỗ trợ','PREMIUM/BASIC/FREE, có gói hết hạn. Hóa đơn đã trả/chưa trả/hủy. Support ticket đủ trạng thái, loại và ưu tiên.'],
 ['Biểu mẫu, nhật ký, tác vụ','3 loại biểu mẫu, phiên bản triển khai, nhật ký nhiều hành động. Job QUEUED/RUNNING/SUCCEEDED/FAILED/CANCELLED/SKIPPED. Không tự khởi chạy worker gửi thư.'],
 ['Tích hợp cần cấu hình riêng','Email/SMS/Zalo/Push, Google/SSO và VNPay thật chưa kết nối. Không dùng tên người hoặc dữ liệu thật. Số điện thoại +999 là dữ liệu giả.'],
];

async function pdfBuffer() {
  return new Promise((resolve,reject)=>{
    const doc=new PDFDocument({size:'A4',margin:48}),chunks=[];
    doc.on('data',chunk=>chunks.push(chunk));doc.on('end',()=>resolve(Buffer.concat(chunks)));doc.on('error',reject);
    doc.font(path.resolve(__dirname,'../../src/config/resources/fonts/NotoSans.ttf')).fontSize(20).text('EduMoet DEMO - Học liệu Toán');
    doc.moveDown().fontSize(12).text('Tệp giả lập dùng để kiểm thử xem trước, tải xuống và phân quyền.\n\nBài toán: Khảo sát hàm số f(x) = x³ − 3x.\nĐạo hàm: f′(x) = 3x² − 3.\nĐiểm tới hạn: x = −1, x = 1.\n\nNội dung tiếng Việt: học sinh, giáo viên, phụ huynh, học phí quá hạn.');doc.end();
  });
}
async function seedDataset(container,options={}) {
  const now=new Date(options.now||Date.now()),year=now.getUTCMonth()>=7?now.getUTCFullYear():now.getUTCFullYear()-1;
  const ctx={...container,now,year,yearName:`${year}-${year+1}`,yearStart:new Date(Date.UTC(year,7,1)),yearEnd:new Date(Date.UTC(year+1,6,31,23,59,59)),month:now.toISOString().slice(0,7),password:options.password||'Demo@123456789!',studentsPerClass:options.studentsPerClass||30,frontend:options.frontend||'http://127.0.0.1:5175',accounts:[],mfa:[]};
  ctx.ObjectId=container.models.user.db.base.Types.ObjectId;
  ctx.date=days=>new Date(now.getTime()+days*86400000);
  ctx.create=(key,doc)=>container.models[key].create(doc);
  ctx.insert=(key,docs)=>docs.length?container.models[key].insertMany(docs):[];
  ctx.account=async(email,name,role,extra={})=>{
    const item=await ctx.create('user',{email,name,role,password:ctx.passwordHash,authProvider:'password',phone:`+99900${String(ctx.accounts.length+1).padStart(7,'0')}`,...extra});
    ctx.accounts.push({email,name,role,schoolId:item.schoolId?String(item.schoolId):'',status:item.status,password:ctx.password});return item;
  };
  ctx.asset=async(unit,actor,purpose,name,buffer,mimeType)=>{
    const item=await ctx.create('file-asset',{schoolId:unit.school._id,uploadedBy:actor._id,purpose,originalName:name,mimeType,sizeBytes:buffer.length,sha256:createHash('sha256').update(buffer).digest('hex'),driver:'local',key:`${unit.school._id}/demo/${randomUUID()}`,status:'READY'});
    await container.services['file-storage'].adapter('local').put({...item.toObject(),buffer});
    await container.models.school.updateOne({_id:unit.school._id},{$inc:{storageUsedBytes:buffer.length},$set:{storageUsageReconciledAt:new Date()}});return item;
  };
  ctx.pdf=await pdfBuffer();
  await seedCore(ctx);console.log('DEMO academic records ready');
  await seedLearning(ctx);console.log('DEMO exams, assignments, files and school activities ready');
  await seedOperations(ctx);console.log('DEMO finance and operations ready');
  const verified=await verifyDataset(container);
  const manifest={version:1,generatedAt:now.toISOString(),year:ctx.yearName,frontend:ctx.frontend,studentsPerClass:ctx.studentsPerClass,...verified,schools:ctx.schools.map(u=>({id:String(u.school._id),code:u.school.code,name:u.school.name})),accounts:ctx.accounts,mfa:ctx.mfa,transfers:ctx.transfers,scenarios};
  return manifest;
}
async function exportDataset(container,manifest,outputDir,{snapshot=true}={}) {
  await fs.mkdir(outputDir,{recursive:true});
  const {EJSON}=container.models.user.db.base.mongo.BSON;
  if(snapshot){
    const collectionsDir=path.join(outputDir,'collections');await fs.mkdir(collectionsDir,{recursive:true});
    for(const [key,model] of Object.entries(container.models)) {
      const docs=await model.collection.find({}).toArray();
      await fs.writeFile(path.join(collectionsDir,`${key}.json`),EJSON.stringify(docs,null,2,{relaxed:false}));
    }
  }
  await fs.writeFile(path.join(outputDir,'manifest.json'),JSON.stringify(manifest,null,2));
  const csv=rows=>rows.map(row=>row.map(v=>`"${String(v??'').replaceAll('"','""')}"`).join(',')).join('\r\n');
  await fs.writeFile(path.join(outputDir,'tai-khoan-demo.csv'),'\uFEFF'+csv([['Email','Họ tên','Vai trò','Trường ID','Trạng thái','Mật khẩu'],...manifest.accounts.map(a=>[a.email,a.name,a.role,a.schoolId,a.status,a.password])]));
  const accounts=[['superadmin@demo.invalid','Quản trị hệ thống'],['cum1@demo.invalid','Quản lý cụm 1'],['cum2@demo.invalid','Quản lý cụm 2'],['hieutruong@cs1.demo.invalid','BGH CS1'],['giaovu@cs1.demo.invalid','Giáo vụ'],['gvtoan@cs1.demo.invalid','GV Toán, được giao 12A1/12A2'],['gvtoan2@cs1.demo.invalid','GV Toán nhóm 12A3'],['gvcn12a1@cs1.demo.invalid','GVCN 12A1'],['ketoan@cs1.demo.invalid','Kế toán'],['thuthu@cs1.demo.invalid','Thủ thư'],['hs001@cs1.demo.invalid','HS 12A1, chưa làm bài'],['ph001@cs1.demo.invalid','Phụ huynh 2 con, khác lớp'],['chixem@cs1.demo.invalid','Chỉ xem'],['taohoclieu@cs1.demo.invalid','Chỉ tạo học liệu'],['chuaphancong@cs1.demo.invalid','GV chưa có lớp'],['suspended@cs1.demo.invalid','Tài khoản bị khóa'],['doimatkhau@cs1.demo.invalid','Buộc đổi mật khẩu'],['mfa@cs1.demo.invalid','Bật xác thực hai bước'],['hieutruong@cs2.demo.invalid','BGH trường cùng cụm'],['hieutruong@cs3.demo.invalid','BGH trường khác cụm'],['hieutruong@cs4.demo.invalid','BGH trường mới chưa có HS']];
  const guide=[
    '# Bộ dữ liệu kiểm thử EduMoet', '', `Ngày tạo: ${manifest.generatedAt}. Năm học ${manifest.year}.`,
    `Local: ${manifest.frontend}/login.`, '',
    `Có ${manifest.collections} collection và ${manifest.totalDocuments.toLocaleString('vi-VN')} bản ghi. Tất cả tên, email, số điện thoại và hồ sơ đều giả lập.`, '',
    '## Tài khoản dùng nhanh', '', `Mật khẩu ban đầu dùng chung: \`${manifest.accounts[0].password}\`.`, '',
    '| Email | Dùng để kiểm thử |','| --- | --- |',...accounts.map(([email,purpose])=>`| ${email} | ${purpose} |`),'',
    'CS1/CS2 cùng cụm 1. CS3/CS4 thuộc cụm 2. Đổi cs1 thành cs2/cs3 để thử cùng vai trò ở trường khác. Danh sách đầy đủ nằm trong tai-khoan-demo.csv.', '',
    'Tài khoản MFA có secret/URI riêng trong manifest.json, mục mfa. Có thể thêm vào ứng dụng Authenticator. Tài khoản suspended/inactive/pending phải bị chặn đăng nhập.', '',
    '## Cách chạy và lưu dữ liệu', '',
    'Backend: cd ExpressJS rồi chạy npm run demo:full. Frontend: cd ReactJS rồi chạy npm run demo:full. Hai tiến trình chỉ lắng nghe trên máy local.', '',
    'MongoDB riêng chạy ở 127.0.0.1:27028, database edumoet_demo. Dữ liệu và tệp lưu trong ExpressJS/.demo-data/comprehensive-v2. Dừng và chạy lại backend giữ các thay đổi đã test. Không chạy đồng thời hai backend demo trên cùng thư mục hoặc cổng.', '',
    'collections/*.json là ảnh chụp EJSON tại lúc tạo bộ dữ liệu, chưa chứa những thay đổi bạn thực hiện sau đó. Đây là dữ liệu thô để kiểm tra/khôi phục bằng công cụ MongoDB, không phải file Excel để import trên giao diện.', '',
    '## Kịch bản kiểm thử', '',...manifest.scenarios.flatMap(([name,detail],i)=>[`${i+1}. **${name}**: ${detail}`,'']),
    '## Số lượng theo collection', '', '| Collection | Bản ghi |','| --- | ---: |',...Object.entries(manifest.counts).map(([key,count])=>`| ${key} | ${count} |`),'',
    '## Kiểm tra dữ liệu đã chạy', '', ...Object.entries(manifest.checks).map(([key,count])=>`- ${key}: ${count.toLocaleString('vi-VN')}`), '',
    'Đã kiểm tra tham chiếu, công thức điểm, đối chiếu phiếu thu/số dư, các mục học phí, cấu trúc đề, trùng lịch, tồn sách và tệp thật. Không thay thế kiểm thử nghiệp vụ do người dùng thực hiện.',
  ];
  await fs.writeFile(path.join(outputDir,'HUONG-DAN-TEST.md'),guide.join('\n'),'utf8');
}
module.exports={seedDataset,exportDataset};
