import { useEffect, useId, useRef, useState } from 'react';
import { Table } from 'antd';
import './assignment-table.css';

export default function ScrollableAssignmentTable({ label, ...tableProps }) {
  const region = useRef(null);
  const hintId = useId();
  const [overflowing, setOverflowing] = useState(false);

  useEffect(() => {
    const element = region.current;
    if (!element) return undefined;
    const measure = () => setOverflowing(element.scrollWidth > element.clientWidth + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    const table = element.querySelector('table');
    if (table) observer.observe(table);
    return () => observer.disconnect();
  }, [tableProps.dataSource]);

  return <>
    {overflowing && <p className="assignment-table-hint" id={hintId}>Cuộn ngang để xem các cột và thao tác còn lại.</p>}
    <div ref={region} className="assignment-table-scroll" role={overflowing ? 'region' : undefined}
      aria-label={overflowing ? label : undefined} aria-describedby={overflowing ? hintId : undefined} tabIndex={overflowing ? 0 : undefined}>
      <Table {...tableProps} />
    </div>
  </>;
}
