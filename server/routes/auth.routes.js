const express = require('express');
const router = express.Router();
const authController = require('../controllers/auth.controller');
const { authenticateToken } = require('../middleware/auth.middleware');
const {
  loginRateLimiter,
  registerRateLimiter,
  superAdminLoginRateLimiter,
  strictRateLimiter
} = require('../middleware/rateLimiter.middleware');

router.post('/register', registerRateLimiter, authController.register);
router.post('/login', loginRateLimiter, authController.login);
router.post('/super-admin-login', superAdminLoginRateLimiter, authController.superAdminLogin);
router.get('/me', authenticateToken, authController.getMe);
router.put('/profile', authenticateToken, strictRateLimiter, authController.updateProfile);
router.get('/api-key', authenticateToken, authController.getApiKey);
router.post('/api-key/regenerate', authenticateToken, strictRateLimiter, authController.regenerateApiKey);
router.get('/n8n-sso', authenticateToken, authController.getN8nSso);

module.exports = router;
