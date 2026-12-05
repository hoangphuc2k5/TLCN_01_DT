const { authorizePermissionAction, authorizeRoles } = require('../../../middleware/common/security/rbac.middleware');
const { PERMISSIONS } = require('../../../config/constants/permissions.config');
const { ROLES } = require('../../../config/constants/roles.config');
const audit = require('../../../middleware/common/security/audit.middleware');
const controller = require('../../../controllers/common/payments/school-payment-settings.controller');

const register1 = router => {
  router.get('/school-payment-settings/vnpay', authorizeRoles(ROLES.SCHOOL_ADMIN), authorizePermissionAction('view', PERMISSIONS.MANAGE_PAYMENT_SETTINGS), controller.getVnpay);
  router.put('/school-payment-settings/vnpay', authorizeRoles(ROLES.SCHOOL_ADMIN), authorizePermissionAction('update', PERMISSIONS.MANAGE_PAYMENT_SETTINGS), audit('UPDATE', 'SchoolPaymentSettings'), controller.saveVnpay);
  router.delete('/school-payment-settings/vnpay', authorizeRoles(ROLES.SCHOOL_ADMIN), authorizePermissionAction('update', PERMISSIONS.MANAGE_PAYMENT_SETTINGS), audit('DISABLE', 'SchoolPaymentSettings'), controller.disableVnpay);
};

module.exports = { register1 };
