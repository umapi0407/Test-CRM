const express = require('express');
const router = express.Router({ mergeParams: true });
const productSetController = require('../controllers/productSet.controller');
const { authenticateToken } = require('../middleware/auth.middleware');
const requireCatalogAccess = require('../middleware/catalogAuth.middleware');

// Base path: /api/catalogs/:catalogId/product-sets or /api/catalog/product-sets
router.get('/', authenticateToken, requireCatalogAccess, productSetController.getProductSets);
router.post('/sync', authenticateToken, requireCatalogAccess, productSetController.syncProductSets);
router.post('/', authenticateToken, requireCatalogAccess, productSetController.createProductSet);
router.get('/:setId', authenticateToken, requireCatalogAccess, productSetController.getProductSetById);
router.delete('/:setId', authenticateToken, requireCatalogAccess, productSetController.deleteProductSet);
router.get('/:setId/resolve', authenticateToken, requireCatalogAccess, productSetController.resolveProducts);

module.exports = router;
