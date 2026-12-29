import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Alert,
  Form,
  Input,
  Modal,
  Space,
  Skeleton,
  Table,
  Tabs,
  message,
  Popconfirm,
  Select,
} from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  createUserApi,
  deleteUserApi,
  getAssignableRolesApi,
  getUsersApi,
  resetUserPasswordApi,
  updateUserApi,
  getClassesApi,
} from '../../services/api.service';
import ImportExcelButton from '../../components/ImportExcelButton';
import { ROLE_LABELS, canManageLevel } from '../../constants/roles';
import { can } from '../../utils/permissions';
import UserDialogs from './UserDialogs';
import { enumLabel } from '../../utils/enum-labels';

const RolesPage = lazy(() => import('../roles/RolesPage'));
const SchoolTransfers = lazy(() => import('./SchoolTransfers'));

const USER_STATUSES = ['ACTIVE', 'INACTIVE', 'SUSPENDED', 'PENDING'];

const PAGE_SIZE = 20;

const UsersPage = () => {
  const me = useSelector((s) => s.auth.user);
  const [searchParams, setSearchParams] = useSearchParams();
  const myLevel = me?.roleLevel ?? 0;
  const canManageRoles =
    me?.role === 'SUPER_ADMIN' ||
    (me?.permissions || []).includes('MANAGE_ROLES') ||
    (me?.permissionEntries || []).some(
      (p) => p.resource === 'roles' && (p.actions || []).includes('view')
    );

  const [result, setResult] = useState(null);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [roleOptions, setRoleOptions] = useState([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form] = Form.useForm();
  const [transferStudent, setTransferStudent] = useState(null);
  const [transferClasses, setTransferClasses] = useState([]);
  const [transferring, setTransferring] = useState(false);
  const [transferForm] = Form.useForm();
  const [searchText, setSearchText] = useState('');
  const [roleFilter, setRoleFilter] = useState();
  const [statusFilter, setStatusFilter] = useState();

  const load = () => setRevision(value => value + 1);
  useEffect(() => {
    let active = true;
    getAssignableRolesApi().then(rolesRes => {
      if (active && rolesRes?.EC === 0) {
        setRoleOptions((rolesRes.data || []).map((r) => ({
          value: r.code,
          label: `${r.name} (L${r.level})`,
          level: r.level,
        })));
      }
    }).catch(() => { if (active) message.error('Không tải được danh sách vai trò'); });
    return () => { active = false; };
  }, [revision]);

  const params = useMemo(() => ({
    q: searchText.trim() || undefined, role: roleFilter, status: statusFilter,
    limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE,
  }), [searchText, roleFilter, statusFilter, page]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const response = await getUsersApi(params);
        if (response?.EC !== 0) throw new Error(response?.EM || 'Không tải được người dùng');
        if (active) setResult({ params, revision, rows: response.data || [] });
      } catch (error) {
        if (active) setResult({ params, revision, rows: [], error: error.message });
      }
    }, params.q ? 250 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [params, revision]);
  const loading = result?.params !== params || result?.revision !== revision;
  const rows = loading ? [] : result.rows;
  const hasNext = rows.length > PAGE_SIZE;

  const canManageRow = (user) => {
    const level = user.roleLevel ?? roleOptions.find((o) => o.value === user.role)?.level;
    if (level == null) return false;
    return canManageLevel(me?.role, myLevel, level);
  };

  const onSubmit = async (values) => {
    const payload = {
      ...values,
      dateOfBirth: values.dateOfBirth ? values.dateOfBirth.toISOString() : undefined,
    };
    if (editing) {
      delete payload.password;
    }
    const res = editing
      ? await updateUserApi(editing._id, payload)
      : await createUserApi(payload);
    if (res?.EC === 0) {
      message.success(res.EM);
      setOpen(false);
      form.resetFields();
      load();
    } else message.error(res?.EM);
  };

  const onResetPassword = async (userId) => {
    const res = await resetUserPasswordApi(userId);
    if (res?.EC === 0) {
      Modal.success({ title: 'Mật khẩu tạm mới', content: <div><p>Gửi riêng cho người dùng. Người dùng phải đổi mật khẩu sau khi đăng nhập; các phiên cũ đã bị thu hồi.</p><Input readOnly value={res.data.defaultPassword} onFocus={event => event.target.select()} /></div> });
    } else message.error(res?.EM);
  };

  const roleLabelMap = useMemo(() => {
    const map = { ...ROLE_LABELS };
    roleOptions.forEach((o) => {
      map[o.value] = o.label.replace(/\s*\(L\d+\)$/, '');
    });
    return map;
  }, [roleOptions]);

  const userRoleOptions = useMemo(() => Object.entries(roleLabelMap)
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'vi')), [roleLabelMap]);

  const hasUserFilters = Boolean(searchText.trim() || roleFilter || statusFilter);

  const usersTab = (
    <div>
      <div className="users-toolbar">
        <Space className="users-toolbar-actions">
          <Button
            type="primary"
            disabled={!can(me, 'users', 'create')}
            onClick={() => {
              setEditing(null);
              form.resetFields();
              setOpen(true);
            }}
          >
            Thêm người dùng
          </Button>
          {can(me, 'users', 'create') && can(me, 'users', 'update') && <ImportExcelButton type="users" onDone={load} label="Import Excel" />}
        </Space>
        <div className="users-filters" role="search" aria-label="Tìm và lọc người dùng">
          <Input
            allowClear
            aria-label="Tìm người dùng"
            placeholder="Tìm mã, họ tên hoặc email"
            prefix={<SearchOutlined aria-hidden="true" />}
            value={searchText}
            onChange={(event) => { setSearchText(event.target.value); setPage(1); }}
          />
          <Select
            allowClear
            showSearch
            aria-label="Lọc theo vai trò"
            optionFilterProp="label"
            placeholder="Tất cả vai trò"
            value={roleFilter}
            onChange={value => { setRoleFilter(value); setPage(1); }}
            options={userRoleOptions}
          />
          <Select
            allowClear
            aria-label="Lọc theo trạng thái"
            placeholder="Tất cả trạng thái"
            value={statusFilter}
            onChange={value => { setStatusFilter(value); setPage(1); }}
            options={USER_STATUSES.map((value) => ({ value, label: `${value} · ${enumLabel(value)}` }))}
          />
          {hasUserFilters && <Button onClick={() => {
            setSearchText('');
            setRoleFilter(undefined);
            setStatusFilter(undefined);
            setPage(1);
          }}>Xóa lọc</Button>}
        </div>
      </div>
      {loading ? <Skeleton active /> : result?.error ? <Alert type="error" message={result.error} /> : <Table
        rowKey="_id"
        className="users-table"
        dataSource={rows.slice(0, PAGE_SIZE)}
        pagination={false}
        columns={[
          { title: 'Mã', dataIndex: 'code' },
          { title: 'Họ tên', dataIndex: 'name' },
          { title: 'Email', dataIndex: 'email' },
          {
            title: 'Vai trò',
            dataIndex: 'role',
            render: (v, r) => r.roleLabel || roleLabelMap[v] || v,
          },
          {
            title: 'Trường',
            render: (_, r) => r.schoolId?.name || '—',
          },
          { title: 'Trạng thái', dataIndex: 'status' },
          {
            title: 'Thao tác',
            width: 260,
            fixed: 'right',
            render: (_, r) =>
              canManageRow(r) ? (
                <Space size={8} style={{ whiteSpace: 'nowrap' }}>
                  {r.role === 'STUDENT' && can(me, 'users', 'update') && <Button size="small" onClick={async () => {
                    try {
                      const result = await getClassesApi();
                      if (result?.EC !== 0) return message.error(result?.EM);
                      setTransferClasses((result.data || []).filter(cls => String(cls.schoolId?._id || cls.schoolId) === String(r.schoolId?._id || r.schoolId) && String(cls._id) !== String(r.classId?._id || r.classId)));
                      transferForm.resetFields(); setTransferStudent(r);
                    } catch (error) { message.error(error.message); }
                  }}>Chuyển lớp</Button>}
                  <Button
                    size="small"
                    disabled={!can(me, 'users', 'update')}
                    onClick={() => {
                      setEditing(r);
                      form.setFieldsValue({
                        name: r.name,
                        email: r.email,
                        phone: r.phone,
                        address: r.address,
                        role: r.role,
                        status: r.status,
                        code: r.code,
                        gender: r.gender,
                        bio: r.bio,
                        dateOfBirth: r.dateOfBirth ? dayjs(r.dateOfBirth) : null,
                      });
                      setOpen(true);
                    }}
                  >
                    Sửa
                  </Button>
                  <Popconfirm
                    title="Tạo mật khẩu tạm mới?"
                    description="Thu hồi phiên cũ và buộc đổi mật khẩu khi đăng nhập. 2FA được giữ nguyên."
                    onConfirm={() => onResetPassword(r._id)}
                  >
                    <Button size="small" disabled={!can(me, 'users', 'update')}>Reset MK</Button>
                  </Popconfirm>
                  <Popconfirm
                    title="Xóa user?"
                    onConfirm={async () => {
                      const res = await deleteUserApi(r._id);
                      if (res?.EC === 0) {
                        message.success(res.EM);
                        load();
                      } else message.error(res?.EM);
                    }}
                  >
                    <Button size="small" danger disabled={!can(me, 'users', 'delete')}>
                      Xóa
                    </Button>
                  </Popconfirm>
                </Space>
              ) : (
                '—'
              ),
          },
        ]}
        scroll={{ x: 1100, y: 'min(62vh, 640px)' }}
      />}
      <Space style={{ marginTop: 12 }}>
        <Button disabled={page === 1 || loading} onClick={() => setPage(value => value - 1)}>Trang trước</Button>
        <span>Trang {page}</span>
        <Button disabled={!hasNext || loading} onClick={() => setPage(value => value + 1)}>Trang sau</Button>
      </Space>
      <UserDialogs open={open} setOpen={setOpen} editing={editing} form={form} onSubmit={onSubmit} onResetPassword={onResetPassword} roleOptions={roleOptions} transferStudent={transferStudent} setTransferStudent={setTransferStudent} transferring={transferring} setTransferring={setTransferring} transferForm={transferForm} transferClasses={transferClasses} load={load} />
    </div>
  );

  return (
    <Tabs
      activeKey={searchParams.get('tab') === 'school-transfers' && ['SUPER_ADMIN', 'CLUSTER_ADMIN', 'SCHOOL_ADMIN'].includes(me?.role)
        ? 'school-transfers' : searchParams.get('tab') === 'roles' && canManageRoles ? 'roles' : 'users'}
      onChange={key => setSearchParams(current => {
        const next = new URLSearchParams(current);
        next.set('tab', key);
        if (key !== 'school-transfers') next.delete('transferId');
        return next;
      })}
      items={[
        { key: 'users', label: 'Người dùng', children: usersTab },
        ...(['SUPER_ADMIN', 'CLUSTER_ADMIN', 'SCHOOL_ADMIN'].includes(me?.role) ? [{ key: 'school-transfers', label: 'Chuyển trường', children: <Suspense fallback={null}><SchoolTransfers /></Suspense> }] : []),
        ...(canManageRoles ? [{ key: 'roles', label: 'Vai trò', children: <Suspense fallback={null}><RolesPage /></Suspense> }] : []),
      ]}
    />
  );
};

export default UsersPage;
