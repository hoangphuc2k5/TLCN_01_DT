import { Alert, Form, Input, Modal, Select, message } from 'antd';
import { createAcademicYearApi, createAssignmentApi, createClassApi, createSubjectApi } from '../../services/api.service';
import { gradeOptions, schoolEducationLevels } from '../../utils/education-levels';

const ClassAdminDialogs = ({ openClass, setOpenClass, classForm, classSchools, years, load, openSubject, setOpenSubject, subjectForm, openAssign, setOpenAssign, assignForm, teachers, classes, subjects, openYear, setOpenYear, yearForm }) => {
  const schoolId = Form.useWatch('schoolId', classForm);
  const school = classSchools.find(item => item._id === schoolId);
  const grades = gradeOptions(schoolEducationLevels(school));
  const schoolYears = years.filter(year => String(year.schoolId?._id || year.schoolId) === schoolId);
  return (
  <>
      <Modal open={openClass} title="Thêm lớp" onCancel={() => setOpenClass(false)} onOk={() => classForm.submit()}>
        <Form
          form={classForm}
          layout="vertical"
          onFinish={async (v) => {
            const res = await createClassApi(v);
            if (res?.EC === 0) {
              message.success(res.EM);
              setOpenClass(false);
              classForm.resetFields();
              load();
            } else message.error(res?.EM);
          }}
        >
          <Form.Item name="schoolId" label="Trường" rules={[{ required: true }]}>
            <Select disabled={classSchools.length === 1} onChange={() => classForm.resetFields(['gradeLevel', 'academicYearId'])}
              options={classSchools.map(item => ({ value: item._id, label: item.name }))} />
          </Form.Item>
          <Form.Item name="name" label="Tên lớp" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="gradeLevel" label="Khối" rules={[{ required: true }]}>
            <Select options={grades} disabled={!grades.length} placeholder="Chọn khối trường quản lý" />
          </Form.Item>
          {school && !grades.length && <Alert type="warning" showIcon message="Trường chưa có cấp học phổ thông để tạo lớp" />}
          <Form.Item name="academicYearId" label="Năm học" rules={[{ required: true }]}>
            <Select disabled={!school} options={schoolYears.map((y) => ({ value: y._id, label: y.name }))} />
          </Form.Item>
          <Form.Item name="room" label="Phòng">
            <Input />
          </Form.Item>
        </Form>
      </Modal>

      <Modal open={openSubject} title="Thêm môn" onCancel={() => setOpenSubject(false)} onOk={() => subjectForm.submit()}>
        <Form
          form={subjectForm}
          layout="vertical"
          onFinish={async (v) => {
            const res = await createSubjectApi(v);
            if (res?.EC === 0) {
              message.success(res.EM);
              setOpenSubject(false);
              subjectForm.resetFields();
              load();
            } else message.error(res?.EM);
          }}
        >
          <Form.Item name="code" label="Mã môn" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="name" label="Tên môn" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
        </Form>
      </Modal>

      <Modal open={openAssign} title="Phân công" onCancel={() => setOpenAssign(false)} onOk={() => assignForm.submit()}>
        <Form
          form={assignForm}
          layout="vertical"
          onFinish={async (v) => {
            const res = await createAssignmentApi(v);
            if (res?.EC === 0) {
              message.success(res.EM);
              setOpenAssign(false);
              assignForm.resetFields();
              load();
            } else message.error(res?.EM);
          }}
        >
          <Form.Item name="teacherId" label="Giáo viên" rules={[{ required: true }]}>
            <Select options={teachers.map((t) => ({ value: t._id, label: t.name }))} />
          </Form.Item>
          <Form.Item name="classId" label="Lớp" rules={[{ required: true }]}>
            <Select options={classes.map((c) => ({ value: c._id, label: c.name }))} />
          </Form.Item>
          <Form.Item name="subjectId" label="Môn" rules={[{ required: true }]}>
            <Select options={subjects.map((s) => ({ value: s._id, label: s.name }))} />
          </Form.Item>
          <Form.Item name="academicYearId" label="Năm học" rules={[{ required: true }]}>
            <Select options={years.map((y) => ({ value: y._id, label: y.name }))} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal open={openYear} title="Thêm năm học" onCancel={() => setOpenYear(false)} onOk={() => yearForm.submit()}>
        <Form
          form={yearForm}
          layout="vertical"
          onFinish={async (v) => {
            const res = await createAcademicYearApi({ ...v, isCurrent: true });
            if (res?.EC === 0) {
              message.success(res.EM);
              setOpenYear(false);
              yearForm.resetFields();
              load();
            } else message.error(res?.EM);
          }}
        >
          <Form.Item name="name" label="Tên năm học" rules={[{ required: true }]}>
            <Input placeholder="2025-2026" />
          </Form.Item>
          <Form.Item name="startDate" label="Ngày bắt đầu" rules={[{ required: true }]}>
            <Input type="date" />
          </Form.Item>
          <Form.Item name="endDate" label="Ngày kết thúc" rules={[{ required: true }]}>
            <Input type="date" />
          </Form.Item>
        </Form>
      </Modal>
  </>
  );
};

export default ClassAdminDialogs;
