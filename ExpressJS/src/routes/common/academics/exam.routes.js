const { authorizePermissionAction, authorizeRead } = require("../../../middleware/common/security/rbac.middleware");
const { PERMISSIONS } = require("../../../config/constants/permissions.config");
const audit = require("../../../middleware/common/security/audit.middleware");
const controller = require('../../../controllers/common/academics/exam.controller');

const register1 = router => {
  router.get('/exams', authorizeRead('exams', { personal: true }), controller.listExams);
  router.get('/exams/:id/roster', authorizePermissionAction('update', PERMISSIONS.MANAGE_EXAMS), controller.roster);
  router.get('/exams/:id', authorizeRead('exams', { personal: true }), controller.getExam);
  router.post('/exams', authorizePermissionAction('create', PERMISSIONS.MANAGE_EXAMS), audit('CREATE', 'Exam'), controller.createExam);
  router.put('/exams/:id', authorizePermissionAction('update', PERMISSIONS.MANAGE_EXAMS), audit('UPDATE', 'Exam'), controller.updateExam);
  router.delete('/exams/:id', authorizePermissionAction('delete', PERMISSIONS.MANAGE_EXAMS), audit('DELETE', 'Exam'), controller.deleteExam);
  router.post('/exams/:id/answer-corrections', authorizePermissionAction('update', PERMISSIONS.MANAGE_EXAMS), audit('REGRADE', 'Exam'), controller.correctAnswers);
  router.post('/exams/:id/attempts', authorizePermissionAction('execute', PERMISSIONS.TAKE_EXAMS), controller.startAttempt);
  router.post('/exam-attempts/:attemptId/submit', authorizePermissionAction('execute', PERMISSIONS.TAKE_EXAMS), controller.submitAttempt);
  router.patch('/exam-attempts/:attemptId/draft', authorizePermissionAction('execute', PERMISSIONS.TAKE_EXAMS), controller.saveAttemptDraft);
  router.post('/exam-attempts/:attemptId/grade', authorizePermissionAction('update', PERMISSIONS.MANAGE_EXAMS), controller.gradeAttempt);
  router.get('/exam-attempts', authorizeRead('exams', { personal: true }), controller.listAttempts);
};

module.exports = { register1 };
