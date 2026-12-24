import { Tag } from 'antd';

export default function GradeClassificationTag({ classification }) {
  if (!classification) return '—';
  const upper = String(classification).toUpperCase();
  if (['GIỎI', 'XUẤT SẮC', 'GIOI', 'EXCELLENT'].includes(upper)) {
    return <Tag color="green">{upper === 'EXCELLENT' ? 'Xuất sắc' : classification}</Tag>;
  }
  if (['KHÁ', 'KHA', 'GOOD'].includes(upper)) {
    return <Tag color="blue">{upper === 'GOOD' ? 'Tốt' : classification}</Tag>;
  }
  if (['TRUNG BÌNH', 'TB', 'AVERAGE'].includes(upper)) {
    return <Tag color="orange">{upper === 'AVERAGE' ? 'Trung bình' : classification}</Tag>;
  }
  return <Tag color="red">{upper === 'WEAK' ? 'Yếu' : classification}</Tag>;
}
