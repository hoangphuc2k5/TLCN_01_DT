import { useEffect, useState } from 'react';
import { Alert, Button, Form, Input, Modal, Select, Skeleton, Space, Table, Tag, message } from 'antd';
import dayjs from 'dayjs';
import { useSelector } from 'react-redux';
import { useSearchParams } from 'react-router-dom';
import { createFacilityApi, getFacilitiesApi, reviewFacilityApi } from '../../services/api.service';
import { can } from '../../utils/permissions';
import { ROLES } from '../../constants/roles';
import { enumLabel } from '../../utils/enum-labels';

const FacilitiesPage = () => {
  const { user } = useSelector((s) => s.auth);
  const canRequest = can(user, 'facilities', 'create');
  const canReview = can(user, 'facilities', 'execute') && [ROLES.LIBRARIAN, ROLES.SCHOOL_ADMIN, ROLES.ACADEMIC_AFFAIRS].includes(
    user?.role
  );
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || undefined;
  const [result, setResult] = useState(null);
  const [revision, setRevision] = useState(0);
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();

  const load = () => setRevision(value => value + 1);

  useEffect(() => {
    let active = true;
    getFacilitiesApi({ status }).then(res => {
      if (res?.EC !== 0) throw new Error(res?.EM || 'Không tải được yêu cầu cơ sở vật chất');
      if (active) setResult({ status, revision, rows: res.data || [] });
    }).catch(error => { if (active) setResult({ status, revision, error: error.message }); });
    return () => { active = false; };
  }, [status, revision]);
  const loading = result?.status !== status || result?.revision !== revision;

  return (
    <div>
      {canRequest && (
        <Button type="primary" style={{ marginBottom: 16 }} onClick={() => setOpen(true)}>
          Đăng ký mượn
        </Button>
      )}
      <Select allowClear aria-label="Lọc trạng thái yêu cầu" placeholder="Tất cả trạng thái" value={status} style={{ minWidth: 190, marginBottom: 16 }}
        options={['PENDING', 'APPROVED', 'REJECTED', 'RETURNED'].map(value => ({ value, label: value === 'PENDING' ? 'Chờ duyệt' : enumLabel(value) }))}
        onChange={value => setParams(current => { const next = new URLSearchParams(current); if (value) next.set('status', value); else next.delete('status'); return next; })} />
      {loading ? <Skeleton active /> : result.error ? <Alert type="error" message={result.error} /> : <Table
        rowKey="_id"
        dataSource={result.rows}
        columns={[
          { title: 'Loại', dataIndex: 'itemType', render: enumLabel },
          { title: 'Tên', dataIndex: 'itemName' },
          { title: 'Người mượn', render: (_, r) => r.requesterId?.name },
          {
            title: 'Từ',
            dataIndex: 'from',
            render: (v) => dayjs(v).format('DD/MM/YYYY HH:mm'),
          },
          {
            title: 'Đến',
            dataIndex: 'to',
            render: (v) => dayjs(v).format('DD/MM/YYYY HH:mm'),
          },
          {
            title: 'TT',
            dataIndex: 'status',
            render: (v) => <Tag>{enumLabel(v)}</Tag>,
          },
          canReview
            ? {
                title: 'Duyệt',
                render: (_, r) =>
                  r.status === 'PENDING' && (r.requesterId?._id || r.requesterId) !== user?._id ? (
                    <Space>
                      <Button
                        size="small"
                        type="primary"
                        onClick={async () => {
                          const res = await reviewFacilityApi(r._id, { status: 'APPROVED' });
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
                        onClick={async () => {
                          const res = await reviewFacilityApi(r._id, { status: 'REJECTED' });
                          if (res?.EC === 0) {
                            message.success(res.EM);
                            load();
                          } else message.error(res?.EM);
                        }}
                      >
                        Từ chối
                      </Button>
                    </Space>
                  ) : r.status === 'APPROVED' && !dayjs().isBefore(dayjs(r.from)) ? (
                    <Button
                      size="small"
                      onClick={async () => {
                        const res = await reviewFacilityApi(r._id, {
                          status: 'RETURNED',
                          conditionOnReturn: 'OK',
                        });
                        if (res?.EC === 0) {
                          message.success(res.EM);
                          load();
                        } else message.error(res?.EM);
                      }}
                    >
                      Xác nhận trả
                    </Button>
                  ) : null,
              }
            : {},
        ].filter((c) => c.title)}
      />}
      <Modal open={open} title="Mượn phòng / thiết bị" onCancel={() => setOpen(false)} onOk={() => form.submit()}>
        <Form
          form={form}
          layout="vertical"
          onFinish={async (v) => {
            const res = await createFacilityApi({
              ...v,
              from: new Date(v.from).toISOString(),
              to: new Date(v.to).toISOString(),
            });
            if (res?.EC === 0) {
              message.success(res.EM);
              setOpen(false);
              form.resetFields();
              load();
            } else message.error(res?.EM);
          }}
        >
          <Form.Item name="itemType" label="Loại" initialValue="ROOM">
            <Select
              options={[
                { value: 'ROOM', label: 'Phòng' },
                { value: 'EQUIPMENT', label: 'Thiết bị' },
              ]}
            />
          </Form.Item>
          <Form.Item name="itemName" label="Tên" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="from" label="Từ" rules={[{ required: true }]}>
            <Input type="datetime-local" />
          </Form.Item>
          <Form.Item name="to" label="Đến" rules={[{ required: true }]}>
            <Input type="datetime-local" />
          </Form.Item>
          <Form.Item name="note" label="Ghi chú">
            <Input.TextArea />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default FacilitiesPage;
