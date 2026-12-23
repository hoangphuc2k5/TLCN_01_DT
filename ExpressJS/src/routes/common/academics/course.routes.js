const controller = require('../../../controllers/common/academics/course.controller');
const register1 = router => {
  router.get('/courses', controller.list);
  router.get('/courses/:id', controller.detail);
  router.post('/courses/:id/sections', controller.createSection);
  router.patch('/courses/:id/sections/:sectionId', controller.updateSection);
  router.put('/courses/:id/items', controller.place);
};
module.exports = { register1 };
