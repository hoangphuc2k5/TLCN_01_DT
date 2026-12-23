import { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, Input, Select, Space, Table, Tag, message } from 'antd';
import { getSchoolTransfer, getSchoolTransfers } from '../../services/api/schoolTransfers.api';
import { can } from '../../utils/permissions';
import { educationLevelLabel } from '../../utils/education-levels';
import { MAX_TRANSFER_BATCH, TRANSFER_STATUSES, targetEducationLevel, transferActions, transferStatus } from './school-transfer-options';
import SchoolTransferCreate from './SchoolTransferCreate';
import SchoolTransferDecision, { actionLabels } from './SchoolTransferDecision';
import SchoolTransferDetail from './SchoolTransferDetail';

const statusOptions = [
  ...TRANSFER_STATUSES.map(status => status.value === 'APPROVED'
    ? { ...status, label: 'Chờ tiếp nhận · Đã bàn giao' }
    : status),
  { value: 'UNASSIGNED', label: 'Đã tiếp nhận · Chưa phân lớp' },
];

export default function SchoolTransfers() {
  const me = useSelector(state => state.auth.user);
  const [searchParams, setSearchParams] = useSearchParams();
  const transferId = searchParams.get('transferId');
  const [filters, setFilters] = useState({ page: 1, limit: 10 });
  const [listing, setListing] = useState({ rows: [], total: 0 });
  const [selected, setSelected] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [decision, setDecision] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailError, setDetailError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const { status, ...params } = filters;
    getSchoolTransfers(status === 'UNASSIGNED' ? { ...params, status: 'ACCEPTED', unassigned: true } : { ...params, status }).then(response => {
      if (!active) return;
      if (response?.EC !== 0) throw new Error(response?.EM || 'Không tải được hồ sơ chuyển trường');
      setListing(response.data);
      setError('');
    }).catch(problem => { if (active) setError(problem.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filters, revision, transferId]);

  useEffect(() => {
    if (!transferId) return;
    let active = true;
    getSchoolTransfer(transferId).then(response => {
      if (!active) return;
      if (response?.EC !== 0) throw new Error(response?.EM || 'Không tải được chi tiết hồ sơ');
      setDetail({ id: transferId, row: response.data });
      setDetailError('');
    }).catch(problem => {
      if (active) setDetailError(problem.message);
    });
    return () => { active = false; };
  }, [transferId, revision]);

  const refresh = useCallback(() => {
    setLoading(true);
    setRevision(current => current + 1);
  }, []);

  function changeFilter(key, value) {
    setLoading(true);
    setSelected([]);
    setFilters(current => ({ ...current, [key]: value, page: 1 }));
  }

  function view(row) {
    setDetailError('');
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      next.set('tab', 'school-transfers');
      next.set('transferId', row._id);
      return next;
    });
  }

  function closeDetail() {
    setDetail(null);
    setDetailError('');
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      next.delete('transferId');
      return next;
    }, { replace: true });
  }

  const detailRow = detail?.id === transferId ? detail.row : null;
  const bulkActions = ['accept', 'reject'].filter(action => selected.length > 0
    && selected.every(row => transferActions(me, row).includes(action)));

  return <>
    <Space wrap style={{ marginBottom: 16 }}>
      {can(me, 'users', 'create') && <Button type="primary" onClick={() => setCreating(true)}>Tạo yêu cầu chuyển trường</Button>}
      <Input.Search aria-label="Tìm hồ sơ chuyển trường" placeholder="Tìm theo tên học sinh" allowClear
        onSearch={value => changeFilter('q', value.trim())} />
      <Select aria-label="Hướng chuyển trường" placeholder="Tất cả hồ sơ" style={{ minWidth: 148 }} allowClear
        value={filters.direction} onChange={value => changeFilter('direction', value)} options={[
          { value: 'incoming', label: 'Hồ sơ đến' }, { value: 'outgoing', label: 'Hồ sơ đi' },
        ]} />
      <Select aria-label="Trạng thái hồ sơ" placeholder="Tất cả trạng thái" style={{ minWidth: 162 }} allowClear
        value={filters.status} onChange={value => changeFilter('status', value)} options={statusOptions} />
      <Button onClick={refresh}>Tải lại</Button>
    </Space>
    {error && <Alert type="error" showIcon role="alert" message={error} style={{ marginBottom: 16 }} />}
    {selected.length > 0 && <Space wrap style={{ display: 'flex', marginBottom: 12 }}>
      <span aria-live="polite">Đã chọn {selected.length} hồ sơ</span>
      {bulkActions.map(action => <Button key={action} type={action === 'accept' ? 'primary' : 'default'}
        danger={action === 'reject'} onClick={() => setDecision({ action, records: selected })}>
        {actionLabels[action]} hồ sơ đã chọn
      </Button>)}
      <Button type="link" onClick={() => setSelected([])}>Bỏ chọn tất cả</Button>
    </Space>}
    <Table rowKey="_id" dataSource={listing.rows} loading={loading} scroll={{ x: 980 }}
      locale={{ emptyText: 'Không có hồ sơ chuyển trường' }}
      rowSelection={me?.role === 'SCHOOL_ADMIN' ? {
        preserveSelectedRowKeys: true,
        selectedRowKeys: selected.map(row => row._id),
        getCheckboxProps: row => ({ disabled: !transferActions(me, row).includes('accept'),
          'aria-label': `Chọn hồ sơ ${row.studentName}` }),
        onChange: (_, rows) => {
          if (rows.length > MAX_TRANSFER_BATCH) message.warning(`Mỗi lần xử lý tối đa ${MAX_TRANSFER_BATCH} hồ sơ.`);
          else setSelected(rows);
        },
      } : undefined}
      pagination={{ current: filters.page, pageSize: filters.limit, total: listing.total, showSizeChanger: true,
        onChange: (page, limit) => { setLoading(true); setFilters(current => ({ ...current, page, limit })); } }}
      columns={[
        { title: 'Học sinh', dataIndex: 'studentName' },
        { title: 'Trường đi', render: (_, row) => row.fromSchoolId?.name || '—' },
        { title: 'Trường đến', render: (_, row) => row.toSchoolId?.name || '—' },
        { title: 'Cấp học tiếp nhận', render: (_, row) => educationLevelLabel(targetEducationLevel(row)) },
        { title: 'Ngày dự kiến', render: (_, row) => row.requestedDate ? new Date(row.requestedDate).toLocaleDateString('vi-VN') : '—' },
        { title: 'Trạng thái', render: (_, row) => {
          const status = transferStatus(row);
          return <Space size={4} wrap><Tag color={status.color}>{status.label}</Tag>
            {row.status === 'ACCEPTED' && !row.toClassId && !row.placementClosedAt && <Tag>Chưa phân lớp</Tag>}</Space>;
        } },
        { title: 'Thao tác', render: (_, row) => <Space wrap size={4}>
          <Button size="small" onClick={() => view(row)}>Xem hồ sơ</Button>
          {transferActions(me, row).map(action => <Button size="small" key={action} type={action === 'accept' ? 'primary' : 'default'}
            danger={action === 'reject'} onClick={() => setDecision({ action, records: [row] })}>{actionLabels[action]}</Button>)}
        </Space> },
      ]} />
    {creating && <SchoolTransferCreate user={me} onClose={() => setCreating(false)}
      onCreated={() => { message.success('Đã xử lý yêu cầu gửi hồ sơ'); setFilters(current => ({ ...current, page: 1 })); refresh(); }} />}
    {transferId && !decision && <SchoolTransferDetail detail={detailRow} loading={!detailRow && !detailError} error={detailError}
      actions={detailRow ? transferActions(me, detailRow) : []} onClose={closeDetail}
      onDecide={action => setDecision({ action, records: [detailRow] })} />}
    {decision && <SchoolTransferDecision {...decision} onClose={() => setDecision(null)}
      onChanged={() => { message.success('Đã xử lý yêu cầu chuyển trường'); setSelected([]); refresh(); }} />}
  </>;
}
