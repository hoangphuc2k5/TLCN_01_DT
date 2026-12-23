function createResourceService(dependencies) {
  const persistence = dependencies.persistence;
  const ApiError = require("../../../utils/common/http/api-error.util");
  const { safeSearchRegex } = require("../../../utils/common/http/regex.util");
  const LearningMaterial = "learning-material";
  const LibraryBook = "library-book";
  const BookLoan = "book-loan";
  const FacilityRequest = "facility-request";
  const { ROLES } = require("../../../config/constants/roles.config");
  const { schoolScope, personalStudentIds } = dependencies.services["data-scope"];
  const { scopedDocument, reference, targetSchool, pick, academicReferences, teachingSubject } = dependencies.services["write-scope"];
  const User = "user";
  const Subject = "subject";
  
  // Materials
  const materialScope = async (actor, query = {}) => {
    const filter = await schoolScope(actor);
    if (query.subjectId) filter.subjectId = query.subjectId;
    if (query.classId) filter.classId = query.classId;
    const personal = await personalStudentIds(actor);
    if (personal !== null) {
      const students = await persistence.studentsFind({ _id: { $in: personal } });
      filter.$and = [{ $or: [{ classId: null }, { classId: { $in: students.map(s => s.classId).filter(Boolean) } }] }, { isShared: true }];
    } else if (![ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.ACADEMIC_AFFAIRS].includes(actor.role)) {
      filter.$or = [{ uploadedBy: actor._id }, { isShared: true }];
    }
    return filter;
  };
  const listMaterials = async (actor, query = {}) => {
    return persistence.listMaterialsFind(await materialScope(actor, query), { createdAt: -1 });
  };
  
  const materialPayload = async (actor, data) => {
    if (!data.title) throw new ApiError(400, 'Thiếu tiêu đề');
    if (data.isShared !== undefined && ![true, false, 'true', 'false'].includes(data.isShared)) throw new ApiError(400, 'isShared phải là true hoặc false');
    const schoolId = await targetSchool(actor, data.schoolId);
    if (data.classId) await academicReferences(actor, data, { expectedSchoolId: schoolId });
    if (data.subjectId) {
      await reference(Subject, data.subjectId, schoolId);
      if (!data.classId) await teachingSubject(actor, schoolId, data.subjectId);
    }
    return {
      schoolId,
      title: data.title,
      subjectId: data.subjectId || null,
      classId: data.classId || null,
      uploadedBy: actor._id,
      fileUrl: data.fileUrl || '',
      fileType: data.fileType || 'LINK',
      topic: data.topic || '',
      description: data.description || '',
      isShared: data.isShared === undefined || data.isShared === true || data.isShared === 'true',
    };
  };
  const createMaterial = async (actor, data) => persistence.createMaterialCreate(await materialPayload(actor, data));
  
  const updateMaterial = async (actor, id, data) => {
    const item = await scopedDocument(LearningMaterial, actor, id);
    if (!item) throw new ApiError(404, 'Không tìm thấy học liệu');
    if (String(item.uploadedBy) !== String(actor._id) && ![ROLES.SCHOOL_ADMIN, ROLES.SUPER_ADMIN].includes(actor.role)) throw new ApiError(403, 'Không có quyền sửa học liệu');
    if (item.classId) await academicReferences(actor, item, { expectedSchoolId: item.schoolId });
    else if (item.subjectId) await teachingSubject(actor, item.schoolId, item.subjectId);
    const changes = pick(data, ['title', 'topic', 'description', 'isShared']);
    if (changes.title !== undefined && (typeof changes.title !== 'string' || !changes.title.trim())) throw new ApiError(400, 'Thiếu tiêu đề');
    if (changes.isShared !== undefined && typeof changes.isShared !== 'boolean') throw new ApiError(400, 'isShared phải là true hoặc false');
    if (!item.fileAssetId && data.fileUrl !== undefined) {
      try {
        if (data.fileUrl !== '') {
          const url = new URL(data.fileUrl);
          if (!['http:', 'https:'].includes(url.protocol)) throw new Error();
        }
        changes.fileUrl = data.fileUrl;
      } catch { throw new ApiError(400, 'Liên kết tài liệu không hợp lệ'); }
    }
    Object.assign(item, changes);
    return persistence.updateMaterialSave(item);
  };

  const deleteMaterial = async (actor, id) => {
    const item = await scopedDocument(LearningMaterial, actor, id);
    if (!item) throw new ApiError(404, 'Không tìm thấy học liệu');
    if (
      String(item.uploadedBy) !== String(actor._id) &&
      ![ROLES.SCHOOL_ADMIN, ROLES.SUPER_ADMIN].includes(actor.role)
    ) {
      throw new ApiError(403, 'Không có quyền xóa');
    }
    if (item.fileAssetId) await dependencies.services["file"].deleteAsset(item.fileAssetId);
    else await persistence.deleteMaterialDeleteOne(item);
    return true;
  };
  
  // Library
  const listBooks = async (actor, query = {}) => {
    const filter = await schoolScope(actor);
    if (query.q) {
      const pattern = safeSearchRegex(query.q);
      if (pattern) filter.title = pattern;
    }
    return persistence.listBooksFind(filter, { title: 1 });
  };
  
  const createBook = async (actor, data) => {
    if (!data.title) throw new ApiError(400, 'Thiếu tên sách');
    const qty = data.quantity || 1;
    return persistence.createBookCreate({
      schoolId: actor.schoolId,
      title: data.title,
      author: data.author || '',
      isbn: data.isbn || '',
      quantity: qty,
      available: data.available ?? qty,
    });
  };
  
  const updateBook = async (actor, id, data) => {
    await scopedDocument(LibraryBook, actor, id);
    const book = await persistence.bookFindByIdAndUpdate(id, pick(data, ['title', 'author', 'isbn']), { new: true, runValidators: true });
    if (!book) throw new ApiError(404, 'Không tìm thấy sách');
    return book;
  };
  
  const borrowBook = async (actor, data) => {
    const { bookId, borrowerId, dueAt } = data;
    if (!bookId || !borrowerId || !dueAt) throw new ApiError(400, 'Thiếu thông tin mượn');
    const book = await scopedDocument(LibraryBook, actor, bookId);
    if (!book) throw new ApiError(404, 'Không tìm thấy sách');
    await reference(User, borrowerId, book.schoolId);
    if (!Number.isFinite(new Date(dueAt).getTime())) throw new ApiError(400, 'Hạn trả không hợp lệ');
    const reserved = await persistence.reserveAvailableBook(book._id, book.schoolId);
    if (!reserved) throw new ApiError(400, 'Sách đã hết');
    try {
      return await persistence.borrowBookCreate({
        schoolId: book.schoolId,
        bookId,
        borrowerId,
        dueAt,
        processedBy: actor._id,
        status: 'BORROWED',
        note: data.note || '',
      });
    } catch (error) {
      await persistence.returnBookFindByIdAndUpdate(book._id, { $inc: { available: 1 } }).catch(() => {});
      throw error;
    }
  };
  
  const returnBook = async (actor, loanId) => {
    const loan = await scopedDocument(BookLoan, actor, loanId);
    if (!loan) throw new ApiError(404, 'Không tìm thấy phiếu mượn');
    await reference(LibraryBook, loan.bookId, loan.schoolId);
    if (loan.status === 'RETURNED') throw new ApiError(400, 'Đã trả rồi');
    loan.status = 'RETURNED';
    loan.returnedAt = new Date();
    loan.processedBy = actor._id;
    await persistence.returnBookSave(loan);
    await persistence.returnBookFindByIdAndUpdate(loan.bookId, { $inc: { available: 1 } });
    return loan;
  };
  
  const listLoans = async (actor, query = {}) => {
    const filter = await schoolScope(actor);
    if (query.status) filter.status = query.status;
    const studentIds = await personalStudentIds(actor);
    if (studentIds !== null) filter.borrowerId = { $in: studentIds };
    return persistence.listLoansFind(filter, { createdAt: -1 });
  };
  
  // Facilities
  const listFacilities = async (actor, query = {}) => {
    const filter = await schoolScope(actor);
    if (query.status) filter.status = query.status;
    if ([ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER].includes(actor.role)) {
      filter.requesterId = actor._id;
    }
    return persistence.listFacilitiesFind(filter, { createdAt: -1 });
  };
  
  const createFacility = async (actor, data) => {
    if (!data.itemName || !data.from || !data.to) throw new ApiError(400, 'Thiếu thông tin');
    return persistence.createFacilityCreate({
      schoolId: actor.schoolId,
      requesterId: actor._id,
      itemType: data.itemType || 'ROOM',
      itemName: data.itemName,
      from: data.from,
      to: data.to,
      note: data.note || '',
    });
  };
  
  const reviewFacility = async (actor, id, data) => {
    const item = await scopedDocument(FacilityRequest, actor, id);
    if (!item) throw new ApiError(404, 'Không tìm thấy yêu cầu');
    if (!['APPROVED', 'REJECTED', 'RETURNED'].includes(data.status)) {
      throw new ApiError(400, 'status không hợp lệ');
    }
    if (data.status === 'RETURNED' ? item.status !== 'APPROVED' : item.status !== 'PENDING') throw new ApiError(409, 'Trạng thái yêu cầu không phù hợp');
    if (data.status !== 'RETURNED' && String(item.requesterId) === String(actor._id)) throw new ApiError(403, 'Không được tự duyệt yêu cầu');
    item.status = data.status;
    item.reviewedBy = actor._id;
    item.reviewNote = data.reviewNote || '';
    if (data.status === 'RETURNED') {
      if (new Date(item.from) > new Date()) throw new ApiError(409, 'Chưa đến thời gian mượn');
      item.returnedAt = new Date();
      item.conditionOnReturn = data.conditionOnReturn || '';
    }
    await persistence.reviewFacilitySave(item);
    return item;
  };
  
  return {
    materialScope,
    materialPayload,
    listMaterials,
    createMaterial,
    updateMaterial,
    deleteMaterial,
    listBooks,
    createBook,
    updateBook,
    borrowBook,
    returnBook,
    listLoans,
    listFacilities,
    createFacility,
    reviewFacility,
  };
  
}

class ResourceService {
  constructor(dependencies) {
    Object.assign(this, createResourceService(dependencies));
  }
}

module.exports = ResourceService;
