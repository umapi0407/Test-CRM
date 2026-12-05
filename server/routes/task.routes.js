const express = require('express');
const router = express.Router();
const taskController = require('../controllers/task.controller');
const { authenticateToken } = require('../middleware/auth.middleware');

router.get('/', authenticateToken, (req, res) => taskController.getTasks(req, res));
router.post('/', authenticateToken, (req, res) => taskController.createTask(req, res));
router.get('/settings/notifications', authenticateToken, (req, res) => taskController.getNotificationSettings(req, res));
router.put('/settings/notifications', authenticateToken, (req, res) => taskController.updateNotificationSettings(req, res));

router.get('/:id', authenticateToken, (req, res) => taskController.getTaskById(req, res));
router.put('/:id', authenticateToken, (req, res) => taskController.updateTask(req, res));
router.patch('/:id/complete', authenticateToken, (req, res) => taskController.completeTask(req, res));
router.patch('/:id/postpone', authenticateToken, (req, res) => taskController.postponeTask(req, res));
router.patch('/:id/cancel', authenticateToken, (req, res) => taskController.cancelTask(req, res));
router.delete('/:id', authenticateToken, (req, res) => taskController.deleteTask(req, res));

module.exports = router;
