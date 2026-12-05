const express = require('express');
const router = express.Router();
const adminController = require('../controllers/admin.controller');
const { authenticateAdmin } = require('../middleware/auth.middleware');
const {
  loginRateLimiter,
  registerRateLimiter,
  strictRateLimiter
} = require('../middleware/rateLimiter.middleware');

router.get('/auth/exists', adminController.checkExists);
router.post('/auth/register', registerRateLimiter, adminController.register);
router.post('/auth/login', loginRateLimiter, adminController.login);
router.put('/auth/profile', authenticateAdmin, strictRateLimiter, adminController.updateProfile);

router.get('/users', authenticateAdmin, adminController.getUsers);
router.post('/users', authenticateAdmin, adminController.createUser);
router.put('/users/:id', authenticateAdmin, adminController.updateUser);
router.delete('/users/:id', authenticateAdmin, adminController.deleteUser);

router.get('/templates', authenticateAdmin, adminController.getAdminTemplates);
router.post('/templates', authenticateAdmin, adminController.createAdminTemplate);
router.put('/templates/:id', authenticateAdmin, adminController.updateAdminTemplate);
router.delete('/templates/:id', authenticateAdmin, adminController.deleteAdminTemplate);

module.exports = router;
