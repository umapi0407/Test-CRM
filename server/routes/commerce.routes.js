const express = require('express');
const router = express.Router();
const commerceController = require('../controllers/commerce.controller');
const { authenticateToken } = require('../middleware/auth.middleware');

// WhatsApp Interactive Catalog Routes
router.post('/catalog-message', authenticateToken, commerceController.sendCatalogMessage);
router.post('/single-product', authenticateToken, commerceController.sendSingleProduct);
router.post('/multi-product', authenticateToken, commerceController.sendMultiProduct);
router.post('/product-carousel', authenticateToken, commerceController.sendProductCarousel);

module.exports = router;
