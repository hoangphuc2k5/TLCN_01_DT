import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Form, Input, Select, Space, Table, Tag, message, DatePicker, InputNumber } from 'antd';
import dayjs from 'dayjs';
import { useSelector } from 'react-redux';
import {
  getAttendanceApi,
  getClassStudentsApi,
  getClassesApi,
  getLeavesApi,
  getSubjectsApi,
  recordAttendanceApi,
  downloadExport,
} from '../../services/api.service';
import ImportExcelButton from '../../components/ImportExcelButton';
import PageShell from '../../components/layout/PageShell';
import { can, canExport } from '../../utils/permissions';
import useAttendanceSchedule from './useAttendanceSchedule';
import AttendanceStudentHistory from './AttendanceStudentHistory';
import AttendanceHistoryTable from './AttendanceHistoryTable';

const statusOptions = [
  { value: 'PRESENT', label: 'Có mặt' },
  { value: 'LATE', label: 'Đi trễ' },
  { value: 'ABSENT_EXCUSED', label: 'Vắng có phép' },
  { value: 'ABSENT_UNEXCUSED', label: 'Vắng không phép' },
];

const AttendancePage = ({ course } = {}) => {
  const user = useSelector((s) => s.auth.user);
  const canTake = can(user, 'attendance', 'create') && can(user, 'attendance', 'update');
  const canViewPersonalAttendance = ['STUDENT', 'PARENT'].includes(user?.role) && can(user, 'own_data');
  const canViewAttendanceOverview = !canTake && !canViewPersonalAttendance
    && (can(user, 'attendance') || can(user, 'reports'));

  const [historyRows, setHistoryRows] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [classes, setClasses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [students, setStudents] = useState([]);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [records, setRecords] = useState({});
  const [notes, setNotes] = useState({});
  const [recordsReady, setRecordsReady] = useState(false);
  const [leaves, setLeaves] = useState([]);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();
  const classId = Form.useWatch('classId', form);
  const subjectId = Form.useWatch('subjectId', form);
  const attendanceDate = Form.useWatch('date', form);
  const period = Form.useWatch('period', form);
  const selectedDate = attendanceDate;
  const schedule = useAttendanceSchedule({ user, form, enabled: canTake, course });
  const filters = useMemo(() => course ? { schoolId: course.schoolId, classId: course.classId, subjectId: course.subjectId } : undefined, [course]);
  const canSubmitAttendance = Boolean(classId && subjectId && attendanceDate && period)
    && schedule.valid && recordsReady && !saving && !studentsLoading
    && students.length > 0
    && students.every(student => Boolean(records[student._id]));

  const loadAttendanceHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await getAttendanceApi(filters);
      if (res?.EC === 0) setHistoryRows(res.data || []);
      else message.error(res?.EM || 'Không tải được lịch sử điểm danh');
    } finally {
      setHistoryLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    (async () => {
      const [c, s, lv] = await Promise.all([
        !course && canTake ? getClassesApi() : null,
        !course && canTake ? getSubjectsApi() : null,
        canTake ? getLeavesApi({ status: 'APPROVED' }).catch(() => ({ EC: -1 })) : null,
        canViewPersonalAttendance || canViewAttendanceOverview ? loadAttendanceHistory() : null,
      ]);
      if (c?.EC === 0) setClasses(c.data || []);
      if (s?.EC === 0) setSubjects(s.data || []);
      if (lv?.EC === 0) setLeaves(lv.data || []);
    })().catch(() => message.error('Không tải được dữ liệu điểm danh. Vui lòng tải lại trang.'));
  }, [loadAttendanceHistory, user?._id, course, canTake, canViewPersonalAttendance, canViewAttendanceOverview]);

  const leaveByStudentId = useMemo(() => {
    const map = new Map();
    if (!selectedDate || !leaves.length) return map;
    const target = dayjs(selectedDate).startOf('day').valueOf();
    for (const l of leaves) {
      if (l.status !== 'APPROVED' || l.type !== 'STUDENT_ABSENCE') continue;
      const sid = String(l.studentId?._id || l.studentId || '');
      if (!sid || map.has(sid)) continue;
      const from = dayjs(l.fromDate).startOf('day').valueOf();
      const to = dayjs(l.toDate).endOf('day').valueOf();
      if (target >= from && target <= to) map.set(sid, l);
    }
    return map;
  }, [leaves, selectedDate]);

  const getLeaveForStudent = useCallback((studentId, date = selectedDate) => {
    if (!date) return null;
    if (date === selectedDate) return leaveByStudentId.get(String(studentId)) || null;
    const target = dayjs(date).startOf('day').valueOf();
    return leaves.find((l) => {
      if (l.status !== 'APPROVED' || l.type !== 'STUDENT_ABSENCE') return false;
      const sid = l.studentId?._id || l.studentId;
      if (String(sid) !== String(studentId)) return false;
      return target >= dayjs(l.fromDate).startOf('day').valueOf() && target <= dayjs(l.toDate).endOf('day').valueOf();
    }) || null;
  }, [leaves, selectedDate, leaveByStudentId]);

  useEffect(() => {
    let cancelled = false;
    setStudents([]);
    setRecords({});
    if (!classId || !canTake) {
      setStudentsLoading(false);
      return undefined;
    }
    setStudentsLoading(true);
    getClassStudentsApi(classId).then(res => {
      if (cancelled) return;
      if (res?.EC === 0) {
        const studentList = res.data || [];
        setStudents(studentList);
        setRecords({});
      } else {
        setStudents([]);
        setRecords({});
        message.error(res?.EM || 'Không tải được danh sách học sinh');
      }
    }).catch(() => {
      if (!cancelled) message.error('Không tải được danh sách học sinh');
    }).finally(() => { if (!cancelled) setStudentsLoading(false); });
    return () => { cancelled = true; };
  }, [classId, canTake]);

  useEffect(() => {
    let cancelled = false;
    setRecordsReady(false);
    setRecords({});
    setNotes({});
    if (!canTake || !classId || !subjectId || !attendanceDate || !period || !students.length) {
      return undefined;
    }

    getAttendanceApi({
      ...(course ? { schoolId: course.schoolId } : {}),
      classId,
      subjectId,
      date: attendanceDate.format('YYYY-MM-DD'),
    }).then((res) => {
      if (cancelled) return;
      if (res?.EC !== 0) {
        message.error(res?.EM || 'Không tải được điểm danh đã lưu');
        return;
      }
      const session = (res.data || []).find(row => Number(row.period) === Number(period));
      const savedRecords = {};
      const savedNotes = {};
      for (const record of session?.records || []) {
        const studentId = record.studentId?._id || record.studentId;
        if (studentId && record.status) savedRecords[String(studentId)] = record.status;
        if (studentId && record.note) savedNotes[studentId] = record.note;
      }
      setRecords(savedRecords);
      setNotes(savedNotes);
      setRecordsReady(true);
    }).catch(() => {
      if (!cancelled) message.error('Không tải được điểm danh đã lưu');
    });

    return () => { cancelled = true; };
  }, [canTake, classId, subjectId, attendanceDate, period, students, course]);

  const applySlot = (slot) => {
    form.setFieldsValue({
      classId: slot.classId?._id || slot.classId,
      subjectId: slot.subjectId?._id || slot.subjectId,
      period: slot.period,
      date: dayjs(slot.date),
    });
  };

  const markAllPresent = () => {
    const all = {};
    students.forEach((st) => {
      all[st._id] = 'PRESENT';
    });
    setRecords(all);
    message.info('Đã đánh dấu tất cả học sinh có mặt');
  };

  const submit = async (values) => {
    if (!canSubmitAttendance) return;
    const unmarked = students.filter((student) => !records[student._id]);
    if (unmarked.length) {
      message.error(`Còn ${unmarked.length} học sinh chưa được điểm danh`);
      return;
    }
    const payload = {
      classId: values.classId,
      subjectId: values.subjectId,
      ...(course ? { academicYearId: course.academicYearId, courseId: course._id } : {}),
      date: values.date.format('YYYY-MM-DD'),
      period: values.period || 1,
      records: students.map(({ _id }) => ({ studentId: _id, status: records[_id], note: notes[_id] })),
    };
    setSaving(true);
    try {
      const res = await recordAttendanceApi(payload);
      if (res?.EC === 0) {
        message.success(res.EM);
      } else message.error(res?.EM || 'Lưu điểm danh thất bại');
    } catch {
      message.error('Lưu điểm danh thất bại');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageShell
      title="Điểm danh"
      description={course ? undefined : canTake
        ? 'Ghi nhận chuyên cần theo lớp, môn học và ngày học.'
        : canViewPersonalAttendance ? 'Xem ngày học và trạng thái chuyên cần của bạn.'
          : canViewAttendanceOverview ? 'Xem các buổi điểm danh đã ghi nhận trong trường.' : undefined}
      actions={(canTake || canExport(user, 'attendance')) && (
        <Space wrap>
          {canTake && <ImportExcelButton type="attendance" course={course} />}
          {canExport(user, 'attendance') && (
            <Button
              onClick={async () => {
                try {
                  await downloadExport('attendance', filters);
                } catch {
                  message.error('Xuất Excel thất bại');
                }
              }}
            >
              Xuất Excel
            </Button>
          )}
        </Space>
      )}
    >
      {canTake && schedule.restricted && (
        <Alert
          style={{ marginBottom: 16 }}
          type={schedule.error ? 'error' : 'info'}
          showIcon
          message={
            <Space wrap align="center">
              <span><strong>{schedule.error ? 'Không tải được lịch dạy. Vui lòng thử lại.' : schedule.loading ? 'Đang tải lịch dạy…' : `Lịch dạy ngày ${attendanceDate?.format('DD/MM/YYYY') || 'đã chọn'}:`}</strong></span>
              {schedule.error && <Button onClick={schedule.retry}>Thử lại</Button>}
              {!schedule.blocked && schedule.slots.length === 0 && <span>Không có tiết dạy được phân công trong lịch đã duyệt. Chọn ngày khác trong lịch.</span>}
              {schedule.slots.map((slot) => (
                <Button
                  key={slot.key}
                  type="primary"
                  ghost
                  onClick={() => applySlot(slot)}
                >
                  Tiết {slot.period}: {slot.subjectId?.name} ({slot.classId?.name}){slot.kind === 'MAKEUP' ? ' · Dạy bù' : ''}
                </Button>
              ))}
            </Space>
          }
        />
      )}

      {canTake && (
        <Form
          form={form}
          layout="inline"
          style={{ marginBottom: 24, gap: 8, flexWrap: 'wrap' }}
          onFinish={submit}
          disabled={saving}
          onValuesChange={(changed) => {
            if ('date' in changed) {
              form.setFieldsValue(course ? { period: undefined } : { classId: undefined, subjectId: undefined, period: undefined });
              if (changed.date) schedule.changeMonth(changed.date);
            } else if ('classId' in changed) form.setFieldsValue({ subjectId: undefined, period: undefined });
            else if ('subjectId' in changed) form.setFieldValue('period', undefined);
          }}
          initialValues={{ date: dayjs(), ...(course ? { classId: course.classId, subjectId: course.subjectId } : {}) }}
        >
          <Form.Item name="date" label="Ngày" rules={[{ required: true, message: 'Chọn ngày dạy' }]}>
            <DatePicker format="DD/MM/YYYY" allowClear={false} disabledDate={schedule.disabledDate} onPanelChange={schedule.changeMonth} style={{ width: 180 }} />
          </Form.Item>
          {course ? <>
            <Form.Item name="classId" hidden><Input /></Form.Item>
            <Form.Item name="subjectId" hidden><Input /></Form.Item>
          </> : <>
          <Form.Item name="classId" label="Lớp" rules={[{ required: true, message: 'Chọn lớp' }]}>
            <Select
              placeholder="Lớp"
              style={{ width: 160 }}
              disabled={saving || schedule.blocked || !attendanceDate}
              loading={schedule.loading}
              options={schedule.restricted ? schedule.classOptions : classes.map((c) => ({ value: c._id, label: c.name }))}
            />
          </Form.Item>
          <Form.Item name="subjectId" label="Môn" rules={[{ required: true, message: 'Chọn môn dạy' }]}>
            <Select
              allowClear
              placeholder="Môn"
              style={{ width: 180 }}
              disabled={saving || schedule.blocked || !classId}
              options={schedule.restricted ? schedule.subjectOptions : subjects.map((s) => ({ value: s._id, label: s.name }))}
            />
          </Form.Item>
          </>}
          <Form.Item name="period" label="Tiết" rules={[{ required: true, message: 'Chọn tiết dạy' }]}>
            {schedule.restricted ? <Select placeholder="Tiết" style={{ width: 120 }} options={schedule.periodOptions} disabled={saving || schedule.blocked || !subjectId} /> : <InputNumber min={1} max={10} placeholder="Tiết" />}
          </Form.Item>
          <Button aria-label="Lưu điểm danh" type="primary" htmlType="submit" disabled={!canSubmitAttendance} loading={saving}>
            Lưu điểm danh
          </Button>
        </Form>
      )}

      {canTake && students.length > 0 && (
        <div style={{ marginBottom: 24 }}>
          {students.some((st) => getLeaveForStudent(st._id, selectedDate)) && (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 12 }}
              message={`Phát hiện ${students.filter((st) => getLeaveForStudent(st._id, selectedDate)).length} học sinh có đơn xin nghỉ phép hợp lệ trong ngày. Vui lòng kiểm tra trạng thái điểm danh trước khi lưu.`}
            />
          )}
          <Space style={{ marginBottom: 8, justifyContent: 'space-between', width: '100%' }}>
            <span><strong>Danh sách điểm danh ({students.length} học sinh)</strong></span>
            <Button disabled={saving || !schedule.valid || studentsLoading || !recordsReady} onClick={markAllPresent}>
              Tất cả có mặt
            </Button>
          </Space>
          <Table
            rowKey="_id"
            pagination={false}
            scroll={{ x: 'max-content' }}
            dataSource={students}
            columns={[
              { title: 'Học sinh', dataIndex: 'name' },
              { title: 'Mã', dataIndex: 'code' },
              {
                title: 'Đơn xin nghỉ phép',
                render: (_, r) => {
                  const lv = getLeaveForStudent(r._id, selectedDate);
                  return lv ? (
                    <Tag color="cyan">
                      Đơn phép: {lv.reason} ({dayjs(lv.fromDate).format('DD/MM')} - {dayjs(lv.toDate).format('DD/MM')})
                    </Tag>
                  ) : (
                    '—'
                  );
                },
              },
              {
                title: 'Trạng thái',
                render: (_, r) => (
                  <Select
                    aria-label={`Trạng thái điểm danh ${r.name}`}
                    disabled={saving || !schedule.valid || studentsLoading || !recordsReady}
                    style={{ width: 180 }}
                    value={records[r._id]}
                    placeholder="Chưa điểm danh"
                    options={statusOptions}
                    onChange={(v) => setRecords((prev) => ({ ...prev, [r._id]: v }))}
                  />
                ),
              },
              { title: 'Ghi chú', render: (_, r) => notes[r._id] || '—' },
            ]}
          />
        </div>
      )}

      {canViewPersonalAttendance && <AttendanceStudentHistory rows={historyRows} loading={historyLoading} />}
      {canViewAttendanceOverview && <AttendanceHistoryTable rows={historyRows} loading={historyLoading} />}
    </PageShell>
  );
};

export default AttendancePage;
