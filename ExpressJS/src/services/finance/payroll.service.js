function createPayrollService(dependencies) {
  const persistence = dependencies.persistence;
  const ApiError = require("../../utils/common/http/api-error.util");
  const User = "user";
  const roleCache = dependencies.services['role-permission-cache'];
  const { schoolScope, objectId } = dependencies.services["data-scope"];
  const { reference, targetSchool } = dependencies.services["write-scope"];
  
  const list = async (actor, query = {}) => {
    const filter = await schoolScope(actor);
    if (query.period) filter.period = String(query.period);
    if (query.status) filter.status = String(query.status).toUpperCase();
    return persistence.listFind(filter, { period: -1, createdAt: -1 });
  };
  
  const create = async (actor, data = {}) => {
    if (!data.employeeId || !data.period || data.baseSalary == null) throw new ApiError(400, 'Thieu employeeId/period/baseSalary');
    const baseSalary = Number(data.baseSalary); const allowances = Number(data.allowances || 0); const deductions = Number(data.deductions || 0);
    if (![baseSalary, allowances, deductions].every(Number.isFinite) || baseSalary < 0 || allowances < 0 || deductions < 0 || baseSalary + allowances < deductions) throw new ApiError(400, 'So tien luong khong hop le');
    const period = String(data.period);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new ApiError(400, 'period phai co dang YYYY-MM');
    const schoolId = await targetSchool(actor, data.schoolId);
    const employee = await reference(User, data.employeeId, schoolId);
    if (['STUDENT', 'PARENT'].includes(employee.role)) throw new ApiError(400, 'Nhan vien khong hop le');
    if (data.status && String(data.status).toUpperCase() !== 'DRAFT') throw new ApiError(400, 'Bảng lương mới phải ở trạng thái nháp');
    return persistence.createCreate({ schoolId, employeeId: employee._id, period, baseSalary, allowances, deductions, netAmount: baseSalary + allowances - deductions, status: 'DRAFT', approvedBy: null, createdBy: actor._id, note: data.note || '' });
  };
  
  const updateStatus = async (actor, id, status) => {
    const record = await persistence.recordFindOne({ ...await schoolScope(actor), _id: objectId(id) });
    if (!record) throw new ApiError(404, 'Khong tim thay bang luong');
    const next = String(status || '').toUpperCase();
    if (!['APPROVED', 'PAID'].includes(next)) throw new ApiError(400, 'status khong hop le');
    const action = next === 'APPROVED' ? 'execute' : 'update';
    if (!(await roleCache.canAccess(actor.role, 'payroll', action))) {
      throw new ApiError(403, 'Không có quyền cập nhật trạng thái bảng lương');
    }
    if (next === 'APPROVED' && record.status !== 'DRAFT') throw new ApiError(409, 'Chi duyet bang luong nhap');
    if (next === 'APPROVED' && String(record.createdBy) === String(actor._id)) throw new ApiError(403, 'Người lập bảng lương không được tự duyệt');
    if (next === 'PAID' && record.status !== 'APPROVED') throw new ApiError(409, 'Bang luong phai duoc duyet truoc');
    record.status = next; if (next === 'APPROVED') record.approvedBy = actor._id; if (next === 'PAID') record.paidAt = new Date();
    await persistence.updateStatusSave(record); return record;
  };
  
  return { list, create, updateStatus };
  
}

class PayrollService {
  constructor(dependencies) {
    Object.assign(this, createPayrollService(dependencies));
  }
}

module.exports = PayrollService;
