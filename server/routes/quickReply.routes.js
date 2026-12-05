const express = require('express');
const router = express.Router();
const quickReplyController = require('../controllers/quickReply.controller');
const { authenticateToken } = require('../middleware/auth.middleware');

router.get('/', authenticateToken, quickReplyController.getQuickReplies);
router.post('/', authenticateToken, quickReplyController.createQuickReply);
router.delete('/:id', authenticateToken, quickReplyController.deleteQuickReply);

module.exports = router;
