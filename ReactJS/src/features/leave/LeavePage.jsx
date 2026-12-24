import MakeupFields from './MakeupFields';
import TeacherAbsenceFields from './TeacherAbsenceFields';
import { useEffect, useMemo, useState } from 'react';
import { Button, Form, Input, Modal, Select, Space, Table, Tag, message } from 'antd';
import dayjs from 'dayjs';
import { useSelector } from 'react-redux';
import { createLeaveApi, getLeavesApi, reviewLeaveApi, cancelMakeupApi } from '../../services/api.service';
import { ROLES } from '../../constants/roles';
import { can } from '../../utils/permissions';
import { enumLabel } from '../../utils/enum-labels';

const TYPE_LABELS = {
  STUDENT_ABSENCE: 'Xin nghỉ học',
  TEACHER_ABSENCE: 'Xin nghỉ dạy / nghỉ phép',
  MAKEUP_CLASS: 'Đề xuất dạy bù',
};

const leaveTypeOptionsByRole = (role) => {
  switch (role) {
    case ROLES.STUDENT:
    case ROLES.PARENT:
      return [{ value: 'STUDENT_ABSENCE', label: 'Xin nghỉ học' }];
    case ROLES.SUBJECT_TEACHER:
    case ROLES.HOMEROOM_TEACHER:
      return [
        { value: 'TEACHER_ABSENCE', label: 'Xin nghỉ dạy' },
        { value: 'MAKEUP_CLASS', label: 'Đề xuất dạy bù' },
      ];
    case ROLES.ACADEMIC_AFFAIRS:
    case ROLES.SCHOOL_ADMIN:
    case ROLES.ACCOUNTANT:
    case ROLES.LIBRARIAN:
      return [{ value: 'TEACHER_ABSENCE', label: 'Xin nghỉ phép' }];
    default:
      return [];
  }
};

