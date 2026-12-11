export function exportTimetableCsv(rows) {
  const quote = value => {
    const text = String(value ?? '');
    return '"' + (/^\s*[=+@-]|^[\t\r\n]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"';
  };
  const header = ['Ngày', 'Tiết', 'Lớp', 'Môn', 'Giáo viên', 'Phòng', 'Trạng thái'];
  const url = URL.createObjectURL(new Blob(
    ['\uFEFF', [header, ...rows].map(row => row.map(quote).join(',')).join('\r\n')],
    { type: 'text/csv;charset=utf-8' },
  ));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'thoi-khoa-bieu.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
