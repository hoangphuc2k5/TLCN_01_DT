import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Card, Form, Input, Popconfirm, Skeleton, Space, Switch, Table, Tag, Typography, message } from 'antd';
import { EyeOutlined } from '@ant-design/icons';
import { useSelector } from 'react-redux';
import {
  deleteMaterialApi,
  getClassesApi,
  getMaterialsApi,
  getSubjectsApi,
  downloadFileAssetApi,
  fetchFileAssetBlobApi,
  getFileUsageApi,
  getMaterialDownloadsApi,
} from '../../services/api.service';
import { can } from '../../utils/permissions';
import { ROLES } from '../../constants/roles';
import { updateMaterialApi } from '../../services/api/learning.api';
import MaterialsDialogs from './MaterialsDialogs';

const MaterialsPage = ({ course, selectedId, activityOnly = false, onChanged, createRequest, onCreated, onCancelCreate, standalone = false, onDeleted }) => {
  const user = useSelector((s) => s.auth.user);
  const canManage = can(user, 'materials', 'create');
  const canViewDownloads = can(user, 'materials', 'update');
  const canViewDownloadHistory = row => canViewDownloads && row.fileAssetId && (
    (row.uploadedBy?._id || row.uploadedBy) === user?._id
    || [ROLES.SUPER_ADMIN, ROLES.CLUSTER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.ACADEMIC_AFFAIRS].includes(user?.role)
  );
  const [rows, setRows] = useState([]);
  const [materialsLoading, setMaterialsLoading] = useState(true);
  const [materialsError, setMaterialsError] = useState('');
  const [classes, setClasses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [open, setOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editForm] = Form.useForm();
  const [source, setSource] = useState('link');
  const [file, setFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [usage, setUsage] = useState(null);
  const [downloads, setDownloads] = useState({ open: false, loading: false, data: null });
  const [preview, setPreview] = useState({
    open: false,
    loading: false,
    error: null,
    title: '',
    fileName: '',
    fileUrl: '',
    mimeType: '',
    sizeBytes: null,
    onDownload: null,
  });
  const [form] = Form.useForm();
  const previewUrlRef = useRef('');
  const previewRequestRef = useRef(0);
  const seenCreation = useRef(null);
  useEffect(() => {
    if (course && createRequest && seenCreation.current !== createRequest) {
      seenCreation.current = createRequest;
      form.setFieldsValue({ classId: course.classId, subjectId: course.subjectId, academicYearId: course.academicYearId });
      setOpen(true);
    }
  }, [course, createRequest, form]);

  const revokeActivePreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = '';
    }
  }, []);

  useEffect(() => () => { previewRequestRef.current += 1; revokeActivePreview(); }, [revokeActivePreview]);

  const handlePreviewMaterial = async (row) => {
    const requestId = previewRequestRef.current + 1;
    previewRequestRef.current = requestId;
    revokeActivePreview();
    setPreview({
      open: true,
      loading: true,
      error: null,
      title: row.title,
      fileName: '',
      fileUrl: '',
      mimeType: '',
      sizeBytes: null,
      onDownload: () => downloadFileAssetApi(row.fileAssetId, row.title).catch(e => message.error(e.message)),
    });
    try {
      const res = await fetchFileAssetBlobApi(row.fileAssetId, row.title);
      if (previewRequestRef.current !== requestId) {
        URL.revokeObjectURL(res.url);
        return;
      }
      previewUrlRef.current = res.url;
      setPreview((prev) => ({
        ...prev,
        loading: false,
        fileName: res.fileName,
        fileUrl: res.url,
        mimeType: res.mimeType,
        sizeBytes: res.sizeBytes,
      }));
    } catch (err) {
      if (previewRequestRef.current !== requestId) return;
      setPreview((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'Không thể tải tệp xem trước',
      }));
    }
  };

  const closePreview = () => {
    previewRequestRef.current += 1;
    revokeActivePreview();
    setPreview({
      open: false,
      loading: false,
      error: null,
      title: '',
      fileName: '',
      fileUrl: '',
      mimeType: '',
      sizeBytes: null,
      onDownload: null,
    });
  };


  const load = useCallback(async () => {
    setMaterialsLoading(true);
    setMaterialsError('');
    const materials = getMaterialsApi(course ? { classId: course.classId, subjectId: course.subjectId } : undefined).then(res => {
      if (res?.EC === 0) setRows(res.data || []);
      else setMaterialsError(res?.EM || 'Không tải được danh sách học liệu');
    }).catch(() => {
      setMaterialsError('Không tải được danh sách học liệu');
    }).finally(() => setMaterialsLoading(false));
    const storage = canManage && user?.schoolId
      ? getFileUsageApi().then(res => setUsage(res?.EC === 0 ? res.data : null)).catch(() => setUsage(null))
      : setUsage(null);
    await Promise.all([materials, storage]);
  }, [canManage, user?.schoolId, course]);

  useEffect(() => {
    const tasks = [load()];
    if (canManage) {
      tasks.push(
        Promise.all([getClassesApi(), getSubjectsApi()]).then(([c, s]) => {
          if (c?.EC === 0) setClasses(c.data || []);
          if (s?.EC === 0) setSubjects(s.data || []);
        }).catch(() => { })
      );
    }
    void Promise.all(tasks);
  }, [canManage, load]);

  const focusedMaterial = rows.find(row => String(row._id) === String(selectedId));
  const ownsMaterial = row => (row.uploadedBy?._id || row.uploadedBy) === user?._id || [ROLES.SCHOOL_ADMIN, ROLES.SUPER_ADMIN].includes(user?.role);
  const removeMaterial = async row => {
    const result = await deleteMaterialApi(row._id);
    if (result?.EC === 0) { message.success(result.EM); if (onDeleted) onDeleted(); else { load(); onChanged?.(); } }
    else message.error(result?.EM);
  };
  const startEdit = row => { editForm.setFieldsValue({ title: row.title, topic: row.topic, description: row.description, fileUrl: row.fileUrl, isShared: row.isShared }); setEditingMaterial(row); };
  const saveEdit = async values => {
    if (editSaving) return;
    setEditSaving(true);
    try {
      const result = await updateMaterialApi(editingMaterial._id, values);
      if (result?.EC !== 0) return message.error(result?.EM || 'Không cập nhật được học liệu');
      message.success(result.EM); setEditingMaterial(null); await load(); onChanged?.();
    } catch (error) { message.error(error.message || 'Không cập nhật được học liệu'); }
    finally { setEditSaving(false); }
  };
  const showDownloads = async row => {
    setDownloads({ open: true, loading: true, data: null });
    try {
      const response = await getMaterialDownloadsApi(row._id);
      if (response?.EC !== 0) throw new Error(response?.EM || 'Không tải được lịch sử');
      setDownloads({ open: true, loading: false, data: response.data });
    } catch (error) { message.error(error.message); setDownloads({ open: false, loading: false, data: null }); }
  };
  return (
    <div className={standalone ? 'course-detail' : undefined}>
      {!createRequest && !editingMaterial && <>
      {!activityOnly && canManage && (
        <Button type="primary" style={{ marginBottom: 16 }} onClick={() => { if (course) form.setFieldsValue({ classId: course.classId, subjectId: course.subjectId, academicYearId: course.academicYearId }); setOpen(true); }}>
          Thêm học liệu
        </Button>
      )}
      {!activityOnly && usage && <Typography.Paragraph type="secondary">Dung lượng trường: {(usage.usedBytes / 1024 ** 2).toFixed(2)} / {(usage.quotaBytes / 1024 ** 2).toFixed(2)} MB · Tối đa {(usage.maxFileBytes / 1024 ** 2).toFixed(0)} MB/file</Typography.Paragraph>}
      {standalone && focusedMaterial ? <Card title="Thông tin học liệu">
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          {focusedMaterial.topic && <Tag>{focusedMaterial.topic}</Tag>}
          <Typography.Paragraph style={{ whiteSpace: 'pre-wrap' }}>{focusedMaterial.description || 'Chưa có mô tả'}</Typography.Paragraph>
          <Typography.Text type="secondary">Người đăng · {focusedMaterial.uploadedBy?.name || '—'}</Typography.Text>
          <Space wrap>
            {focusedMaterial.fileAssetId ? <><Button type="primary" icon={<EyeOutlined />} onClick={() => handlePreviewMaterial(focusedMaterial)}>Xem tài liệu</Button><Button onClick={() => downloadFileAssetApi(focusedMaterial.fileAssetId).catch(error => message.error(error.message))}>Tải file</Button></> : focusedMaterial.fileUrl && <Button type="primary" href={focusedMaterial.fileUrl} target="_blank" rel="noreferrer">Mở tài liệu</Button>}
            {canViewDownloadHistory(focusedMaterial) && <Button onClick={() => showDownloads(focusedMaterial)}>Lượt tải</Button>}
            {can(user, 'materials', 'update') && ownsMaterial(focusedMaterial) && <Button onClick={() => startEdit(focusedMaterial)}>Chỉnh sửa</Button>}
            {can(user, 'materials', 'delete') && ownsMaterial(focusedMaterial) && <Popconfirm title="Xóa học liệu?" okText="Xóa" cancelText="Hủy" onConfirm={() => removeMaterial(focusedMaterial)}><Button danger>Xóa</Button></Popconfirm>}
          </Space>
        </Space>
      </Card> : materialsLoading ? <Skeleton active /> : materialsError ? <Alert type="error" message={materialsError} /> : <Table
        rowKey="_id"
        scroll={{ x: 'max-content' }}
        dataSource={selectedId ? rows.filter(row => String(row._id) === String(selectedId)) : rows}
        columns={[
          { title: 'Tiêu đề', dataIndex: 'title' },
          { title: 'Chủ đề', dataIndex: 'topic' },
          { title: 'Môn', render: (_, r) => r.subjectId?.name || '—' },
          { title: 'Lớp', render: (_, r) => r.classId?.name || '—' },
          {
            title: 'Tài liệu',
            dataIndex: 'fileUrl',
            render: (v, r) =>
              r.fileAssetId ? (
                <Space size="small">
                  <Button
                    type="link"
                    icon={<EyeOutlined />}
                    onClick={() => handlePreviewMaterial(r)}
                  >
                    Xem
                  </Button>
                  <Button
                    type="link"
                    aria-label="Tải file"
                    onClick={() => downloadFileAssetApi(r.fileAssetId).catch(e => message.error(e.message))}
                  >
                    Tải file
                  </Button>
                </Space>
              ) : v ? (
                <a href={v} target="_blank" rel="noreferrer">
                  Mở link
                </a>
              ) : (
                '—'
              ),
          },
          { title: 'Người đăng', render: (_, r) => r.uploadedBy?.name },
          canViewDownloads
            ? {
              title: 'Theo dõi',
              render: (_, r) => canViewDownloadHistory(r) && (
                <Button size="small" onClick={async () => {
                  setDownloads({ open: true, loading: true, data: null });
                  try {
                    const res = await getMaterialDownloadsApi(r._id);
                    if (res?.EC === 0) setDownloads({ open: true, loading: false, data: res.data });
                    else {
                      message.error(res?.EM || 'Không tải được lịch sử');
                      setDownloads({ open: false, loading: false, data: null });
                    }
                  } catch (error) {
                    message.error(error.message || 'Không tải được lịch sử');
                    setDownloads({ open: false, loading: false, data: null });
                  }
                }}>
                  Lượt tải
                </Button>
              ),
            }
            : {},
          can(user, 'materials', 'delete')
            ? {
              title: 'Xóa',
              render: (_, r) => ((r.uploadedBy?._id || r.uploadedBy) === user?._id || ['SCHOOL_ADMIN', 'SUPER_ADMIN'].includes(user?.role)) && (
                <Popconfirm
                  title="Xóa học liệu?"
                  onConfirm={async () => {
                    const res = await deleteMaterialApi(r._id);
                    if (res?.EC === 0) {
                      message.success(res.EM);
                      load(); onChanged?.();
                    } else message.error(res?.EM);
                  }}
                >
                  <Button size="small" danger>
                    Xóa
                  </Button>
                </Popconfirm>
              ),
            }
            : {},
        ].filter((c) => c.title)}
      />}
      </>}
      {editingMaterial && <Card title="Chỉnh sửa học liệu"><Form form={editForm} layout="vertical" onFinish={saveEdit} disabled={editSaving}>
        <Form.Item name="title" label="Tiêu đề" rules={[{ required: true, whitespace: true }]}><Input /></Form.Item>
        <Form.Item name="topic" label="Chủ đề"><Input /></Form.Item>
        {!editingMaterial.fileAssetId && <Form.Item name="fileUrl" label="URL tài liệu" rules={[{ type: 'url' }]}><Input /></Form.Item>}
        <Form.Item name="description" label="Mô tả"><Input.TextArea rows={5} /></Form.Item>
        <Form.Item name="isShared" label="Chia sẻ học liệu" valuePropName="checked"><Switch /></Form.Item>
        <Space><Button type="primary" htmlType="submit" loading={editSaving}>Lưu thay đổi</Button><Button onClick={() => setEditingMaterial(null)}>Hủy</Button></Space>
      </Form></Card>}
      <MaterialsDialogs standalone={standalone} downloads={downloads} setDownloads={setDownloads} open={open} setOpen={setOpen} saving={saving} setSaving={setSaving} form={form} source={source} setSource={setSource} file={file} setFile={setFile} usage={usage} load={() => { load(); onChanged?.(); }} course={course} onCreated={onCreated} onCancelCreate={onCancelCreate} subjects={subjects} classes={classes} preview={preview} closePreview={closePreview} />
    </div>
  );
};

export default MaterialsPage;
