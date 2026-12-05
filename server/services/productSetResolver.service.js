const { ProductSet, Product } = require('../models');
const { ValidationError } = require('../integrations/meta/meta.errors');
const metaCatalogClient = require('../integrations/meta/meta.catalogClient');
const logger = require('../utils/logger');

class ProductSetResolver {
  /**
   * Resolve a Product Set ID into a normalized list of valid products and product retailer IDs (SKUs).
   * Handles missing, deleted, or unavailable products gracefully.
   *
   * @param {string} userId - User/tenant ID
   * @param {string} catalogId - Catalog ID
   * @param {string} productSetId - Product Set DB ID or Meta Product Set ID
   * @param {object} options - Options e.g. { refreshFromMeta: false, accessToken: string }
   */
  async resolveProducts(userId, catalogId, productSetId, options = {}) {
    if (!productSetId) {
      throw new ValidationError('Product Set ID is required.', 'productSetId');
    }

    // 1. Find Product Set doc in local DB
    let query = { userId };
    if (catalogId) query.catalogId = catalogId;

    if (/^[0-9a-fA-F]{24}$/.test(productSetId)) {
      query.$or = [{ _id: productSetId }, { metaProductSetId: productSetId }];
    } else {
      query.metaProductSetId = productSetId;
    }

    const productSet = await ProductSet.findOne(query);

    if (!productSet) {
      throw new ValidationError(`Product Set "${productSetId}" not found for this account.`, 'productSetId');
    }

    let retailerIds = productSet.productRetailerIds || [];

    // 2. Optionally refresh set products from Meta if requested and accessToken provided
    if (options.refreshFromMeta && options.accessToken && productSet.metaProductSetId) {
      try {
        const metaRes = await metaCatalogClient.getProductSetProducts(productSet.metaProductSetId, options.accessToken);
        const metaItems = metaRes.data || [];
        retailerIds = metaItems.map(item => item.retailer_id || item.id).filter(Boolean);
        
        // Update local ProductSet productRetailerIds and productCount
        productSet.productRetailerIds = retailerIds;
        productSet.productCount = retailerIds.length;
        productSet.lastSyncedAt = new Date();
        await productSet.save();
      } catch (err) {
        logger.warn(`[PRODUCT SET RESOLVER] Failed to refresh products from Meta for set ${productSet.metaProductSetId}, falling back to cached local set data: ${err.message}`);
      }
    }

    // 3. Resolve retailer IDs against local active products
    let products = [];
    if (retailerIds.length > 0) {
      products = await Product.find({
        userId,
        catalogId: productSet.catalogId,
        retailerId: { $in: retailerIds },
        status: 'active'
      }).sort({ name: 1 });
    }

    // If local query returned no products (e.g. products not synced yet), try searching products by metaProductId
    if (products.length === 0 && retailerIds.length > 0) {
      products = await Product.find({
        userId,
        catalogId: productSet.catalogId,
        metaProductId: { $in: retailerIds },
        status: 'active'
      }).sort({ name: 1 });
    }

    // Extract valid active SKUs
    const validRetailerIds = products.map(p => p.retailerId || p.metaProductId).filter(Boolean);

    logger.info(`[PRODUCT SET RESOLVER] Resolved Product Set "${productSet.name}" (${productSet.metaProductSetId}) -> ${validRetailerIds.length} valid active products.`);

    return {
      productSet: {
        id: productSet._id,
        metaProductSetId: productSet.metaProductSetId,
        name: productSet.name,
        catalogId: productSet.catalogId,
        filter: productSet.filter,
        source: productSet.source,
        lastSyncedAt: productSet.lastSyncedAt
      },
      products,
      productRetailerIds: validRetailerIds,
      totalCount: validRetailerIds.length
    };
  }

  /**
   * Alias method expected by WorkflowEngine
   * Resolves a product set ID to a list of product objects / retailer IDs
   */
  async resolveProductSetToProducts(productSetId, userId) {
    const res = await this.resolveProducts(userId, null, productSetId);
    if (res.products && res.products.length > 0) {
      return res.products;
    }
    return (res.productRetailerIds || []).map(id => ({ retailerId: id }));
  }
}

module.exports = new ProductSetResolver();

