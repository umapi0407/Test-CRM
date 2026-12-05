const productSetService = require('../services/productSet.service');
const logger = require('../utils/logger');

class ProductSetController {
  /**
   * GET /api/catalogs/:catalogId/product-sets
   */
  async getProductSets(req, res) {
    try {
      const userId = req.user._id;
      const { catalogId } = req.params;
      const result = await productSetService.getProductSets(userId, catalogId, req.query);
      res.json(result);
    } catch (err) {
      logger.error('[PRODUCT SET CONTROLLER] Error in getProductSets:', err);
      res.status(err.status || 500).json({ error: err.message, code: err.code || 'PRODUCT_SET_ERROR' });
    }
  }

  /**
   * POST /api/catalogs/:catalogId/product-sets/sync
   */
  async syncProductSets(req, res) {
    try {
      const userId = req.user._id;
      const { catalogId } = req.params;
      const result = await productSetService.syncProductSets(userId, catalogId);
      res.json(result);
    } catch (err) {
      logger.error('[PRODUCT SET CONTROLLER] Error in syncProductSets:', err);
      res.status(err.status || 400).json({ error: err.message, code: err.code || 'PRODUCT_SET_SYNC_FAILED' });
    }
  }

  /**
   * GET /api/catalogs/:catalogId/product-sets/:setId
   */
  async getProductSetById(req, res) {
    try {
      const userId = req.user._id;
      const { catalogId, setId } = req.params;
      const set = await productSetService.getProductSetById(userId, catalogId, setId);
      res.json(set);
    } catch (err) {
      logger.error('[PRODUCT SET CONTROLLER] Error in getProductSetById:', err);
      res.status(err.status || 400).json({ error: err.message, code: err.code || 'PRODUCT_SET_NOT_FOUND' });
    }
  }

  /**
   * POST /api/catalogs/:catalogId/product-sets
   */
  async createProductSet(req, res) {
    try {
      const userId = req.user._id;
      const { catalogId } = req.params;
      const result = await productSetService.createProductSet(userId, catalogId, req.body);
      res.json(result);
    } catch (err) {
      logger.error('[PRODUCT SET CONTROLLER] Error in createProductSet:', err);
      res.status(err.status || 400).json({ error: err.message, code: err.code || 'PRODUCT_SET_CREATE_FAILED' });
    }
  }

  /**
   * DELETE /api/catalogs/:catalogId/product-sets/:setId
   */
  async deleteProductSet(req, res) {
    try {
      const userId = req.user._id;
      const { catalogId, setId } = req.params;
      const result = await productSetService.deleteProductSet(userId, catalogId, setId);
      res.json(result);
    } catch (err) {
      logger.error('[PRODUCT SET CONTROLLER] Error in deleteProductSet:', err);
      res.status(err.status || 400).json({ error: err.message, code: err.code || 'PRODUCT_SET_DELETE_FAILED' });
    }
  }

  /**
   * GET /api/catalogs/:catalogId/product-sets/:setId/resolve
   */
  async resolveProducts(req, res) {
    try {
      const userId = req.user._id;
      const { catalogId, setId } = req.params;
      const refreshFromMeta = req.query.refresh === 'true';
      const resolved = await productSetService.resolveProducts(userId, catalogId, setId, { refreshFromMeta });
      res.json(resolved);
    } catch (err) {
      logger.error('[PRODUCT SET CONTROLLER] Error in resolveProducts:', err);
      res.status(err.status || 400).json({ error: err.message, code: err.code || 'PRODUCT_SET_RESOLVE_FAILED' });
    }
  }
}

module.exports = new ProductSetController();
