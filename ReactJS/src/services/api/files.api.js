import axios from '../../config/http-client';
import { apiOrigin } from './request-utils.js';
import { downloadPrivateFile } from './request-utils.js';

export const downloadExport = async (type, params) => {
  const token = localStorage.getItem('access_token');
  const query = new URLSearchParams(params || {}).toString();
  const res = await fetch(`${apiOrigin()}/v1/api/export/${type}${query ? '?' + query : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('Xuất file thất bại');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${type}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const downloadImportTemplateApi = async (type) => {
  const token = localStorage.getItem('access_token');
  const res = await fetch(`${apiOrigin()}/v1/api/import/templates/${type}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('Tải mẫu thất bại');
  return res.blob();
};

export const importExcelApi = (type, file, params) => {
  const fd = new FormData();
  fd.append('file', file);
  return axios.post(`/v1/api/import/${type}`, fd, { params, timeout: 120000 });
};

export const parseExamQuestionsApi = (file) => {
  const fd = new FormData();
  fd.append('file', file);
  return axios.post('/v1/api/import/exams/parse', fd, { timeout: 120000 });
};

export const importExamFileApi = (file, meta = {}) => {
  const fd = new FormData();
  fd.append('file', file);
  Object.entries(meta).forEach(([k, v]) => {
    if (v !== undefined && v !== null) fd.append(k, k === 'gradeTarget' ? JSON.stringify(v) : v);
  });
  return axios.post('/v1/api/import/exams', fd, { timeout: 120000 });
};

export const getFileUsageApi = () => axios.get('/v1/api/files/usage');

export const getMaterialDownloadsApi = id => axios.get(`/v1/api/materials/${id}/downloads`);

export const uploadMaterialApi = (data, file) => {
  const form = new FormData();
  for (const [key, value] of Object.entries(data)) if (value !== undefined && value !== null) form.append(key, String(value));
  form.append('file', file);
  return axios.post('/v1/api/materials/upload', form);
};

export const getStudentDocumentsApi = (params) => axios.get('/v1/api/student-documents', { params });

export const uploadStudentDocumentApi = (data, file) => {
  const form = new FormData();
  for (const [key, value] of Object.entries(data || {})) if (value !== undefined && value !== null) form.append(key, String(value));
  form.append('file', file);
  return axios.post('/v1/api/student-documents/upload', form);
};

export const downloadStudentDocumentApi = (id, name = 'student-document') => downloadPrivateFile(`/student-documents/${id}/download`, name);

export const downloadCertificateApi = (studentId, format) => downloadPrivateFile(`/students/${studentId}/certificate/${format}`, `student-transcript.${format === 'pdf' ? 'pdf' : 'docx'}`);

export const getTranscriptHistoryApi = studentId => axios.get(`/v1/api/students/${studentId}/transcript-history`);

export const downloadTranscriptSnapshotApi = (studentId, snapshotId, version, format) => downloadPrivateFile(
  `/students/${studentId}/transcript-history/${snapshotId}/${format}`,
  `student-transcript-v${version}.${format === 'pdf' ? 'pdf' : 'docx'}`,
);

const parseDownloadFilename = (disposition, fallback = 'file') => {
  if (!disposition) return fallback;
  const starMatch = disposition.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (starMatch?.[1]) {
    try { return decodeURIComponent(starMatch[1].trim().replace(/^"|"$/g, '')); } catch { /* ignore malformed encoding */ }
  }
  const match = disposition.match(/filename="([^"]+)"/i);
  return match?.[1] || fallback;
};

const inferMimeType = (fileName, headerMime) => {
  if (headerMime && headerMime !== 'application/octet-stream') return headerMime.split(';')[0].trim();
  const lower = String(fileName || '').toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.txt')) return 'text/plain';
  if (lower.endsWith('.json')) return 'application/json';
  return headerMime || '';
};

export const downloadFileAssetApi = async (id, fallbackName = 'file') => {
  const response = await fetch(`${apiOrigin()}/v1/api/files/${id}/download`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('access_token')}` },
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.EM || 'Tải file thất bại');
  }
  const fileName = parseDownloadFilename(response.headers.get('content-disposition'), fallbackName);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const fetchFileAssetBlobApi = async (id, fallbackName = 'file') => {
  const response = await fetch(`${apiOrigin()}/v1/api/files/${id}/download`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('access_token')}` },
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.EM || 'Tải dữ liệu tệp thất bại');
  }
  const fileName = parseDownloadFilename(response.headers.get('content-disposition'), fallbackName);
  const mimeType = inferMimeType(fileName, response.headers.get('content-type'));
  const rawBlob = await response.blob();
  const blob = mimeType ? new Blob([rawBlob], { type: mimeType }) : rawBlob;
  const url = URL.createObjectURL(blob);
  const sizeHeader = Number(response.headers.get('content-length'));
  return {
    url,
    fileName,
    mimeType: mimeType || rawBlob.type,
    sizeBytes: Number.isFinite(sizeHeader) && sizeHeader > 0 ? sizeHeader : rawBlob.size,
  };
};

export const fetchStudentDocumentBlobApi = async (id, fallbackName = 'document') => {
  const response = await fetch(`${apiOrigin()}/v1/api/student-documents/${id}/download`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('access_token')}` },
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.EM || 'Tải dữ liệu hồ sơ thất bại');
  }
  const fileName = parseDownloadFilename(response.headers.get('content-disposition'), fallbackName);
  const mimeType = inferMimeType(fileName, response.headers.get('content-type'));
  const rawBlob = await response.blob();
  const blob = mimeType ? new Blob([rawBlob], { type: mimeType }) : rawBlob;
  const url = URL.createObjectURL(blob);
  return {
    url,
    fileName,
    mimeType: mimeType || rawBlob.type,
    sizeBytes: rawBlob.size,
  };
};
