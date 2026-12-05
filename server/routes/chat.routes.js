const express = require('express');
const router = express.Router();
const chatController = require('../controllers/chat.controller');
const { authenticateToken } = require('../middleware/auth.middleware');

router.get('/', authenticateToken, chatController.getChats);
router.post('/clear', authenticateToken, chatController.clearChat);

module.exports = router;
