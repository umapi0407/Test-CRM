const express = require('express');
const router = express.Router();
const notificationController = require('../controllers/notification.controller');
const { authenticateToken } = require('../middleware/auth.middleware');

router.get('/', authenticateToken, notificationController.getNotifications);
router.post('/bulk-delete', authenticateToken, notificationController.bulkDeleteNotifications);
router.delete('/clear-all', authenticateToken, notificationController.clearAllNotifications);
router.put('/:id', authenticateToken, notificationController.updateNotification);
router.delete('/:id', authenticateToken, notificationController.deleteNotification);

module.exports = router;
