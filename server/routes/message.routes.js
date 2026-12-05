const express = require('express');
const router = express.Router();
const messageController = require('../controllers/message.controller');
const { authenticateToken } = require('../middleware/auth.middleware');

router.post('/send-template', authenticateToken, messageController.sendTemplate);
router.post('/send', authenticateToken, messageController.sendMessage);
router.get('/:phone', authenticateToken, messageController.getHistory);
router.put('/:phone/read', authenticateToken, messageController.markAsRead);

module.exports = router;
