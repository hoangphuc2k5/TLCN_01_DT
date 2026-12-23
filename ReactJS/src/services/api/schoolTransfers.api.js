import axios from '../../config/http-client';

const base = '/v1/api/school-transfers';

export const getTransferSchools = () => axios.get(`${base}/schools`);
export const getTransferStudents = params => axios.get(`${base}/students`, { params });
export const getSchoolTransfers = params => axios.get(base, { params });
export const getSchoolTransfer = id => axios.get(`${base}/${encodeURIComponent(id)}`);
export const previewSchoolTransfers = data => axios.post(`${base}/preview`, data);
export const createSchoolTransfers = data => axios.post(`${base}/batch`, data);
export const previewSchoolTransferDecisions = data => axios.post(`${base}/decisions/preview`, data);
export const decideSchoolTransfers = data => axios.post(`${base}/decisions`, data);
export const decideSchoolTransfer = (id, data) => axios.post(`${base}/${encodeURIComponent(id)}/decision`, data);
