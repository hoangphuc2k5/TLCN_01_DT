import { useEffect, useState } from 'react';
import { Button, Form, Popconfirm, Space, Table, Tabs, Tag, message } from 'antd';
import {
  getAcademicYearsApi,
  getAssignmentsApi,
  getClassesApi,
  getSchoolsApi,
  getSubjectsApi,
  getUserDirectoryApi,
  deleteAssignmentApi,
  deleteClassApi,
  deleteSubjectApi,
  updateClassApi,
  updateSubjectApi,
} from '../../services/api.service';
import { useSelector } from 'react-redux';
import { can } from '../../utils/permissions';
import { ROLES } from '../../constants/roles';
import ClassAdminDialogs from './ClassAdminDialogs';

const ClassesPage = () => {
  const { user } = useSelector(s => s.auth);
  const canCreate = can(user, 'classes', 'create');
  const canUpdate = can(user, 'classes', 'update');
  const canDelete = can(user, 'classes', 'delete');
  const [classes, setClasses] = useState([]);
  const [classSchools, setClassSchools] = useState([]);
  const [loadingClassSchools, setLoadingClassSchools] = useState(false);
  const [subjects, setSubjects] = useState([]);
  const [years, setYears] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [openClass, setOpenClass] = useState(false);
  const [openSubject, setOpenSubject] = useState(false);
  const [openAssign, setOpenAssign] = useState(false);
  const [openYear, setOpenYear] = useState(false);
  const [editingClass, setEditingClass] = useState(null);
  const [editingSubject, setEditingSubject] = useState(null);
  const [editingAssignment, setEditingAssignment] = useState(null);
  const [classForm] = Form.useForm();
  const [subjectForm] = Form.useForm();
  const [assignForm] = Form.useForm();
  const [yearForm] = Form.useForm();

  const load = async () => {
    const [c, s, y, a, subjectTeachers, homeroomTeachers] = await Promise.all([
      getClassesApi(),
      getSubjectsApi(),
      getAcademicYearsApi(),
      getAssignmentsApi(),
      getUserDirectoryApi({ role: ROLES.SUBJECT_TEACHER }),
      getUserDirectoryApi({ role: ROLES.HOMEROOM_TEACHER }),
    ]);
    if (c?.EC === 0) setClasses(c.data || []);
    if (s?.EC === 0) setSubjects(s.data || []);
    if (y?.EC === 0) setYears(y.data || []);
    if (a?.EC === 0) setAssignments(a.data || []);
    if (subjectTeachers?.EC === 0 || homeroomTeachers?.EC === 0) {
      const teacherRows = [...(subjectTeachers?.EC === 0 ? subjectTeachers.data || [] : []), ...(homeroomTeachers?.EC === 0 ? homeroomTeachers.data || [] : [])];
      setTeachers([...new Map(teacherRows.map(teacher => [String(teacher._id), teacher])).values()]);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const startClass = async (classToEdit = null) => {
    setLoadingClassSchools(true);
    try {
      const response = await getSchoolsApi();
      if (response?.EC !== 0) return message.error(response?.EM || 'Không tải được thông tin cấp học của trường');
      const schools = response.data || [];
      setClassSchools(schools);
      classForm.resetFields();
      const preferredSchool = user?.schoolId?._id || user?.schoolId;
      if (classToEdit) {
        setEditingClass(classToEdit);
        classForm.setFieldsValue({
          ...classToEdit,
          schoolId: classToEdit.schoolId?._id || classToEdit.schoolId || preferredSchool,
          academicYearId: classToEdit.academicYearId?._id || classToEdit.academicYearId,
          homeroomTeacherId: classToEdit.homeroomTeacherId?._id || classToEdit.homeroomTeacherId,
        });
      } else {
        setEditingClass(null);
        classForm.setFieldValue('schoolId', schools.length === 1 ? schools[0]._id
          : schools.find(school => school._id === preferredSchool)?._id);
      }
      setOpenClass(true);
    } catch (error) {
      message.error(error.message);
    } finally {
      setLoadingClassSchools(false);
    }
  };

  const removeRow = async (deleteApi, id, label) => {
    try {
      const result = await deleteApi(id);
      if (result?.EC === 0) {
        message.success(`Đã xóa ${label}`);
        load();
      } else message.error(result?.EM || `Không thể xóa ${label}`);
    } catch (error) {
      message.error(error?.response?.data?.EM || error.message || `Không thể xóa ${label}`);
    }
  };

  const setSubjectStatus = async (subject, status) => {
    try {
      const result = await updateSubjectApi(subject._id, { status });
      if (result?.EC === 0) {
        message.success(status === 'INACTIVE' ? 'Đã vô hiệu hóa môn học' : 'Đã kích hoạt môn học');
        load();
      } else message.error(result?.EM || 'Không cập nhật được trạng thái môn học');
    } catch (error) {
      message.error(error?.response?.data?.EM || error.message || 'Không cập nhật được trạng thái môn học');
    }
  };

  const setClassStatus = async (classRow, status) => {
    try {
      const result = await updateClassApi(classRow._id, { status });
      if (result?.EC === 0) {
        message.success(status === 'INACTIVE' ? 'Đã vô hiệu hóa lớp' : 'Đã kích hoạt lớp');
        load();
      } else message.error(result?.EM || 'Không cập nhật được trạng thái lớp');
    } catch (error) {
      message.error(error?.response?.data?.EM || error.message || 'Không cập nhật được trạng thái lớp');
    }
  };

  const rowActions = (row, onEdit, deleteApi, label, description) => (
    <Space size="small">
      {canUpdate && <Button type="link" onClick={() => onEdit(row)}>Sửa</Button>}
      {canDelete && (
        <Popconfirm
          title={`Xóa ${label}?`}
          description={description}
          okText="Xóa"
          cancelText="Hủy"
          okButtonProps={{ danger: true }}
          onConfirm={() => removeRow(deleteApi, row._id, label)}
        >
          <Button type="link" danger>Xóa</Button>
        </Popconfirm>
      )}
    </Space>
  );

  return (
    <div>
      <Tabs
        items={[
          {
            key: 'classes',
            label: 'Lớp học',
            children: (
              <>
                <Space style={{ marginBottom: 16 }}>
                  {canCreate && <Button type="primary" onClick={() => startClass()} loading={loadingClassSchools}>
                    Thêm lớp
                  </Button>}
                  {canCreate && <Button onClick={() => setOpenYear(true)}>Thêm năm học</Button>}
                </Space>
                <Table
                  rowKey="_id"
                  dataSource={classes}
                  columns={[
                    { title: 'Tên lớp', dataIndex: 'name' },
                    { title: 'Khối', dataIndex: 'gradeLevel' },
                    { title: 'Phòng', dataIndex: 'room' },
                    {
                      title: 'GVCN',
                      render: (_, r) => r.homeroomTeacherId?.name || '—',
                    },
                    {
                      title: 'Năm học',
                      render: (_, r) => r.academicYearId?.name || '—',
                    },
                    {
                      title: 'Trạng thái',
                      dataIndex: 'status',
                      render: value => <Tag color={value === 'INACTIVE' ? 'default' : 'green'}>{value === 'INACTIVE' ? 'Đã vô hiệu hóa' : 'Đang dùng'}</Tag>,
                    },
                    ...(canUpdate || canDelete ? [{
                      title: 'Thao tác',
                      render: (_, row) => (
                        <Space size="small">
                          {canUpdate && <Button type="link" onClick={() => startClass(row)}>Sửa</Button>}
                          {canUpdate && row.isInUse && row.status !== 'INACTIVE' && (
                            <Popconfirm title="Vô hiệu hóa lớp này?" description="Học sinh và dữ liệu cũ được giữ lại, lớp không dùng được cho phân công mới." okText="Vô hiệu hóa" cancelText="Hủy" onConfirm={() => setClassStatus(row, 'INACTIVE')}>
                              <Button type="link">Vô hiệu hóa</Button>
                            </Popconfirm>
                          )}
                          {canUpdate && row.status === 'INACTIVE' && (
                            <Popconfirm title="Kích hoạt lại lớp này?" okText="Kích hoạt" cancelText="Hủy" onConfirm={() => setClassStatus(row, 'ACTIVE')}>
                              <Button type="link">Kích hoạt</Button>
                            </Popconfirm>
                          )}
                          {canDelete && !row.isInUse && (
                            <Popconfirm title="Xóa lớp này?" description="Thao tác này không thể hoàn tác." okText="Xóa" cancelText="Hủy" okButtonProps={{ danger: true }} onConfirm={() => removeRow(deleteClassApi, row._id, 'lớp')}>
                              <Button type="link" danger>Xóa</Button>
                            </Popconfirm>
                          )}
                        </Space>
                      ),
                    }] : []),
                  ]}
                />
              </>
            ),
          },
          {
            key: 'subjects',
            label: 'Môn học',
            children: (
              <>
                {canCreate && <Button
                  type="primary"
                  style={{ marginBottom: 16 }}
                  onClick={() => { setEditingSubject(null); subjectForm.resetFields(); setOpenSubject(true); }}
                >
                  Thêm môn
                </Button>}
                <Table
                  rowKey="_id"
                  dataSource={subjects}
                  columns={[
                    { title: 'Mã', dataIndex: 'code' },
                    { title: 'Tên môn', dataIndex: 'name' },
                    {
                      title: 'Khối áp dụng',
                      dataIndex: 'gradeLevels',
                      render: (v) => (v || []).join(', '),
                    },
                    {
                      title: 'Trạng thái',
                      dataIndex: 'status',
                      render: value => <Tag color={value === 'INACTIVE' ? 'default' : 'green'}>{value === 'INACTIVE' ? 'Đã vô hiệu hóa' : 'Đang dùng'}</Tag>,
                    },
                    ...(canUpdate || canDelete ? [{
                      title: 'Thao tác',
                      render: (_, row) => (
                        <Space size="small">
                          {canUpdate && <Button type="link" onClick={() => {
                            setEditingSubject(row);
                            subjectForm.setFieldsValue({ ...row, gradeLevels: row.gradeLevels || [] });
                            setOpenSubject(true);
                          }}>Sửa</Button>}
                          {canUpdate && row.isInUse && row.status !== 'INACTIVE' && (
                            <Popconfirm title="Vô hiệu hóa môn này?" description="Dữ liệu cũ được giữ lại, môn này không thể dùng cho phân công mới." okText="Vô hiệu hóa" cancelText="Hủy" onConfirm={() => setSubjectStatus(row, 'INACTIVE')}>
                              <Button type="link">Vô hiệu hóa</Button>
                            </Popconfirm>
                          )}
                          {canUpdate && row.status === 'INACTIVE' && (
                            <Popconfirm title="Kích hoạt lại môn này?" okText="Kích hoạt" cancelText="Hủy" onConfirm={() => setSubjectStatus(row, 'ACTIVE')}>
                              <Button type="link">Kích hoạt</Button>
                            </Popconfirm>
                          )}
                          {canDelete && !row.isInUse && (
                            <Popconfirm title="Xóa môn này?" description="Thao tác này không thể hoàn tác." okText="Xóa" cancelText="Hủy" okButtonProps={{ danger: true }} onConfirm={() => removeRow(deleteSubjectApi, row._id, 'môn')}>
                              <Button type="link" danger>Xóa</Button>
                            </Popconfirm>
                          )}
                        </Space>
                      ),
                    }] : []),
                  ]}
                />
              </>
            ),
          },
          {
            key: 'assignments',
            label: 'Phân công giảng dạy',
            children: (
              <>
                {canCreate && <Button
                  type="primary"
                  style={{ marginBottom: 16 }}
                  onClick={() => { setEditingAssignment(null); assignForm.resetFields(); setOpenAssign(true); }}
                >
                  Phân công
                </Button>}
                <Table
                  rowKey="_id"
                  dataSource={assignments}
                  columns={[
                    { title: 'Giáo viên', render: (_, r) => r.teacherId?.name },
                    { title: 'Lớp', render: (_, r) => r.classId?.name },
                    { title: 'Môn', render: (_, r) => r.subjectId?.name },
                    { title: 'Năm học', render: (_, r) => r.academicYearId?.name },
                    ...(canUpdate || canDelete ? [{
                      title: 'Thao tác',
                      render: (_, row) => rowActions(row, (assignment) => {
                        setEditingAssignment(assignment);
                        assignForm.setFieldsValue({
                          teacherId: assignment.teacherId?._id || assignment.teacherId,
                          classId: assignment.classId?._id || assignment.classId,
                          subjectId: assignment.subjectId?._id || assignment.subjectId,
                          academicYearId: assignment.academicYearId?._id || assignment.academicYearId,
                        });
                        setOpenAssign(true);
                      }, deleteAssignmentApi, 'phân công', 'Xóa phân công có thể bị chặn nếu thời khóa biểu đang sử dụng phân công này.'),
                    }] : []),
                  ]}
                />
              </>
            ),
          },
        ]}
      />

      <ClassAdminDialogs openClass={openClass} setOpenClass={setOpenClass} classForm={classForm} classSchools={classSchools} years={years} load={load} openSubject={openSubject} setOpenSubject={setOpenSubject} subjectForm={subjectForm} openAssign={openAssign} setOpenAssign={setOpenAssign} assignForm={assignForm} teachers={teachers} classes={classes} subjects={subjects} openYear={openYear} setOpenYear={setOpenYear} yearForm={yearForm} editingClass={editingClass} setEditingClass={setEditingClass} editingSubject={editingSubject} setEditingSubject={setEditingSubject} editingAssignment={editingAssignment} setEditingAssignment={setEditingAssignment} />
    </div>
  );
};

export default ClassesPage;
