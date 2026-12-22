function createRoleService(dependencies) {
  const persistence = dependencies.persistence;
  const ApiError = require("../../utils/common/http/api-error.util");
  const { safeSearchRegex } = require("../../utils/common/http/regex.util");
  const roleCache = dependencies.services["role-permission-cache"];
  const {
    RESOURCES,
    ACTIONS,
    DEFAULT_ROLE_LEVELS,
    mergePermissionEntries,
  } = require("../../config/constants/permission-catalog.config");
  const { ROLE_PERMISSIONS } = require("../../config/constants/permissions.config");
  const { defaultRolePermissions } = require("../../config/constants/default-role-permissions.config");
  const { ROLE_LABELS, ROLES } = require("../../config/constants/roles.config");
  const { STATUS } = require("../../config/constants/status.config");
  const { objectId } = dependencies.services["data-scope"];
  
  const visibleRole = (actor, role) => actor.role === ROLES.SUPER_ADMIN ||
    (!role.schoolId && !role.clusterId) ||
    (role.schoolId && String(role.schoolId) === String(actor.schoolId)) ||
    (!role.schoolId && role.clusterId && String(role.clusterId) === String(actor.clusterId));
  
  const assertRoleOwnership = (actor, role) => {
    if (actor.role === ROLES.SUPER_ADMIN) return;
    // Legacy roles without tenant metadata remain globally owned, readable but
    // editable only by Super Admin. Never guess ownership from current users.
    const owns = actor.role === ROLES.CLUSTER_ADMIN
      ? !role.schoolId && role.clusterId && String(role.clusterId) === String(actor.clusterId)
      : role.schoolId && String(role.schoolId) === String(actor.schoolId);
    if (role.isSystem || !owns) throw new ApiError(403, 'Vai trò dùng chung hoặc ngoài phạm vi quản lý');
  };
  const validateDelegatedPermissions = async (actor, entries) => {
    if (!Array.isArray(entries)) throw new ApiError(400, 'permissions phải là danh sách');
    for (const entry of entries) {
      if (!RESOURCES.some(r => r.key === entry.resource) || !Array.isArray(entry.actions) || entry.actions.some(a => !ACTIONS.includes(a))) throw new ApiError(400, 'Quyền không hợp lệ');
      if (actor.role !== ROLES.SUPER_ADMIN) for (const action of entry.actions) {
        if (!(await roleCache.canAccess(actor.role, entry.resource, action))) throw new ApiError(403, 'Không được cấp quyền vượt quá quyền của mình');
      }
    }
  };
  
  /** Admin được quản lý tài khoản / role cùng cấp */
  const PEER_MANAGE_ROLES = [ROLES.SUPER_ADMIN, ROLES.CLUSTER_ADMIN, ROLES.SCHOOL_ADMIN];
  
  const allowsPeerManage = (actor) => PEER_MANAGE_ROLES.includes(actor.role);
  
  const getActorLevel = async (actor) => roleCache.getRoleLevel(actor.role);
  
  /** actor.level < target (thấp hơn), hoặc <= nếu admin peer */
  const canManageLevel = (actor, actorLevel, targetLevel) => {
    if (allowsPeerManage(actor)) return actorLevel <= targetLevel;
    return actorLevel < targetLevel;
  };
  const canManageAccountRole = (actor, role) => {
    if (actor.role === ROLES.CLUSTER_ADMIN) {
      return role.code === ROLES.SCHOOL_ADMIN ||
        (!role.schoolId && role.clusterId && String(role.clusterId) === String(actor.clusterId));
    }
    if (actor.role === ROLES.ACADEMIC_AFFAIRS) {
      return [ROLES.STUDENT, ROLES.PARENT, ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER].includes(role.code);
    }
    return true;
  };
  
  const assertCanManageLevel = async (actor, targetLevel) => {
    const actorLevel = await getActorLevel(actor);
    if (!canManageLevel(actor, actorLevel, targetLevel)) {
      throw new ApiError(
        403,
        allowsPeerManage(actor)
          ? 'Chỉ được quản lý vai trò / tài khoản cùng cấp hoặc thấp hơn'
          : 'Chỉ được quản lý vai trò / tài khoản cấp thấp hơn'
      );
    }
  };
  
  const listRoles = async (actor, query = {}) => {
    await roleCache.ensureLoaded();
    const actorLevel = await getActorLevel(actor);
    const filter = {};
    if (query.status) filter.status = query.status;
    if (query.q) {
      const pattern = safeSearchRegex(query.q);
      if (pattern) {
        filter.$or = [
          { name: pattern },
          { code: pattern },
        ];
      }
    }
  
    let roles = await persistence.rolesFind(filter, { level: 1, code: 1 });
    if (!roles.length && !query.q && !query.status) {
      roles = Array.from((await roleCache.ensureLoaded()).values());
    }
  
    // Chỉ vai trò ngang cấp (admin peer) hoặc thấp hơn
    roles = roles.filter((r) => visibleRole(actor, r) && canManageLevel(actor, actorLevel, r.level));
  
    return roles.map(roleCache.normalizeRoleDoc);
  };
  
  const listAssignableRoles = async (actor) => {
    const actorLevel = await getActorLevel(actor);
    await roleCache.ensureLoaded();
    const roles = await persistence.rolesFind2({ status: STATUS.ACTIVE }, { level: 1 });
    return roles
      .filter((r) => visibleRole(actor, r) && canManageLevel(actor, actorLevel, r.level) && canManageAccountRole(actor, r))
      .map(roleCache.normalizeRoleDoc);
  };
  
  const getPermissionCatalog = () => ({
    resources: RESOURCES,
    actions: ACTIONS,
  });
  
  const createRole = async (actor, data) => {
    const actorLevel = await getActorLevel(actor);
    if (!(await roleCache.canAccess(actor.role, 'roles', 'create')) && actor.role !== ROLES.SUPER_ADMIN) {
      throw new ApiError(403, 'Không có quyền tạo vai trò');
    }
  
    const code = String(data.code || '')
      .toUpperCase()
      .trim();
    const name = String(data.name || '').trim();
    const level = Number(data.level);
  
    if (!code || !name || Number.isNaN(level)) {
      throw new ApiError(400, 'Thiếu code/name/level');
    }
    if (!canManageLevel(actor, actorLevel, level)) {
      throw new ApiError(
        403,
        allowsPeerManage(actor)
          ? 'Level phải cùng cấp hoặc thấp hơn (số lớn hơn hoặc bằng) cấp của bạn'
          : 'Level phải thấp hơn (số lớn hơn) cấp của bạn'
      );
    }
    if (await persistence.createRoleFindOne({ code })) {
      throw new ApiError(400, 'Mã vai trò đã tồn tại');
    }
  
    await validateDelegatedPermissions(actor, data.permissions || []);
    const permissions = mergePermissionEntries(data.permissions || []);
    const role = await persistence.roleCreate({
      code,
      name,
      description: data.description || '',
      level,
      isSystem: false,
      schoolId: ![ROLES.SUPER_ADMIN, ROLES.CLUSTER_ADMIN].includes(actor.role) ? actor.schoolId : null,
      clusterId: actor.role === ROLES.CLUSTER_ADMIN ? actor.clusterId : null,
      status: data.status || STATUS.ACTIVE,
      permissions,
    });
    await roleCache.reload();
    return roleCache.normalizeRoleDoc(role);
  };
  
  const updateRole = async (actor, id, data) => {
    const role = await persistence.roleFindById(objectId(id));
    if (!role) throw new ApiError(404, 'Không tìm thấy vai trò');
    assertRoleOwnership(actor, role);
    if (role.isSystem) throw new ApiError(400, 'Vai trò hệ thống không thể chỉnh sửa');
  
    await assertCanManageLevel(actor, role.level);
  
    if (!(await roleCache.canAccess(actor.role, 'roles', 'update')) && actor.role !== ROLES.SUPER_ADMIN) {
      throw new ApiError(403, 'Không có quyền sửa vai trò');
    }

    const actorLevel = await getActorLevel(actor);
  
    if (data.name !== undefined) role.name = String(data.name).trim();
    if (data.description !== undefined) role.description = data.description;
    if (data.status !== undefined) role.status = data.status;
    if (data.permissions !== undefined) {
      await validateDelegatedPermissions(actor, data.permissions);
      role.permissions = mergePermissionEntries(data.permissions);
    }
    if (data.level !== undefined) {
      const level = Number(data.level);
      if (!canManageLevel(actor, actorLevel, level)) {
        throw new ApiError(
          403,
          allowsPeerManage(actor)
            ? 'Level phải cùng cấp hoặc thấp hơn cấp của bạn'
            : 'Level phải thấp hơn cấp của bạn'
        );
      }
      role.level = level;
    }
    // System roles: cannot change code
    if (!role.isSystem && data.code !== undefined) {
      throw new ApiError(400, 'Không đổi mã vai trò sau khi tạo');
    }
  
    await persistence.updateRoleSave(role);
    await roleCache.reload();
    return roleCache.normalizeRoleDoc(role);
  };
  
  const deleteRole = async (actor, id) => {
    const role = await persistence.roleFindById2(id);
    if (!role) throw new ApiError(404, 'Không tìm thấy vai trò');
    assertRoleOwnership(actor, role);
    if (role.isSystem) throw new ApiError(400, 'Không thể xóa vai trò hệ thống');
  
    await assertCanManageLevel(actor, role.level);
  
    if (!(await roleCache.canAccess(actor.role, 'roles', 'delete')) && actor.role !== ROLES.SUPER_ADMIN) {
      throw new ApiError(403, 'Không có quyền xóa vai trò');
    }
  
    const inUse = await persistence.inUseCountDocuments({ role: role.code });
    if (inUse > 0) {
      throw new ApiError(400, `Còn ${inUse} người dùng đang dùng vai trò này`);
    }
  
    await persistence.deleteRoleFindByIdAndDelete(id);
    await roleCache.reload();
    return true;
  };
  
  const seedSystemRoles = async ({ force = false } = {}) => {
    const codes = Object.keys(ROLE_PERMISSIONS);
    const existingRoles = force ? [] : await persistence.findSystemRoleCandidates(codes);
    const existingByCode = new Map(existingRoles.map(role => [role.code, role]));
    for (const code of codes) {
      const permissions = defaultRolePermissions(code);
      const existing = existingByCode.get(code);
      if (existing) {
        const previous = mergePermissionEntries(existing.permissions);
        const level = existing.level ?? DEFAULT_ROLE_LEVELS[code];
        const changed = JSON.stringify(previous) !== JSON.stringify(permissions);
        if (!existing.isSystem || existing.level !== level || changed) {
          existing.isSystem = true;
          existing.level = level;
          if (changed) existing.permissions = permissions;
          await persistence.seedSystemRolesSave(existing);
        }
        continue;
      }
      await persistence.seedSystemRolesFindOneAndUpdate({ code }, {
          code,
          name: ROLE_LABELS[code] || code,
          description: 'Vai trò hệ thống',
          level: DEFAULT_ROLE_LEVELS[code] ?? 100,
          isSystem: true,
          status: STATUS.ACTIVE,
          permissions,
        }, { upsert: true, new: true, setDefaultsOnInsert: true });
    }
    await roleCache.reload();
  };
  
  return {
    listRoles,
    listAssignableRoles,
    getPermissionCatalog,
    createRole,
    updateRole,
    deleteRole,
    seedSystemRoles,
    getActorLevel,
    assertCanManageLevel,
    canManageLevel,
    canManageAccountRole,
    allowsPeerManage,
    PEER_MANAGE_ROLES,
    visibleRole,
  };
  
}

class RoleService {
  constructor(dependencies) {
    Object.assign(this, createRoleService(dependencies));
  }
}

module.exports = RoleService;
