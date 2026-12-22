import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Form, Input, Modal, Select, Space, Table, Tabs, Tag, message } from 'antd';
import dayjs from 'dayjs';
import { getMessagesApi, getUserDirectoryApi, markMessageReadApi, openMessageRealtime, sendMessageApi } from '../../services/api.service';

const MessagesPage = () => {
  const [inbox, setInbox] = useState([]);
  const [sent, setSent] = useState([]);
  const [users, setUsers] = useState([]);
  const [open, setOpen] = useState(false);
  const [realtimeStatus, setRealtimeStatus] = useState('CONNECTING');
  const cursorRef = useRef('');
  const seenIdsRef = useRef(new Set());
  const [form] = Form.useForm();

  const advanceCursor = useCallback((candidate) => {
    if (!candidate) return;
    const next = String(candidate);
    const current = cursorRef.current ? String(cursorRef.current) : '';
    if (!current || (next.length === 24 && current.length === 24 ? next > current : next !== current)) {
      cursorRef.current = next;
    }
  }, []);

  const load = useCallback(async () => {
    const [i, s] = await Promise.all([
      getMessagesApi({ box: 'inbox' }),
      getMessagesApi({ box: 'sent' }),
    ]);
    const inboxRows = i?.EC === 0 ? (i.data || []) : [];
    const sentRows = s?.EC === 0 ? (s.data || []) : [];
    if (i?.EC === 0) setInbox(inboxRows);
    if (s?.EC === 0) setSent(sentRows);
    const seen = new Set();
    let newest = null;
    for (const m of [...inboxRows, ...sentRows]) {
      if (m?._id) seen.add(String(m._id));
      if (!newest || new Date(m.createdAt) > new Date(newest.createdAt)) newest = m;
    }
    seenIdsRef.current = seen;
    if (newest?._id) advanceCursor(newest._id);
  }, [advanceCursor]);

  useEffect(() => {
    let stopRealtime; let disposed = false;
    (async () => {
      const [u] = await Promise.all([
        getUserDirectoryApi(),
        load(),
      ]);
      if (disposed) return;
      if (u?.EC === 0) setUsers(u.data || []);
      stopRealtime = openMessageRealtime({
        getCursor: () => cursorRef.current,
        onStatus: setRealtimeStatus,
        onEvent: event => {
          if (event.type === 'ready' && event.cursor) advanceCursor(event.cursor);
          if (!['message.created', 'resync.required'].includes(event.type)) return;
          if (event.message?._id) {
            const id = String(event.message._id);
            advanceCursor(event.message._id);
            if (event.type === 'message.created' && seenIdsRef.current.has(id)) return;
          }
          load();
        },
      });
    })();
    return () => { disposed = true; stopRealtime?.(); };
  }, [load, advanceCursor]);

  const columnsInbox = [
    {
      title: 'Từ',
      render: (_, r) => r.senderId?.name,
    },
    { title: 'Tiêu đề', dataIndex: 'subject', render: (v) => v || '(Không tiêu đề)' },
    {
      title: 'Thời gian',
      dataIndex: 'createdAt',
      render: (v) => dayjs(v).format('DD/MM HH:mm'),
    },
    {
      title: 'TT',
      dataIndex: 'isRead',
      render: (v) => (v ? <Tag>Đã đọc</Tag> : <Tag color="blue">Mới</Tag>),
    },
  ];

  return (
    <div>
      <Space style={{ marginBottom: 16 }}>
        <Button type="primary" onClick={() => setOpen(true)}>Soạn tin nhắn</Button>
        <Tag color={realtimeStatus === 'CONNECTED' ? 'green' : 'gold'}>{realtimeStatus === 'CONNECTED' ? 'Realtime đã kết nối' : 'Đang kết nối lại'}</Tag>
      </Space>
      <Tabs
        items={[
          {
            key: 'inbox',
            label: 'Hộp thư đến',
            children: (
              <Table
                rowKey="_id"
                dataSource={inbox}
                columns={columnsInbox}
                onRow={(r) => ({
                  onClick: async () => {
                    if (!r.isRead) {
                      const readRes = await markMessageReadApi(r._id);
                      if (readRes?.EC === 0) {
                        setInbox(prev => prev.map(item => String(item._id) === String(r._id) ? { ...item, isRead: true } : item));
                      }
                    }
                    Modal.info({
                      title: r.subject || 'Tin nhắn',
                      content: (
                        <div>
                          <p>
                            <strong>Từ:</strong> {r.senderId?.name} ({r.senderId?.email})
                          </p>
                          <pre style={{ whiteSpace: 'pre-wrap' }}>{r.body}</pre>
                        </div>
                      ),
                      width: 560,
                    });
                  },
                })}
              />
            ),
          },
          {
            key: 'sent',
            label: 'Đã gửi',
            children: (
              <Table
                rowKey="_id"
                dataSource={sent}
                columns={[
                  { title: 'Đến', render: (_, r) => r.receiverId?.name },
                  { title: 'Tiêu đề', dataIndex: 'subject' },
                  {
                    title: 'Thời gian',
                    dataIndex: 'createdAt',
                    render: (v) => dayjs(v).format('DD/MM HH:mm'),
                  },
                ]}
              />
            ),
          },
        ]}
      />
      <Modal open={open} title="Gửi tin nhắn nội bộ" onCancel={() => setOpen(false)} onOk={() => form.submit()}>
        <Form
          form={form}
          layout="vertical"
          onFinish={async (v) => {
            const res = await sendMessageApi(v);
            if (res?.EC === 0) {
              message.success(res.EM);
              setOpen(false);
              form.resetFields();
              load();
            } else message.error(res?.EM);
          }}
        >
          <Form.Item name="receiverId" label="Người nhận" rules={[{ required: true }]}>
            <Select
              showSearch
              optionFilterProp="label"
              options={users.map((u) => ({
                value: u._id,
                label: `${u.name} (${u.email})`,
              }))}
            />
          </Form.Item>
          <Form.Item name="subject" label="Tiêu đề">
            <Input />
          </Form.Item>
          <Form.Item name="body" label="Nội dung" rules={[{ required: true }]}>
            <Input.TextArea rows={5} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default MessagesPage;
