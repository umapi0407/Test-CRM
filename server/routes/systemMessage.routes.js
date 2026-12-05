const express = require('express');
const router = express.Router();
const systemMessageController = require('../controllers/systemMessage.controller');
const { authenticateAdmin, authenticateSuperAdmin } = require('../middleware/auth.middleware');

// Public / User route to fetch active messages
router.get('/active', systemMessageController.getActiveSystemMessages);

// Super Admin management routes
router.get('/', authenticateAdmin, systemMessageController.getSystemMessages);
router.post('/', authenticateSuperAdmin, systemMessageController.createSystemMessage);
router.put('/:id', authenticateSuperAdmin, systemMessageController.updateSystemMessage);
router.patch('/:id/toggle', authenticateSuperAdmin, systemMessageController.toggleActiveSystemMessage);
router.delete('/:id', authenticateSuperAdmin, systemMessageController.deleteSystemMessage);

module.exports = router;
