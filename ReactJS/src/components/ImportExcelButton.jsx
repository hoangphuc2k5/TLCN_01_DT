import { Alert, Button, Form, Input, InputNumber, Modal, Select, Space, Table, Typography, Upload, message } from 'antd';
import { DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import { useState } from 'react';
import { downloadImportTemplateApi, importExcelApi, importExamFileApi } from '../services/api.service';
import useTeachingScope from '../hooks/useTeachingScope';
import GradeTargetField from './GradeTargetField';

const TYPE_LABELS = {
  users: 'người dùng',
  grades: 'điểm số',
  fees: 'học phí',
  attendance: 'điểm danh',
  exams: 'đề thi',
};

/**
 * Nút tải mẫu + upload Excel import
 * @param {{ type: 'users'|'grades'|'fees'|'attendance'|'exams', onDone?: () => void, label?: string, examOptions?: object }} props
 */
const ImportExcelButton = ({ type, onDone, label = 'Import Excel', examOptions = {}, disabled = false, course }) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [examForm] = Form.useForm();
  const gradeTarget = Form.useWatch('gradeTarget', examForm);
  const { classes = [], subjects = [], requireClass = false, loading: optionsLoading = false, error: optionsError = '' } = examOptions;
  const teaching = useTeachingScope({ form: examForm, classes, subjects, enabled: type === 'exams' && open });
  const examImportBlocked = type === 'exams' && (optionsLoading || !!optionsError || teaching.blocked || (requireClass && !teaching.classes.length));

  const downloadTemplate = async () => {
    try {
      const blob = await downloadImportTemplateApi(type);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mau-import-${type}.xlsx`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      message.error('Không tải được file mẫu');
    }
  };

  const beforeUpload = async (file) => {
    if (loading || examImportBlocked) return Upload.LIST_IGNORE;
    let metadata;
    if (type === 'exams') {
      try {
        metadata = await examForm.validateFields();
      } catch {
        return Upload.LIST_IGNORE;
      }
    }
    setLoading(true);
    setResult(null);
    try {
      const res = type === 'exams'
        ? await importExamFileApi(file, metadata)
        : await importExcelApi(type, file, course ? { courseId: course._id } : undefined);
      if (res?.EC === 0) {
        message.success(res.EM || 'Import xong');
        setResult(res.data);
        onDone?.();
      } else {
        message.error(res?.EM || 'Import thất bại');
      }
    } catch {
      message.error('Lỗi khi import file');
    } finally {
      setLoading(false);
    }
    return false;
  };

  return (
    <>
      <Button icon={<UploadOutlined />} onClick={() => setOpen(true)} disabled={disabled}>
        {label}
      </Button>
      <Modal
        className={type === 'exams' ? 'exam-import-modal' : undefined}
        open={open}
        title={`Import Excel — ${TYPE_LABELS[type] || type}`}
        onCancel={() => { if (!loading) setOpen(false); }}
        closable={!loading}
        maskClosable={!loading}
        keyboard={!loading}
        footer={null}
        width={640}
      >
        <Space direction="vertical" style={{ width: '100%' }} size="middle">
          <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
            Tải file mẫu, điền dữ liệu rồi tải lên (.xlsx). Hệ thống báo từng dòng lỗi nếu có.
            {course && ` Dữ liệu phải thuộc môn ${course.subjectName}, lớp ${course.className}, năm học ${course.academicYearName}.`}
            {type === 'users' && ' Nếu dùng đăng nhập mật khẩu, hãy điền mật khẩu riêng cho từng tài khoản trong cột password (ít nhất 15 ký tự).'}
          </Typography.Paragraph>
          {type === 'exams' && (
            <Form
              form={examForm}
              name="exam-import"
              layout="vertical"
              initialValues={{ title: 'Đề thi import từ Excel', durationMinutes: 45 }}
              disabled={loading}
            >
              <Form.Item name="title" label="Tên đề thi" rules={[{ required: true, whitespace: true, message: 'Vui lòng nhập tên đề thi' }]}>
                <Input placeholder="VD: Cuối học kì I - Toán 12" />
              </Form.Item>
              <Form.Item name="classId" label="Lớp học" rules={[{ required: requireClass || !!gradeTarget, message: 'Vui lòng chọn lớp được phân công' }, { validator: teaching.validator('classId') }]}>
                <Select
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  placeholder="Chọn lớp"
                  loading={optionsLoading || teaching.loading}
                  disabled={loading || optionsLoading || !!optionsError || teaching.blocked}
                  onChange={teaching.changeClass}
                  options={teaching.classes.map(item => ({ value: item._id, label: item.name }))}
                  notFoundContent="Không có lớp học"
                />
              </Form.Item>
              <Form.Item name="subjectId" label="Môn học" rules={[{ required: !!gradeTarget, message: 'Vui lòng chọn môn để ghi điểm' }, { validator: teaching.validator('subjectId') }]}>
                <Select
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  placeholder="Chọn môn học"
                  loading={optionsLoading || teaching.loading}
                  disabled={loading || optionsLoading || !!optionsError || teaching.blocked}
                  options={teaching.subjects.map(item => ({ value: item._id, label: item.name }))}
                  notFoundContent="Không có môn học"
                />
              </Form.Item>
              <Form.Item
                name="durationMinutes"
                label="Thời gian (phút)"
                rules={[
                  { required: true, message: 'Vui lòng nhập thời gian làm bài' },
                  { type: 'integer', min: 1, max: 1440, message: 'Thời gian phải là số nguyên từ 1 đến 1440 phút' },
                ]}
              >
                <InputNumber min={1} max={1440} precision={0} style={{ width: '100%' }} />
              </Form.Item>
              {!!optionsError && <Alert type="error" showIcon message={optionsError} />}
              <GradeTargetField exam disabled={loading} />
              {!optionsError && teaching.notice && <Alert type="warning" showIcon message={teaching.notice} />}
              {!optionsLoading && !optionsError && requireClass && !classes.length && (
                <Alert type="warning" showIcon message="Bạn chưa có lớp được phân công. Liên hệ quản trị nhà trường để kiểm tra phân công trước khi import đề thi." />
              )}
            </Form>
          )}
          <Space wrap>
            <Button icon={<DownloadOutlined />} onClick={downloadTemplate}>
              Tải file mẫu
            </Button>
            <Upload accept=".xlsx,.xls" showUploadList={false} beforeUpload={beforeUpload} disabled={loading || examImportBlocked}>
              <Button type="primary" loading={loading} disabled={examImportBlocked} icon={<UploadOutlined />}>
                Chọn file để import
              </Button>
            </Upload>
          </Space>
          {result && (
            <>
              <Typography.Text>
                Thành công: <b>{result.success}</b> — Lỗi: <b>{result.failed}</b>
              </Typography.Text>
              {!!result.errors?.length && (
                <Table
                  size="small"
                  pagination={{ pageSize: 5 }}
                  rowKey={(r) => `${r.line}-${r.message}`}
                  dataSource={result.errors}
                  columns={[
                    { title: 'Dòng', dataIndex: 'line', width: 80 },
                    { title: 'Lỗi', dataIndex: 'message' },
                  ]}
                />
              )}
            </>
          )}
        </Space>
      </Modal>
    </>
  );
};

export default ImportExcelButton;
