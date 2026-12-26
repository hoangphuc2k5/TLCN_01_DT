import { ROLES } from '../../constants/roles';
import { canVisit } from '../../utils/permissions';
import {
  AppstoreOutlined,
  AuditOutlined,
  BankOutlined,
  BarChartOutlined,
  BookOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  DollarOutlined,
  FileDoneOutlined,
  FileTextOutlined,
  FormOutlined,
  NotificationOutlined,
  ReadOutlined,
  RightOutlined,
  TeamOutlined,
  ToolOutlined,
  UserOutlined,
} from '@ant-design/icons';
import priorityDot from './assets/figma/priority-dot.svg';
import quickLinkDot from './assets/figma/quick-link-dot.svg';
import AttendanceTrendChart from './AttendanceTrendChart';

const metricIcons = {
  schools: <BankOutlined />,
  users: <TeamOutlined />,
  clusters: <AppstoreOutlined />,
  systemAnnouncements: <NotificationOutlined />,
  unpaid: <DollarOutlined />,
  students: <TeamOutlined />,
  attendanceRate: <CheckCircleOutlined />,
  classes: <ReadOutlined />,
  teachers: <UserOutlined />,
  pendingLeave: <FileTextOutlined />,
  assignments: <FormOutlined />,
  attendanceSessions: <CalendarOutlined />,
  gradeSheets: <FileDoneOutlined />,
  submitted: <CheckCircleOutlined />,
  paid: <CheckCircleOutlined />,
  overdue: <ClockCircleOutlined />,
  books: <BookOutlined />,
  loans: <BookOutlined />,
  facilities: <ToolOutlined />,
  subjects: <ReadOutlined />,
  invoices: <DollarOutlined />,
  children: <TeamOutlined />,
  grades: <BarChartOutlined />,
  leaveRequests: <FileTextOutlined />,
};

