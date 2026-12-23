import { useEffect, useState } from 'react';
import { Button, Form, Input, Modal, Select, Space, Table, Tag, message, Popconfirm } from 'antd';
import { useSelector } from 'react-redux';
import {
  createSchoolApi,
  deleteSchoolApi,
  getClustersApi,
  getSchoolEducationLevelStatsApi,
  getSchoolsApi,
  updateSchoolApi,
} from '../../services/api.service';
import { ROLES } from '../../constants/roles';
import { EDUCATION_LEVELS, educationLevelLabel, schoolEducationLevels } from '../../utils/education-levels';

const SchoolsPage = () => {
  const user = useSelector((s) => s.auth.user);
  const [rows, setRows] = useState([]);
  const [clusters, setClusters] = useState([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [query, setQuery] = useState('');
  const [clusterId, setClusterId] = useState();
  const [educationLevel, setEducationLevel] = useState();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [form] = Form.useForm();
  const canManage = [ROLES.SUPER_ADMIN, ROLES.CLUSTER_ADMIN].includes(user?.role);
  const canEdit = [ROLES.SUPER_ADMIN, ROLES.CLUSTER_ADMIN, ROLES.SCHOOL_ADMIN].includes(user?.role);
  const canDelete = user?.role === ROLES.SUPER_ADMIN;

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = { q: query, clusterId };
    Promise.all([
      getSchoolsApi({ ...params, educationLevel }),
      getSchoolEducationLevelStatsApi(params),
    ]).then(([res, summary]) => {
      if (!active) return;
      if (res?.EC === 0) setRows(res.data || []);
      else message.error(res?.EM || 'Không tải được danh sách trường');
      setStats(summary?.EC === 0 ? summary.data : null);
      if (summary?.EC !== 0) message.error(summary?.EM || 'Không tải được số liệu cấp học');
    }).catch(error => { if (active) message.error(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [query, clusterId, educationLevel, revision]);

  const reload = () => setRevision(current => current + 1);

  useEffect(() => {
    if (user?.role !== ROLES.SUPER_ADMIN) return;
    getClustersApi().then(result => {
      if (result?.EC === 0) setClusters(result.data || []);
    }).catch(error => message.error(error.message));
  }, [user?.role]);

  const onSubmit = async ({ educationLevels, ...values }) => {
    if (educationLevels?.length) values.educationLevels = educationLevels;
    const res = editing
      ? await updateSchoolApi(editing._id, values)
      : await createSchoolApi(values);
    if (res?.EC === 0) {
      message.success(res.EM);
      setOpen(false);
      form.resetFields();
      reload();
    } else message.error(res?.EM);
  };

  return (
    <div>
      <Space wrap style={{ marginBottom: 16 }}>
        <Input.Search aria-label="Tìm trường" placeholder="Tìm theo tên hoặc mã trường" allowClear onSearch={value => setQuery(value.trim())} />
        <Select aria-label="Lọc theo cấp học" placeholder="Tất cả cấp học" allowClear style={{ minWidth: 150 }}
          value={educationLevel} onChange={setEducationLevel} options={EDUCATION_LEVELS} />
        {user?.role === ROLES.SUPER_ADMIN && <Select aria-label="Lọc theo cụm trường" placeholder="Tất cả cụm" allowClear style={{ minWidth: 160 }}
          value={clusterId} onChange={setClusterId} options={clusters.map(cluster => ({ value: cluster._id, label: cluster.name }))} />}
        {canManage && (
          <Button
            type="primary"
            onClick={() => {
              setEditing(null);
              form.resetFields();
              if (user?.role === ROLES.SUPER_ADMIN) {
                form.setFieldsValue({ status: 'ACTIVE' });
              }
              setOpen(true);
            }}
          >
            Thêm trường
          </Button>
        )}
      </Space>
      {stats && <Space wrap aria-live="polite" style={{ display: 'flex', marginBottom: 16 }}>
        <Tag>Tổng số trường {stats.total}</Tag>
        {EDUCATION_LEVELS.map(({ value, label }) => <Tag key={value}>{label} {stats.counts[value]}</Tag>)}
      </Space>}
      <Table
        rowKey="_id"
        loading={loading}
        dataSource={rows}
        scroll={{ x: 820 }}
        columns={[
          { title: 'Mã', dataIndex: 'code' },
          { title: 'Tên', dataIndex: 'name' },
          { title: 'Cấp học', render: (_, school) => {
            const levels = schoolEducationLevels(school);
            return levels.length ? <Space wrap size={4}>{levels.map(level => <Tag key={level}>{educationLevelLabel(level)}</Tag>)}</Space> : '—';
          } },
          { title: 'Subdomain', dataIndex: 'subdomain' },
          {
            title: 'Cụm',
            dataIndex: ['clusterId', 'name'],
            render: (_, r) => r.clusterId?.name || r.clusterId || '—',
          },
          { title: 'Địa chỉ', dataIndex: 'address' },
          { title: 'Trạng thái', dataIndex: 'status' },
          {
            title: 'Thao tác',
            render: (_, r) => (
              <Space>
                {canEdit && <Button
                  size="small"
                  onClick={() => {
                    setEditing(r);
                    form.setFieldsValue({
                      name: r.name,
                      address: r.address,
                      phone: r.phone,
                      email: r.email,
                      status: r.status || 'ACTIVE',
                      clusterId: r.clusterId?._id || r.clusterId,
                      code: r.code,
                      subdomain: r.subdomain,
                      educationLevels: schoolEducationLevels(r),
                    });
                    setOpen(true);
                  }}
                >
                  Sửa
                </Button>}
                {canDelete && (
                  <Popconfirm
                    title="Xóa trường?"
                    onConfirm={async () => {
                      const res = await deleteSchoolApi(r._id);
                      if (res?.EC === 0) {
                        message.success(res.EM);
                        reload();
                      } else message.error(res?.EM);
                    }}
                  >
                    <Button size="small" danger>
                      Xóa
                    </Button>
                  </Popconfirm>
                )}
              </Space>
            ),
          },
        ]}
      />
      <Modal
        open={open}
        title={editing ? 'Cập nhật trường' : 'Thêm trường'}
        onCancel={() => setOpen(false)}
        onOk={() => form.submit()}
      >
        <Form form={form} layout="vertical" onFinish={onSubmit}>
          {!editing && (
            <>
              <Form.Item name="code" label="Mã" rules={[{ required: true }]}>
                <Input />
              </Form.Item>
              <Form.Item name="subdomain" label="Subdomain" rules={[{ required: true }]}>
                <Input />
              </Form.Item>
            </>
          )}
          <Form.Item name="name" label="Tên trường" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="educationLevels" label="Cấp học"
            rules={[
              { required: !editing || schoolEducationLevels(editing).length > 0, message: 'Chọn ít nhất một cấp học' },
              { validator: (_, levels = []) => levels.length === 2 && levels.includes('PRIMARY') && levels.includes('HIGH')
                ? Promise.reject(new Error('Chọn thêm THCS để cấu hình đủ các cấp học liền kề'))
                : Promise.resolve() },
            ]}>
            <Select mode="multiple" options={EDUCATION_LEVELS} placeholder="Chọn các cấp học trường quản lý" />
          </Form.Item>
          <Form.Item name="address" label="Địa chỉ">
            <Input />
          </Form.Item>
          <Form.Item name="phone" label="Điện thoại">
            <Input />
          </Form.Item>
          <Form.Item name="email" label="Email">
            <Input />
          </Form.Item>
          {user?.role === ROLES.SUPER_ADMIN && (
            <Form.Item name="status" label="Trạng thái" rules={[{ required: true }]}>
              <Select
                options={[
                  { value: 'ACTIVE', label: 'ACTIVE — Đang hoạt động' },
                  { value: 'INACTIVE', label: 'INACTIVE — Ngưng' },
                  { value: 'SUSPENDED', label: 'SUSPENDED — Tạm khóa' },
                  { value: 'PENDING', label: 'PENDING — Chờ duyệt' },
                ]}
              />
            </Form.Item>
          )}
          {user?.role === ROLES.SUPER_ADMIN && (
            <Form.Item name="clusterId" label="Cụm">
              <Select
                allowClear
                options={clusters.map((c) => ({ value: c._id, label: c.name }))}
              />
            </Form.Item>
          )}
        </Form>
      </Modal>
    </div>
  );
};

export default SchoolsPage;