const LeavePage = () => {
  const { user } = useSelector((s) => s.auth);
  const canReview = [
    ROLES.SCHOOL_ADMIN,
    ROLES.ACADEMIC_AFFAIRS,
    ROLES.HOMEROOM_TEACHER,
    ROLES.CLUSTER_ADMIN,
  ].includes(user?.role) && can(user, 'leave', 'execute');
  const typeOptions = useMemo(() => leaveTypeOptionsByRole(user?.role), [user?.role]);
  const canCreate = typeOptions.length > 0 && can(user, 'leave', 'create');
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(false);
  const [selectedType, setSelectedType] = useState(typeOptions[0]?.value);
  const [form] = Form.useForm();
  const [cancelForm] = Form.useForm();
  const [rejectForm] = Form.useForm();
  const [cancelTarget, setCancelTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [makeupRefresh, setMakeupRefresh] = useState(0);
  const isTeacher = [ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER].includes(user?.role);

  const load = async () => {
    const res = await getLeavesApi();
    if (res?.EC === 0) setRows(res.data || []);
  };

  useEffect(() => {
    load();
  }, []);

  const childrenOptions = (user?.parentOf || []).map((c) => ({
    value: typeof c === 'object' ? c._id : c,
    label: typeof c === 'object' ? c.name : c,
  }));

  return (
    <div>
      {canCreate && (
        <Button
          type="primary"
          style={{ marginBottom: 16 }}
          onClick={() => {
            const defaultType = typeOptions[0]?.value;
            setSelectedType(defaultType);
            form.resetFields();
            form.setFieldsValue({ type: defaultType });
            setOpen(true);
          }}
        >
          Gửi đơn
        </Button>
      )}
      <Table
        rowKey="_id"
        scroll={{ x: 'max-content' }}
        dataSource={rows}
        columns={[
          {
            title: 'Loại',
            dataIndex: 'type',
            render: (v) => TYPE_LABELS[v] || v,
          },
          { title: 'Người gửi', render: (_, r) => r.requesterId?.name },
          { title: 'Học sinh', render: (_, r) => r.studentId?.name || '—' },
          { title: 'Lý do', dataIndex: 'reason' },
          { title: 'Phạm vi nghỉ', render: (_, r) => r.type !== 'TEACHER_ABSENCE' ? '—' : r.absenceScope === 'PERIODS'
            ? <div>{(r.absenceSlots || []).map((s, i) => <div key={i}>{dayjs(s.date).format('DD/MM/YYYY')} · Tiết {s.period} · {s.classId?.name} · {s.subjectId?.name}</div>)}</div>
            : 'Cả ngày / khoảng ngày' },
          { title: 'Lý do hủy', dataIndex: 'cancellationNote' },
          { title: 'Lịch bù', render: (_, r) => r.makeup ? <span>
            {r.makeup.classId?.name} · {r.makeup.subjectId?.name}<br />
            {dayjs(r.makeup.date).format('DD/MM/YYYY')} · Tiết {r.makeup.period} · {r.makeup.room || 'Chưa chọn phòng'}<br />
            Bù ngày {dayjs(r.makeup.originalDate).format('DD/MM/YYYY')}, tiết {r.makeup.originalPeriod}
          </span> : r.makeupProposal || '—' },
          {
            title: 'Từ ngày',
            dataIndex: 'fromDate',
            render: (v) => dayjs(v).format('DD/MM/YYYY'),
          },
          {
            title: 'Đến ngày',
            dataIndex: 'toDate',
            render: (v) => dayjs(v).format('DD/MM/YYYY'),
          },
          {
            title: 'TT',
            dataIndex: 'status',
            render: (v) => (
              <Tag color={v === 'APPROVED' ? 'green' : v === 'REJECTED' ? 'red' : 'gold'}>{enumLabel(v)}</Tag>
            ),
          },
          canReview
            ? {
                title: 'Duyệt',
                render: (_, r) =>
                  r.type === 'MAKEUP_CLASS' && r.status === 'APPROVED' && user?.role !== ROLES.HOMEROOM_TEACHER && (r.requesterId?._id || r.requesterId) !== user?._id ? (
                    <Button size="small" danger onClick={() => { cancelForm.resetFields(); setCancelTarget(r); }}>Hủy lịch bù</Button>
                  ) : r.status === 'PENDING' && (r.requesterId?._id || r.requesterId) !== user?._id ? (
                    <Space>
                      <Button
                        size="small"
                        type="primary"
                        onClick={async () => {
                          const res = await reviewLeaveApi(r._id, { status: 'APPROVED' });
                          if (res?.EC === 0) {
                            message.success(res.EM);
                            load();
                          } else message.error(res?.EM);
                        }}
                      >
                        Duyệt
                      </Button>
                      <Button
                        size="small"
                        danger
                        onClick={() => { rejectForm.resetFields(); setRejectTarget(r); }}
                      >
                        Từ chối
                      </Button>
                    </Space>
                  ) : null,
              }
            : {},
        ].filter((c) => c.title)}
      />
      <Modal open={!!cancelTarget} title="Hủy lịch dạy bù" okText="Đồng ý" okButtonProps={{ danger: true }} cancelText="Đóng" onCancel={() => setCancelTarget(null)} onOk={() => cancelForm.submit()}>
        <p>Lịch bù sẽ được gỡ khỏi lịch theo ngày. Giáo viên có thể gửi đề xuất mới cho tiết nghỉ này.</p>
        <Form form={cancelForm} layout="vertical" onFinish={async values => {
          const res = await cancelMakeupApi(cancelTarget._id, values);
          if (res?.EC === 0) { message.success('Đã hủy lịch bù'); setCancelTarget(null); load(); }
          else message.error(res?.EM);
        }}>
          <Form.Item name="note" label="Lý do hủy lịch" rules={[{ required: true, whitespace: true }]}><Input.TextArea maxLength={1000} /></Form.Item>
        </Form>
      </Modal>
      <Modal
        open={!!rejectTarget}
        title="Từ chối đơn từ"
        okText="Xác nhận từ chối"
        okButtonProps={{ danger: true }}
        cancelText="Đóng"
        onCancel={() => setRejectTarget(null)}
        onOk={() => rejectForm.submit()}
      >
        <p>Lý do từ chối sẽ được thông báo đến người gửi đơn.</p>
        <Form
          form={rejectForm}
          layout="vertical"
          onFinish={async values => {
            const res = await reviewLeaveApi(rejectTarget._id, { status: 'REJECTED', reviewNote: values.reviewNote });
            if (res?.EC === 0) { message.success('Đã từ chối đơn'); setRejectTarget(null); load(); }
            else message.error(res?.EM);
          }}
        >
          <Form.Item
            name="reviewNote"
            label="Lý do từ chối"
            rules={[{ required: true, whitespace: true, message: 'Vui lòng nhập lý do từ chối' }]}
          >
            <Input.TextArea rows={3} maxLength={500} placeholder="Nhập lý do từ chối để thông báo đến người gửi..." />
          </Form.Item>
        </Form>
      </Modal>
      <Modal open={open} title="Gửi đơn từ" confirmLoading={submitting} onCancel={() => { if (!submitting) setOpen(false); }} onOk={() => form.submit()}>
        <Form
          form={form}
          layout="vertical"
          disabled={submitting}
          onFinish={async (v) => {
            if (submitting) return;
            const today = dayjs().startOf('day');
            if (v.type === 'TEACHER_ABSENCE' && isTeacher && dayjs(v.fromDate).isBefore(today, 'day')) {
              form.setFields([{ name: 'fromDate', errors: ['Không thể xin nghỉ dạy vào ngày đã qua'] }]);
              return;
            }
            if (v.type === 'MAKEUP_CLASS' && dayjs(v.makeup?.date).isBefore(today, 'day')) {
              form.setFields([{ name: ['makeup', 'date'], errors: ['Ngày dạy bù không thể ở quá khứ'] }]);
              return;
            }
            const { makeupSource: _makeupSource, absenceChoices: _absenceChoices, absenceScope: _absenceScope, absenceSlots: _absenceSlots, ...payload } = v;
            if (v.type === 'MAKEUP_CLASS') { payload.fromDate = v.makeup?.date; payload.toDate = v.makeup?.date; }
            if (v.type === 'TEACHER_ABSENCE' && isTeacher) {
              payload.absenceScope = v.absenceScope || 'DAY';
              if (payload.absenceScope === 'PERIODS') { payload.absenceSlots = v.absenceSlots; payload.toDate = v.fromDate; }
            }
            setSubmitting(true);
            try {
              const res = await createLeaveApi(payload);
              if (res?.EC === 0) {
                message.success(res.EM);
                setOpen(false);
                form.resetFields();
                load();
              } else { message.error(res?.EM || 'Gửi đơn thất bại'); setMakeupRefresh(n => n + 1); }
            } catch {
              message.error('Gửi đơn thất bại. Vui lòng thử lại.'); setMakeupRefresh(n => n + 1);
            } finally { setSubmitting(false); }
          }}
        >
          <Form.Item name="type" label="Loại đơn" rules={[{ required: true }]}>
            <Select
              options={typeOptions}
              onChange={(v) => { setSelectedType(v); form.setFieldsValue({ makeup: undefined, makeupSource: undefined, absenceScope: 'DAY', absenceSlots: [], absenceChoices: [] }); }}
              disabled={typeOptions.length <= 1}
            />
          </Form.Item>
          {user?.role === ROLES.PARENT && (
            <Form.Item name="studentId" label="Con em" rules={[{ required: true }]}>
              <Select options={childrenOptions} />
            </Form.Item>
          )}
          <Form.Item name="reason" label="Lý do" rules={[{ required: true }]}>
            <Input.TextArea />
          </Form.Item>
          {selectedType === 'MAKEUP_CLASS' && <MakeupFields form={form} teacherId={user?._id} refresh={makeupRefresh} />}
          {selectedType === 'TEACHER_ABSENCE' && isTeacher && <TeacherAbsenceFields form={form} teacherId={user?._id} />}
          {selectedType !== 'MAKEUP_CLASS' && !(selectedType === 'TEACHER_ABSENCE' && isTeacher) && <>
          <Form.Item name="fromDate" label="Từ ngày" rules={[{ required: true }]}>
            <Input type="date" />
          </Form.Item>
          <Form.Item name="toDate" label="Đến ngày" rules={[{ required: true }]}>
            <Input type="date" />
          </Form.Item>
          </>}
        </Form>
      </Modal>
    </div>
  );
};

export default LeavePage;
