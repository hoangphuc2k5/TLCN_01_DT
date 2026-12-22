import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Form, Input, Modal, QRCode, Select, Space, Table, Tag, Typography, message } from 'antd';
import dayjs from 'dayjs';
import { enrollAdmissionApi, getAdmissionsApi, getClassesApi, getSchoolsApi, reviewAdmissionApi } from '../../services/api.service';
import PageShell from '../../components/layout/PageShell';
import AdmissionDialogs from './AdmissionDialogs';

const STATUS_COLORS = {
  SUBMITTED: 'gold',
  UNDER_REVIEW: 'blue',
  ACCEPTED: 'green',
  REJECTED: 'red',
  WAITLISTED: 'orange',
};

const STATUS_LABELS = {
  SUBMITTED: 'Đã nộp',
  UNDER_REVIEW: 'Đang xét duyệt',
  ACCEPTED: 'Nhận học',
  REJECTED: 'Từ chối',
  WAITLISTED: 'Danh sách chờ',
};

const AdmissionsPage = () => {
  const [rows, setRows] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [classes, setClasses] = useState([]);
  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewStatus, setReviewStatus] = useState(null);
  const [enrollTarget, setEnrollTarget] = useState(null);
  const [enrolling, setEnrolling] = useState(false);
  const [loading, setLoading] = useState(false);
  const [publicPageOpen, setPublicPageOpen] = useState(false);
  const [schools, setSchools] = useState([]);
  const [loadingSchools, setLoadingSchools] = useState(false);
  const [schoolCode, setSchoolCode] = useState();
  const qrContainer = useRef(null);
  const publicUrl = schoolCode
    ? new URL(`/admissions/apply?${new URLSearchParams({ schoolCode })}`, window.location.origin).href
    : '';
  const [form] = Form.useForm();
  const [enrollForm] = Form.useForm();

  const load = async () => {
    setLoading(true);
    try {
      const [r, c] = await Promise.all([getAdmissionsApi(), getClassesApi()]);
      if (r?.EC === 0) setRows(r.data || []);
      if (c?.EC === 0) setClasses(c.data || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const openPublicPage = async () => {
    setSchools([]);
    setSchoolCode(undefined);
    setLoadingSchools(true);
    setPublicPageOpen(true);
    try {
      const response = await getSchoolsApi({ status: 'ACTIVE' });
      if (response?.EC !== 0) {
        message.error(response?.EM || 'Không tải được danh sách trường');
        return;
      }
      const availableSchools = (response.data || []).filter(school => school.code);
      setSchools(availableSchools);
      if (availableSchools.length === 1) setSchoolCode(availableSchools[0].code);
    } catch {
      message.error('Không tải được danh sách trường');
    } finally {
      setLoadingSchools(false);
    }
  };

  const openReview = (row, status) => {
    form.resetFields();
    setReviewTarget(row);
    setReviewStatus(status);
  };

  const submitReview = async (values) => {
    const r = await reviewAdmissionApi(reviewTarget._id, { status: reviewStatus, reviewNote: values.reviewNote || '' });
    if (r?.EC === 0) {
      message.success('Đã cập nhật kết quả xét tuyển');
      setReviewTarget(null);
      load();
    } else {
      message.error(r?.EM || 'Không thể cập nhật');
    }
  };

  const receivingClasses = row => row ? classes.filter(c => c.status === 'ACTIVE' &&
    c.gradeLevel === row.requestedGrade &&
    String(c.schoolId?._id || c.schoolId) === String(row.schoolId?._id || row.schoolId)) : [];

  const openEnroll = (row) => {
    enrollForm.resetFields();
    const clean = (row.trackingCode || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    const cleanNum = (row.trackingCode || '').replace(/[^0-9]/g, '');
    const autoCode = `HS${dayjs().year()}-${cleanNum ? cleanNum.slice(-4) : clean ? clean.slice(-4) : Math.floor(1000 + Math.random() * 9000)}`;
    const gradeClasses = receivingClasses(row);
    enrollForm.setFieldsValue({
      name: row.applicantName,
      code: autoCode,
      dateOfBirth: row.dateOfBirth ? dayjs(row.dateOfBirth) : undefined,
      phone: row.guardianPhone,
        email: '',
      classId: gradeClasses[0]?._id,
    });
    setEnrollTarget(row);
  };

  const submitEnroll = async (values) => {
    setEnrolling(true);
    try {
      const payload = {
        name: values.name,
        code: values.code,
        email: values.email,
        phone: values.phone,
        role: 'STUDENT',
        classId: values.classId,
        dateOfBirth: values.dateOfBirth ? values.dateOfBirth.toISOString() : undefined,
      };
      const res = await enrollAdmissionApi(enrollTarget._id, payload);
      if (res?.EC === 0) {
        const temporaryPassword = res.data?.defaultPassword;
        if (temporaryPassword) {
          Modal.info({
            title: 'Đã tạo tài khoản học sinh',
            content: <div><p>Tài khoản: {values.email}</p><p>Mật khẩu tạm (chỉ hiển thị lần này): <Typography.Text copyable code>{temporaryPassword}</Typography.Text></p><p>Hãy gửi riêng mật khẩu cho học sinh và yêu cầu đổi sau khi đăng nhập.</p></div>,
          });
        } else message.success(`Hồ sơ đã được liên kết với tài khoản học sinh ${values.email}.`);
        setEnrollTarget(null);
        await load();
      } else {
        message.error(res?.EM || 'Không thể tạo tài khoản học sinh');
      }
    } finally {
      setEnrolling(false);
    }
  };

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(r =>
      (r.trackingCode || '').toLowerCase().includes(q) ||
      (r.applicantName || '').toLowerCase().includes(q)
    );
  }, [rows, searchQuery]);

  const reviewModalTitle = {
    UNDER_REVIEW: 'Tiếp nhận hồ sơ',
    ACCEPTED: 'Nhận học',
    REJECTED: 'Từ chối hồ sơ',
  }[reviewStatus] || 'Xét duyệt';

  const downloadQr = () => {
    const canvas = qrContainer.current?.querySelector('canvas');
    if (!canvas) return;
    // Keep the white quiet zone in the exported image.
    const padding = Math.ceil(canvas.width / 5);
    const image = document.createElement('canvas');
    image.width = canvas.width + padding * 2;
    image.height = canvas.height + padding * 2;
    const context = image.getContext('2d');
    if (!context) return;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, image.width, image.height);
    context.drawImage(canvas, padding, padding);
    const link = document.createElement('a');
    link.download = 'edumoet-tuyen-sinh.png';
    link.href = image.toDataURL('image/png');
    link.click();
  };

  return (
    <PageShell
      title="Tuyển sinh"
      description="Theo dõi hồ sơ, lọc theo trạng thái và xử lý kết quả tuyển sinh."
      actions={<Button onClick={openPublicPage}>Trang đăng ký tuyển sinh</Button>}
    >
      <Space style={{ marginBottom: 16 }} wrap>
        <Select
          style={{ width: 180 }}
          aria-label="Lọc theo trạng thái" placeholder="Lọc theo trạng thái"
          allowClear
          options={[
            { value: 'SUBMITTED', label: 'Đã nộp' },
            { value: 'UNDER_REVIEW', label: 'Đang xét duyệt' },
            { value: 'ACCEPTED', label: 'Nhận học' },
            { value: 'REJECTED', label: 'Từ chối' },
            { value: 'WAITLISTED', label: 'Danh sách chờ' },
          ]}
          onChange={value =>
            getAdmissionsApi(value ? { status: value } : undefined)
              .then(r => r?.EC === 0 && setRows(r.data || []))
          }
        />
        <Input.Search
          placeholder="Tìm mã hồ sơ hoặc tên học sinh..."
          style={{ width: 280 }}
          allowClear
          onChange={event => setSearchQuery(event.target.value)}
          onSearch={value => setSearchQuery(value || '')}
        />
        <Button onClick={load}>Làm mới</Button>
      </Space>
      <Table
        rowKey="_id"
        loading={loading}
        dataSource={filteredRows}
        columns={[
          { title: 'Mã hồ sơ', dataIndex: 'trackingCode' },
          { title: 'Học sinh', dataIndex: 'applicantName' },
          { title: 'Khối', dataIndex: 'requestedGrade' },
          { title: 'Ghi chú duyệt', dataIndex: 'reviewNote', render: v => v || '—' },
          {
            title: 'Trạng thái',
            dataIndex: 'status',
            render: v => <Tag color={STATUS_COLORS[v]}>{STATUS_LABELS[v] || v}</Tag>,
          },
          {
            title: 'Thao tác',
            render: (_, r) => (
              <Space>
                {r.status === 'SUBMITTED' && (
                  <Button size="small" onClick={() => openReview(r, 'UNDER_REVIEW')}>
                    Tiếp nhận
                  </Button>
                )}
                {['SUBMITTED', 'UNDER_REVIEW'].includes(r.status) && (
                  <>
                    <Button size="small" type="primary" onClick={() => openReview(r, 'ACCEPTED')}>
                      Nhận học
                    </Button>
                    <Button size="small" danger onClick={() => openReview(r, 'REJECTED')}>
                      Từ chối
                    </Button>
                  </>
                )}
                {r.status === 'ACCEPTED' && !r.enrolledStudentId && (
                  <Button
                    size="small"
                    type="primary"
                    style={{ background: '#2e7d32', borderColor: '#2e7d32' }}
                    onClick={() => openEnroll(r)}
                  >
                    Tạo tài khoản học sinh
                  </Button>
                )}
                {r.enrolledStudentId && <Tag color="green">Đã tạo: {r.enrolledStudentId.code || r.enrolledStudentId.email}</Tag>}
              </Space>
            ),
          },
        ]}
      />
      <AdmissionDialogs reviewTarget={reviewTarget} reviewModalTitle={reviewModalTitle} reviewStatus={reviewStatus} setReviewTarget={setReviewTarget} form={form} submitReview={submitReview} enrollTarget={enrollTarget} setEnrollTarget={setEnrollTarget} enrolling={enrolling} enrollForm={enrollForm} submitEnroll={submitEnroll} classes={receivingClasses(enrollTarget)} />
      <Modal title="Trang đăng ký tuyển sinh" open={publicPageOpen} onCancel={() => setPublicPageOpen(false)} footer={null}>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Select
            aria-label="Trường tuyển sinh"
            placeholder="Chọn trường để tạo liên kết và mã QR"
            value={schoolCode}
            onChange={setSchoolCode}
            loading={loadingSchools}
            disabled={loadingSchools}
            options={schools.map(school => ({ value: school.code, label: `${school.name} (${school.code})` }))}
            style={{ width: '100%' }}
            showSearch
            optionFilterProp="label"
          />
          {publicUrl && <>
            <div ref={qrContainer}>
              <QRCode value={publicUrl} size={224} bgColor="#fff" />
            </div>
            <Typography.Text copyable style={{ overflowWrap: 'anywhere' }}>{publicUrl}</Typography.Text>
            <Space wrap>
              <Button type="primary" href={publicUrl} target="_blank" rel="noopener noreferrer">Mở trang đăng ký</Button>
              <Button onClick={downloadQr}>Tải mã QR (PNG)</Button>
            </Space>
          </>}
        </Space>
      </Modal>
    </PageShell>
  );
};

export default AdmissionsPage;
