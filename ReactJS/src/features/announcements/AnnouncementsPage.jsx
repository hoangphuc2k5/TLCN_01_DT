import { useEffect, useState } from 'react';
import { Alert, Button, Form, Input, List, Modal, Popconfirm, Space, Table, Tabs, Tag, message } from 'antd';
import { useOutletContext } from 'react-router-dom';
import dayjs from 'dayjs';
import { useSelector } from 'react-redux';
import { createAnnouncementApi, deleteAnnouncementApi, getAnnouncementsApi } from '../../services/api.service';
import { can, sameId } from '../../utils/permissions';
import { ROLES } from '../../constants/roles';

const AnnouncementsPage = () => {
  const { user } = useSelector((s) => s.auth);
  const canCreate = can(user, 'announcements', 'create');
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const notifications = useOutletContext();

  const load = async () => {
    const res = await getAnnouncementsApi();
    if (res?.EC === 0) setRows(res.data || []);
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div>
      <Tabs defaultActiveKey="personal" items={[
        { key: 'personal', label: 'Cá nhân', children: <section aria-label="Thông báo cá nhân">
        {notifications.error && <Alert type="error" message={notifications.error} />}
        <List
          dataSource={notifications.rows}
          pagination={notifications.rows.length > 5 ? { pageSize: 5 } : false}
          locale={{ emptyText: 'Chưa có thông báo cá nhân' }}
          renderItem={row => (
            <List.Item actions={row.isRead ? [] : [
              <Button key="read" onClick={() => notifications.markRead(row).catch(error => message.error(error.message))}>
                Đánh dấu đã đọc
              </Button>,
            ]}>
              <List.Item.Meta title={row.title} description={<span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{row.message}</span>} />
            </List.Item>
          )}
        />
      </section> },
      { key: 'system', label: 'Hệ thống', children: <section aria-label="Thông báo hệ thống">
      {canCreate && (
        <Button type="primary" style={{ marginBottom: 16 }} onClick={() => setOpen(true)}>
          Soạn thông báo
        </Button>
      )}
      <Table
        rowKey="_id"
        dataSource={rows}
        columns={[
          {
            title: 'Tiêu đề',
            dataIndex: 'title',
            render: (v, r) => (
              <Space>
                {r.isPinned ? <Tag color="blue">Ghim</Tag> : null}
                {v}
              </Space>
            ),
          },
          { title: 'Phạm vi', dataIndex: 'scope' },
          { title: 'Người gửi', render: (_, r) => r.createdBy?.name },
          {
            title: 'Ngày',
            dataIndex: 'createdAt',
            render: (v) => dayjs(v).format('DD/MM/YYYY HH:mm'),
          },
          {
            title: 'Thao tác',
            render: (_, r) => can(user, 'announcements', 'delete') && (user?.role === ROLES.SUPER_ADMIN || (user?.role === ROLES.CLUSTER_ADMIN && sameId(r.clusterId, user.clusterId)) || sameId(r.schoolId, user?.schoolId)) && (
              <Popconfirm
                title="Xóa thông báo?"
                onConfirm={async () => {
                  const res = await deleteAnnouncementApi(r._id);
                  if (res?.EC === 0) {
                    message.success(res.EM);
                    load();
                  } else message.error(res?.EM);
                }}
              >
                <Button size="small" danger>
                  Xóa
                </Button>
              </Popconfirm>
            ),
          },
        ]}
        expandable={{
          expandedRowRender: (r) => <div style={{ whiteSpace: 'pre-wrap' }}>{r.content}</div>,
        }}
      />
      </section> },
      ]} />
      <Modal open={open} title="Thông báo mới" onCancel={() => setOpen(false)} onOk={() => form.submit()}>
        <Form
          form={form}
          layout="vertical"
          onFinish={async (v) => {
            const res = await createAnnouncementApi(v);
            if (res?.EC === 0) {
              message.success(res.EM);
              setOpen(false);
              form.resetFields();
              load();
            } else message.error(res?.EM);
          }}
        >
          <Form.Item name="title" label="Tiêu đề" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="content" label="Nội dung" rules={[{ required: true }]}>
            <Input.TextArea rows={5} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default AnnouncementsPage;