const roleContent = {
  [ROLES.SUPER_ADMIN]: {
    subtitle: 'Tổng quan vận hành nền tảng',
    metrics: [
      ['schools', 'Số trường', 'trường', 'TR'],
      ['users', 'Người dùng', 'tài khoản', 'ND'],
      ['clusters', 'Cụm trường', 'cụm', 'CT'],
      ['systemAnnouncements', 'Thông báo hệ thống', 'đang hoạt động', 'TB'],
    ],
    primary: 'activity', primaryTitle: 'Hoạt động quản trị gần đây',
    quickLinks: [['Trường học', '/schools'], ['Cụm trường', '/clusters'], ['Tài khoản', '/users'], ['Nhật ký hệ thống', '/audit-logs']],
  },
  [ROLES.CLUSTER_ADMIN]: {
    subtitle: 'Theo dõi trường và hoạt động trong cụm',
    metrics: [['schools', 'Trường trong cụm', 'trường', 'TR'], ['users', 'Người dùng', 'tài khoản', 'ND'], ['unpaid', 'Hóa đơn cần xử lý', 'hóa đơn', 'HD']],
    primary: 'schools', primaryTitle: 'Trường trong cụm', secondaryTitle: 'Cần theo dõi',
    highlights: [['unpaid', 'Hóa đơn chưa thanh toán', 'Học phí'], ['schools', 'Trường đang quản lý', 'Theo phạm vi cụm'], ['users', 'Tài khoản', 'Được phân quyền']],
    quickLinks: [['Trường trong cụm', '/schools'], ['Tài khoản', '/users'], ['Học phí', '/fees'], ['Báo cáo', '/school-comparison']],
  },
  [ROLES.SCHOOL_ADMIN]: {
    subtitle: 'Điều hành hoạt động nhà trường',
    metrics: [['students', 'Số học sinh', 'học sinh', 'HS'], ['attendanceRate', 'Chuyên cần hôm nay', '', 'CC', 'attendance'], ['classes', 'Số lớp học', 'lớp', 'LH'], ['teachers', 'Giáo viên', 'người', 'GV']],
    primary: 'attendance', primaryTitle: 'Chuyên cần trong 7 ngày gần nhất', secondaryTitle: 'Cần quan tâm',
    highlights: [['pendingLeave', 'Đơn xin nghỉ chờ duyệt', 'Đơn nghỉ phép'], ['unpaid', 'Công nợ học phí', 'Học phí'], ['teachers', 'Nhân sự toàn trường', 'Giáo viên & nhân viên']],
    quickLinks: [['Điểm danh', '/attendance'], ['Đơn xin nghỉ', '/leave'], ['Học phí', '/fees'], ['Lớp & môn', '/classes']],
  },
  [ROLES.ACADEMIC_AFFAIRS]: {
    subtitle: 'Theo dõi hồ sơ và tiến độ học vụ',
    metrics: [['students', 'Học sinh', 'học sinh', 'HS'], ['classes', 'Lớp học', 'lớp', 'LH'], ['pendingLeave', 'Đơn chờ duyệt', 'đơn', 'DX'], ['assignments', 'Bài tập', 'bài đang mở', 'BT', 'assignments']],
    primary: 'attendance', primaryTitle: 'Chuyên cần trong 7 ngày gần nhất', secondaryTitle: 'Nghiệp vụ cần xử lý',
    highlights: [['pendingLeave', 'Đơn xin nghỉ chờ duyệt', 'Hồ sơ cần kiểm tra'], ['pendingUploads', 'Bài tập chờ tải lên', 'Tình trạng đồng bộ', 'assignments'], ['assignments', 'Bài tập đang mở', 'Theo dữ liệu học vụ', 'assignments']],
    quickLinks: [['Hồ sơ học sinh', '/student-documents'], ['Lớp & môn', '/classes'], ['Thi online', '/exams'], ['Bài tập', '/assignments']],
  },
  [ROLES.SUBJECT_TEACHER]: {
    subtitle: 'Công việc giảng dạy và đánh giá',
    metrics: [['attendanceSessions', 'Buổi điểm danh', 'buổi', 'DD'], ['gradeSheets', 'Bảng điểm', 'bảng', 'BD'], ['assignments', 'Bài tập', 'bài', 'BT', 'assignments'], ['submitted', 'Đã nộp', 'lượt', 'DN', 'assignments']],
    primary: 'assignments', primaryTitle: 'Tiến độ bài tập', secondaryTitle: 'Truy cập nhanh',
    highlights: [['gradeSheets', 'Bảng điểm', 'Nhập / cập nhật điểm'], ['attendanceSessions', 'Buổi điểm danh', 'Lớp được phân công'], ['assignments', 'Bài tập', 'Bài được giao', 'assignments']],
    quickLinks: [['Môn học', '/courses'], ['Thời khóa biểu', '/timetable'], ['Giáo án', '/lesson-plans']],
  },
  [ROLES.HOMEROOM_TEACHER]: {
    subtitle: 'Theo dõi lớp chủ nhiệm và phối hợp phụ huynh',
    metrics: [['attendanceSessions', 'Buổi điểm danh', 'buổi', 'DD'], ['gradeSheets', 'Bảng điểm', 'bảng', 'BD'], ['attendanceRate', 'Chuyên cần hiện tại', '', 'CC', 'attendance'], ['assignments', 'Bài tập lớp', 'bài', 'BT', 'assignments']],
    primary: 'attendance', primaryTitle: 'Chuyên cần lớp', secondaryTitle: 'Theo dõi lớp',
    highlights: [['attendanceRate', 'Chuyên cần', 'Tỷ lệ ghi nhận', 'attendance'], ['gradeSheets', 'Bảng điểm', 'Theo dõi lớp'], ['assignments', 'Bài tập', 'Tiến độ nộp bài', 'assignments']],
    quickLinks: [['Môn học', '/courses'], ['Hạnh kiểm', '/conduct'], ['Sổ liên lạc', '/contact-book'], ['Sinh hoạt lớp', '/class-life']],
  },
  [ROLES.ACCOUNTANT]: {
    subtitle: 'Theo dõi các khoản thu và công nợ',
    metrics: [['unpaid', 'Chưa thanh toán', 'hóa đơn', 'CT'], ['paid', 'Đã thanh toán', 'hóa đơn', 'DT'], ['overdue', 'Quá hạn', 'hóa đơn', 'QH']],
    primary: 'fees', primaryTitle: 'Tình hình thu học phí', secondaryTitle: 'Ưu tiên xử lý',
    highlights: [['overdue', 'Hóa đơn quá hạn', 'Cần ưu tiên rà soát'], ['unpaid', 'Chưa thanh toán', 'Theo dõi công nợ'], ['paid', 'Đã thanh toán', 'Đối soát giao dịch']],
    quickLinks: [['Học phí', '/fees'], ['Hóa đơn', '/fees'], ['Báo cáo thu', '/school-comparison'], ['Thông tin thanh toán', '/fees']],
  },
  [ROLES.LIBRARIAN]: {
    subtitle: 'Theo dõi sách, lượt mượn và yêu cầu CSVC',
    metrics: [['books', 'Đầu sách', 'đầu sách', 'DS'], ['loans', 'Đang mượn', 'lượt', 'DM'], ['facilities', 'Yêu cầu CSVC', 'chờ duyệt', 'CS']],
    primary: 'library', primaryTitle: 'Hoạt động thư viện', secondaryTitle: 'Cần xử lý',
    highlights: [['facilities', 'Yêu cầu CSVC chờ duyệt', 'Mở danh sách yêu cầu'], ['loans', 'Sách đang được mượn', 'Theo dõi hạn trả'], ['books', 'Tổng đầu sách', 'Danh mục thư viện']],
    quickLinks: [['Thư viện', '/library'], ['Mượn / trả sách', '/library'], ['Cơ sở vật chất', '/facilities'], ['Yêu cầu chờ duyệt', '/facilities?status=PENDING']],
  },
  [ROLES.STUDENT]: {
    subtitle: 'Học tập, chuyên cần và các khoản cần theo dõi',
    metrics: [['subjects', 'Môn có điểm', 'môn', 'MH'], ['attendanceSessions', 'Buổi điểm danh', 'buổi', 'CC'], ['invoices', 'Hóa đơn', 'hóa đơn', 'HD']],
    primary: 'grades', primaryTitle: 'Kết quả học tập gần đây', secondaryTitle: 'Học phí & hóa đơn',
    quickLinks: [['Môn học', '/courses'], ['Thời khóa biểu', '/timetable'], ['Học phí', '/fees']],
  },
  [ROLES.PARENT]: {
    subtitle: 'Thông tin học tập và chăm sóc con em',
    metrics: [['children', 'Con em', 'học sinh', 'CE'], ['grades', 'Bảng điểm', 'bảng', 'BD'], ['invoices', 'Hóa đơn', 'hóa đơn', 'HD'], ['leaveRequests', 'Đơn đã gửi', 'đơn', 'NP']],
    primary: 'grades', primaryTitle: 'Kết quả học tập của các con', secondaryTitle: 'Thông tin cần theo dõi',
    quickLinks: [['Môn học', '/courses'], ['Học phí', '/fees'], ['Sổ liên lạc', '/contact-book']],
  },
};

const numberFormatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const moneyFormatter = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 });
const readStat = (stats, key) => stats.find((item) => item.key === key)?.value;
const formatNumber = (value) => (value == null ? '—' : numberFormatter.format(value));
const formatMoney = (value) => moneyFormatter.format(value || 0);
const statusText = (status) => ({ PAID: 'Đã thanh toán', PARTIAL: 'Đã thanh toán một phần', OVERDUE: 'Quá hạn' }[status] || 'Chưa thanh toán');
const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' });

function dailyAttendance(trend, today) {
  const firstDay = new Date(`${today}T00:00:00Z`);
  firstDay.setUTCDate(firstDay.getUTCDate() - 6);
  const start = firstDay.toISOString().slice(0, 10);
  return trend.filter(row => row.date >= start && row.date <= today && row.total > 0);
}

const metricValue = (metric, stats, analytics, todayRate) => {
  if (metric[4] === 'attendance') return metric[1] === 'Chuyên cần hôm nay' ? todayRate : analytics.attendance?.attendanceRate;
  if (metric[4] === 'assignments') return analytics.assignments?.[metric[0]];
  return readStat(stats, metric[0]);
};

const DashboardContent = ({ data, role, user, analytics = {}, activities = [], navigate }) => {
  const config = roleContent[role];
  const stats = data?.stats || [];
  if (!config) {
    const links = [['Môn học', '/courses'], ['Học liệu', '/materials'], ['Điểm danh', '/attendance'], ['Điểm số', '/grades'], ['Lớp & môn', '/classes'], ['Học phí', '/fees'], ['Thư viện', '/library']].filter(([, path]) => canVisit(user, path));
    return <main className="role-dashboard">
      <header className="dashboard-heading"><div><h1>Tổng quan</h1><p>Truy cập các chức năng theo quyền của tài khoản.</p></div></header>
      <section className="dashboard-panel dashboard-shortcuts">
        <h2>Truy cập nhanh</h2>
        <div className="dashboard-shortcut-list">{links.map(([label, path]) => <button key={path} type="button" onClick={() => navigate(path)}><span>{label}</span></button>)}</div>
        {!links.length && <EmptyState>Chưa có chức năng học vụ được cấp quyền.</EmptyState>}
      </section>
    </main>;
  }

  const today = localDate.format(new Date());
  const trend = dailyAttendance(analytics.attendance?.trend || [], today);
  const todayStats = trend.find(row => row.date === today);
  const todayRate = todayStats ? (todayStats.present + todayStats.late) * 100 / todayStats.total : null;
  const metrics = config.metrics.map((metric) => ({ metric, value: metricValue(metric, stats, analytics, todayRate) }));
  const totalCount = (key) => readStat(stats, key);

  const renderActivity = () => activities.length ? (
    <ol className="dashboard-activity-list">
      {activities.slice(0, 8).map((activity) => {
        const occurredAt = new Date(activity.createdAt);
        const action = String(activity.action || 'Hoạt động').replace(/[_-]+/g, ' ').toLocaleLowerCase('vi-VN');
        const resource = String(activity.resource || '').replace(/[_-]+/g, ' ').toLocaleLowerCase('vi-VN');
        return (
          <li className="dashboard-activity-item" key={activity._id}>
            <span className="dashboard-activity-icon" aria-hidden="true"><AuditOutlined /></span>
            <span className="dashboard-activity-copy"><strong>{activity.actorId?.name || 'Tài khoản hệ thống'}</strong><span>{action}{resource ? ` · ${resource}` : ''}</span></span>
            <time dateTime={activity.createdAt}>{Number.isNaN(occurredAt.getTime()) ? '—' : occurredAt.toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}</time>
          </li>
        );
      })}
    </ol>
  ) : <EmptyState>Chưa có hoạt động quản trị gần đây.</EmptyState>;

  const renderSchools = () => {
    const schools = data?.schools || [];
    return schools.length ? (
      <div className="dashboard-table-wrap"><table className="dashboard-table"><thead><tr><th>Tên trường</th><th>Mã</th><th>Trạng thái</th></tr></thead><tbody>{schools.slice(0, 5).map((school) => (
        <tr key={school._id || school.code}><td>{school.name}</td><td>{school.code || '—'}</td><td><span className="dashboard-status">{school.status || 'Đang hoạt động'}</span></td></tr>
      ))}</tbody></table></div>
    ) : <EmptyState>Chưa có trường trong phạm vi quản lý.</EmptyState>;
  };

  const renderAttendance = () => {
    if (!trend.length) return <EmptyState>Chưa có dữ liệu điểm danh trong khoảng thời gian này.</EmptyState>;
    return <div className="dashboard-chart-wrap">
      <div className="dashboard-chart-badge">{todayRate == null ? 'Hôm nay chưa có dữ liệu' : `${formatNumber(todayRate)}% hôm nay`}</div>
      <AttendanceTrendChart trend={trend} />
    </div>;
  };

  const renderAssignments = () => {
    const item = analytics.assignments;
    if (!item) return <EmptyState>Chưa có dữ liệu bài tập trong phạm vi tài khoản.</EmptyState>;
    const rows = [
      ['Bài tập được giao', item.assignments],
      ['Lượt đã nộp', item.submitted],
      ['Lượt đã chấm', item.graded],
      ['Lượt đang tải lên', item.pendingUploads],
    ];
    return <dl className="dashboard-stat-list">{rows.map(([label, value]) => (
      <div className="dashboard-stat-row" key={label}><dt>{label}</dt><dd>{formatNumber(value)}</dd></div>
    ))}</dl>;
  };

  const renderFees = () => {
    const fees = analytics.fees;
    if (!fees) return <EmptyState>Chưa có dữ liệu thu học phí trong phạm vi tài khoản.</EmptyState>;
    const overdueCount = totalCount('overdue') || 0;
    const collectionRate = Number(fees.collectionRate) || 0;
    const overdueRate = fees.invoiceCount ? (overdueCount / fees.invoiceCount) * 100 : 0;
    const rows = [
      ['Đã thu', `${formatMoney(fees.paid)} / ${formatMoney(fees.billed)}`, collectionRate, `${formatNumber(collectionRate)}% tổng phải thu`],
      ['Còn phải thu', `${formatMoney(fees.outstanding)} / ${formatMoney(fees.billed)}`, Math.max(0, 100 - collectionRate), `${formatNumber(Math.max(0, 100 - collectionRate))}% tổng phải thu`],
      ['Hóa đơn quá hạn', `${formatNumber(overdueCount)} / ${formatNumber(fees.invoiceCount)} hóa đơn`, overdueRate, `${formatNumber(overdueRate)}% số hóa đơn`],
    ];
    return <div className="dashboard-bars">{rows.map(([label, value, percent, detail]) => (
      <div className="dashboard-bar-row" key={label}>
        <div className="dashboard-bar-copy"><span>{label}</span><span className="dashboard-bar-meta">{value}</span></div>
        <div className="dashboard-bar-track" role="progressbar" aria-label={label} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(Math.min(100, Number(percent) || 0))}><span className="dashboard-bar-fill" style={{ width: `${Math.min(100, Number(percent) || 0)}%` }} /></div>
        <span className="dashboard-bar-baseline">{detail}</span>
      </div>
    ))}</div>;
  };

  const renderLibrary = () => {
    const rows = config.metrics.map((metric) => [metric[1], readStat(stats, metric[0]), metric[2]]);
    return <dl className="dashboard-stat-list">{rows.map(([label, value, unit]) => (
      <div className="dashboard-stat-row" key={label}><dt>{label}</dt><dd>{value == null ? '—' : `${formatNumber(value)} ${unit}`}</dd></div>
    ))}</dl>;
  };

  const renderGradeSummary = () => {
    const grades = analytics.grades;
    return <div>
      <dl className="dashboard-stat-list">
        <div className="dashboard-stat-row"><dt>Điểm trung bình</dt><dd>{formatNumber(grades.average)}</dd></div>
        <div className="dashboard-stat-row"><dt>Bảng điểm đã có điểm</dt><dd>{formatNumber(grades.scoredCount)} / {formatNumber(grades.sheetCount)}</dd></div>
        {(grades.distribution || []).map((item) => <div className="dashboard-stat-row" key={item.label}><dt>{item.label}</dt><dd>{formatNumber(item.value)}</dd></div>)}
      </dl>
    </div>;
  };

  const gradeRows = (data?.grades || []).slice(0, 5).map((grade) => ({
    student: grade.studentId?.name || '', subject: grade.subjectId?.name || 'Môn học', semester: grade.semester ? `Học kỳ ${grade.semester}` : '—',
    average: grade.average ?? null,
  }));
  const renderGrades = () => gradeRows.length ? (
    <div className="dashboard-table-wrap"><table className="dashboard-table"><thead><tr>{role === ROLES.PARENT && <th>Học sinh</th>}<th>Môn học</th><th>Học kỳ</th><th>Điểm TB</th></tr></thead><tbody>{gradeRows.map((grade, index) => <tr key={`${grade.student}-${grade.subject}-${index}`}>{role === ROLES.PARENT && <td>{grade.student || 'Con em'}</td>}<td>{grade.subject}</td><td>{grade.semester}</td><td className="dashboard-score">{grade.average == null ? '—' : formatNumber(grade.average)}</td></tr>)}</tbody></table></div>
  ) : <EmptyState>Chưa có kết quả học tập để hiển thị.</EmptyState>;

  const primaryRenderer = {
    activity: renderActivity,
    schools: renderSchools,
    attendance: renderAttendance,
    assignments: renderAssignments,
    fees: renderFees,
    library: renderLibrary,
    grades: renderGrades,
  }[config.primary];

  const highlights = config.highlights?.map(([key, label, detail, source]) => {
    const value = source === 'attendance' ? analytics.attendance?.attendanceRate : source === 'assignments' ? analytics.assignments?.[key] : readStat(stats, key);
    const path = { pendingLeave: '/leave', unpaid: '/fees', overdue: '/fees?status=OVERDUE', facilities: '/facilities?status=PENDING',
      schools: '/schools', gradeSheets: '/grades', attendanceSessions: '/attendance', attendanceRate: '/attendance', assignments: '/assignments' }[key];
    return { label, detail, value, path };
  }).filter((item) => item.value != null && (!item.path || canVisit(user, item.path))) || [];
  const invoices = [ROLES.STUDENT, ROLES.PARENT].includes(role) ? data?.invoices || [] : [];
  const invoiceHighlights = invoices.slice(0, 3).map((invoice) => ({
    label: invoice.title || 'Khoản thu học phí', detail: invoice.dueDate ? `Hạn ${new Date(invoice.dueDate).toLocaleDateString('vi-VN')}` : statusText(invoice.status),
    value: formatMoney(invoice.amount), overdue: invoice.status === 'OVERDUE' || invoice.status === 'UNPAID', path: '/fees',
  })).filter((item) => canVisit(user, item.path));
  const rightItems = invoiceHighlights.length ? invoiceHighlights : highlights;
  const quickLinks = config.quickLinks.filter(([, path]) => path && path !== '/dashboard' && canVisit(user, path));
  const secondaryRoute = {
    [ROLES.SUPER_ADMIN]: '/audit-logs',
    [ROLES.CLUSTER_ADMIN]: '/fees',
    [ROLES.SCHOOL_ADMIN]: '/leave',
    [ROLES.ACADEMIC_AFFAIRS]: '/assignments',
    [ROLES.SUBJECT_TEACHER]: '/assignments',
    [ROLES.HOMEROOM_TEACHER]: '/attendance',
    [ROLES.ACCOUNTANT]: '/fees',
    [ROLES.LIBRARIAN]: '/facilities',
    [ROLES.STUDENT]: '/fees',
    [ROLES.PARENT]: '/fees',
  }[role] || '/dashboard';
  const supplementalPanels = [
    [analytics.attendance && config.primary !== 'attendance', 'Thống kê chuyên cần', renderAttendance],
    [analytics.fees && config.primary !== 'fees', 'Thống kê học phí', renderFees],
    [analytics.grades, 'Thống kê học tập', renderGradeSummary],
    [analytics.assignments && config.primary !== 'assignments', 'Thống kê bài tập', renderAssignments],
  ].filter(([available]) => available);

  return (
    <main className="role-dashboard">
      <header className="dashboard-heading">
        <div><h1>Tổng quan</h1><p>{config.subtitle}</p></div>
        <span className="dashboard-data-label"><span />DỮ LIỆU TỪ HỆ THỐNG</span>
      </header>

      <section className="dashboard-metrics" aria-label="Chỉ số tổng quan">
        {metrics.map(({ metric, value }) => (
          <article className="dashboard-metric" key={metric[0]}>
            <div className="dashboard-metric-label"><span className="dashboard-metric-icon" aria-hidden="true">{metricIcons[metric[0]]}</span><span>{metric[1]}</span></div>
            <strong>{metric[0] === 'attendanceRate' ? value == null ? 'Chưa có dữ liệu' : `${formatNumber(value)}%` : formatNumber(value)}</strong>
            <small>{metric[2] || 'tỷ lệ'}</small>
          </article>
        ))}
      </section>

      {role === ROLES.SUPER_ADMIN ? (
        <section className="dashboard-panel dashboard-activity-panel">
          <div className="dashboard-panel-heading"><h2>{config.primaryTitle}</h2><button type="button" onClick={() => navigate('/audit-logs')}>Xem nhật ký <RightOutlined aria-hidden="true" /></button></div>
          {primaryRenderer()}
        </section>
      ) : (
        <section className="dashboard-panel-grid">
          <article className="dashboard-panel dashboard-primary-panel">
            <h2>{config.primaryTitle}</h2>
            {primaryRenderer()}
            <p className="dashboard-panel-caption">Số liệu theo phạm vi và quyền của tài khoản đang đăng nhập.</p>
          </article>
          <article className="dashboard-panel dashboard-secondary-panel">
            <div className="dashboard-panel-heading"><h2>{config.secondaryTitle}</h2>{canVisit(user, secondaryRoute) && <button type="button" onClick={() => navigate(secondaryRoute)}>Xem tất cả <RightOutlined aria-hidden="true" /></button>}</div>
            <div className="dashboard-highlight-list">
              {rightItems.length ? rightItems.map((item, index) => (
                <button className="dashboard-highlight" key={`${item.label}-${index}`} type="button" disabled={!canVisit(user, item.path || secondaryRoute)} onClick={() => navigate(item.path || secondaryRoute)}>
                  <img src={priorityDot} alt="" /><span className="dashboard-highlight-copy"><strong>{item.label}</strong><small>{item.detail}</small></span><b className={item.overdue ? 'is-priority' : ''}>{typeof item.value === 'string' ? item.value : formatNumber(item.value)}</b>
                </button>
              )) : <EmptyState>Không có mục cần theo dõi.</EmptyState>}
            </div>
          </article>
        </section>
      )}

      {supplementalPanels.length > 0 && <section className="dashboard-panel-grid" aria-label="Thống kê bổ sung">
        {supplementalPanels.map(([, title, render]) => <article className="dashboard-panel" key={title}><h2>{title}</h2>{render()}</article>)}
      </section>}

      {quickLinks.length > 0 && <section className="dashboard-panel dashboard-shortcuts">
        <h2>Truy cập nhanh</h2><p>Lối tắt theo nghiệp vụ của vai trò</p>
        <div className="dashboard-shortcut-list">{quickLinks.map(([label, path]) => (
          <button key={`${label}-${path}`} type="button" onClick={() => navigate(path)}><img src={quickLinkDot} alt="" /><span>{label}</span></button>
        ))}</div>
        <small>Số liệu trong các khu vực trên được tải từ API theo tài khoản hiện tại.</small>
      </section>}
    </main>
  );
};

const EmptyState = ({ children }) => <div className="dashboard-empty-state">{children}</div>;

export default DashboardContent;
