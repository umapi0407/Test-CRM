const express = require('express');
const router = express.Router();
const settingController = require('../controllers/setting.controller');
const { authenticateToken } = require('../middleware/auth.middleware');

router.get('/', authenticateToken, settingController.getSettings);
router.post('/', authenticateToken, settingController.saveSettings);

module.exports = router;
