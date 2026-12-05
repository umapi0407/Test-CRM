const express = require('express');
const router = express.Router();
const catalogController = require('../controllers/catalog.controller');
const { authenticateToken } = require('../middleware/auth.middleware');
const requireCatalogAccess = require('../middleware/catalogAuth.middleware');

router.get('/products', authenticateToken, requireCatalogAccess, catalogController.getProducts);
router.post('/sync', authenticateToken, requireCatalogAccess, catalogController.syncProducts);
router.post('/products', authenticateToken, requireCatalogAccess, catalogController.addProduct);
router.post('/products/bulk', authenticateToken, requireCatalogAccess, catalogController.bulkAddProducts);
router.put('/products/:id', authenticateToken, requireCatalogAccess, catalogController.editProduct);
router.delete('/products/:id', authenticateToken, requireCatalogAccess, catalogController.deleteProduct);

module.exports = router;
