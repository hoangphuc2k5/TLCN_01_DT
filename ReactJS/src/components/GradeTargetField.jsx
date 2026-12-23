import { Form, Select, Space, Typography } from 'antd';
import { useSelector } from 'react-redux';
import { can } from '../utils/permissions';

export const GRADE_TARGET_OPTIONS = [
  { value: 'NONE', label: 'Không ghi vào sổ điểm' },
  { value: 'ORAL_1', label: 'Miệng 1 · hệ số 1' },
  { value: 'ORAL_2', label: 'Miệng 2 · hệ số 1' },
  { value: 'ORAL_3', label: 'Miệng 3 · hệ số 1' },
  { value: 'QUIZ_15', label: '15 phút · hệ số 1' },
  { value: 'MIDTERM', label: 'Giữa kỳ · hệ số 2' },
  { value: 'FINAL', label: 'Cuối kỳ · hệ số 3' },
];
export const gradeTargetLabel = target => !target ? 'Không ghi vào sổ điểm' : ({ ORAL: `Miệng ${target.oralSlot}`, QUIZ_15: '15 phút', MIDTERM: 'Giữa kỳ', FINAL: 'Cuối kỳ' }[target.type] || target.type);
const TargetInput = ({ value, onChange, id, disabled }) => {
  const key = value ? value.type === 'ORAL' ? `ORAL_${value.oralSlot}` : value.type : 'NONE';
  return <Space direction="vertical" style={{ width: '100%' }}>
    <Select id={id} aria-label="Ghi kết quả vào sổ điểm" style={{ width: '100%' }} value={key} disabled={disabled} options={GRADE_TARGET_OPTIONS} onChange={choice => onChange(choice === 'NONE' ? null : { semester: value?.semester || 1, type: choice.startsWith('ORAL_') ? 'ORAL' : choice, ...(choice.startsWith('ORAL_') ? { oralSlot: Number(choice.slice(-1)) } : {}) })} />
    {value && <Select aria-label="Học kỳ nhận kết quả" style={{ width: '100%' }} value={value.semester} disabled={disabled} options={[{ value: 1, label: 'Học kỳ 1' }, { value: 2, label: 'Học kỳ 2' }]} onChange={semester => onChange({ ...value, semester })} />}
  </Space>;
};
export default function GradeTargetField({ disabled = false, exam = false }) {
  const user = useSelector(state => state.auth.user);
  const allowed = can(user, 'grades', 'create') && can(user, 'grades', 'update');
  return <Form.Item name="gradeTarget" label="Ghi kết quả vào sổ điểm" initialValue={null} extra={<Typography.Text style={{ color: '#46545c' }}>{!allowed ? 'Tài khoản chưa có quyền ghi sổ điểm.' : exam ? 'Tự ghi thang 10 sau khi công bố và chấm xong. Nếu làm nhiều lượt, lấy lượt cuối đã hoàn tất. Cột đã có điểm khác sẽ được báo để kiểm tra.' : 'Tự ghi điểm thang 10 sau khi chấm. Cột đã có điểm khác sẽ được báo để kiểm tra.'}</Typography.Text>}>
    <TargetInput disabled={disabled || !allowed} />
  </Form.Item>;
}
