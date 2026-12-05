const express = require('express');
const router = express.Router();
const commerceController = require('../controllers/commerce.controller');
const { authenticateToken } = require('../middleware/auth.middleware');

// Orders Management Routes
router.get('/', authenticateToken, commerceController.getOrders);
router.get('/:id', authenticateToken, commerceController.getOrderById);
router.patch('/:id/status', authenticateToken, commerceController.updateOrderStatus);

module.exports = router;
