const { authorizePermissionAction } = require("../../middleware/common/security/rbac.middleware");
const { PERMISSIONS } = require("../../config/constants/permissions.config");
const audit = require("../../middleware/common/security/audit.middleware");
const controller = require('../../controllers/teacher/grade.controller');

const register1 = router => {
  router.get('/grades', controller.listGrades);
  router.post('/grades', authorizePermissionAction(['create', 'update'], PERMISSIONS.ENTER_GRADES), audit('UPSERT', 'Grade'), controller.upsertGrade);
  router.post('/grades/:id/scores', authorizePermissionAction('update', PERMISSIONS.ENTER_GRADES), controller.addScore);
  router.post('/assignment-submissions/:submissionId/sync-grade', authorizePermissionAction('view', PERMISSIONS.MANAGE_ASSIGNMENTS), authorizePermissionAction(['create', 'update'], PERMISSIONS.ENTER_GRADES), audit('SYNC_HOMEWORK', 'Grade'), controller.syncHomeworkScore);
  router.post('/exam-attempts/:attemptId/sync-grade', authorizePermissionAction('view', PERMISSIONS.MANAGE_EXAMS), authorizePermissionAction(['create', 'update'], PERMISSIONS.ENTER_GRADES), audit('SYNC_EXAM', 'Grade'), controller.syncExamScore);
};

module.exports = { register1 };
