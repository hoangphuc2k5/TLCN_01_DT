const { authorizePermissionAction, authorizeRead } = require("../../../middleware/common/security/rbac.middleware");
const { PERMISSIONS } = require("../../../config/constants/permissions.config");
const audit = require("../../../middleware/common/security/audit.middleware");
const equipment = require("../../../controllers/common/campus/equipment.controller");

const register1 = router => {
  router.get('/equipment', authorizeRead('equipment'), equipment.list);
  router.post('/equipment', authorizePermissionAction('create', PERMISSIONS.MANAGE_EQUIPMENT), audit('CREATE', 'EquipmentAsset'), equipment.create);
  router.put('/equipment/:id', authorizePermissionAction('update', PERMISSIONS.MANAGE_EQUIPMENT), audit('UPDATE', 'EquipmentAsset'), equipment.update);
  router.get('/equipment-maintenance', authorizeRead('equipment'), equipment.listMaintenance);
  router.post('/equipment-maintenance', authorizePermissionAction('create', PERMISSIONS.MANAGE_EQUIPMENT), audit('CREATE', 'EquipmentMaintenance'), equipment.createMaintenance);
  router.patch('/equipment-maintenance/:id', authorizePermissionAction('execute', PERMISSIONS.MANAGE_EQUIPMENT), audit('UPDATE', 'EquipmentMaintenance'), equipment.updateMaintenance);
};

module.exports = { register1 };
