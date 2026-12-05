const { ProductSet, Setting, Product } = require('../models');
const metaCatalogClient = require('../integrations/meta/meta.catalogClient');
const productSetResolver = require('./productSetResolver.service');
const { ValidationError, MetaError } = require('../integrations/meta/meta.errors');
const logger = require('../utils/logger');

class ProductSetService {
  /**
   * Fetch Product Sets from Meta Catalog API and sync into local MongoDB.
   *
   * @param {string} userId - User ID
   * @param {string} catalogId - Catalog ID
   */
  async syncProductSets(userId, catalogId) {
    if (!catalogId) {
      throw new ValidationError('Catalog ID is required for Product Set sync.');
    }

    const setting = await Setting.findOne({ userId });
    if (!setting || !setting.accessToken) {
      throw new ValidationError('Meta credentials (access token) are missing. Please configure Meta settings first.');
    }

    const effectiveCatalogId = catalogId || setting.catalogId;
    const { accessToken } = setting;

    console.log(`[PRODUCT SET SERVICE] Syncing Product Sets for user ${userId}, catalog: ${effectiveCatalogId}`);

    // 1. Query Meta Graph API for Product Sets
    const metaSetsResponse = await metaCatalogClient.getProductSets(effectiveCatalogId, accessToken);
    const metaSets = metaSetsResponse.data || [];

    console.log(`[PRODUCT SET SERVICE] Received ${metaSets.length} Product Sets from Meta.`);

    const syncedIds = [];
    const now = new Date();

    // 2. Process each Product Set
    for (const item of metaSets) {
      let productRetailerIds = [];

      // Fetch products contained in this product set to populate productRetailerIds
      try {
        const productsRes = await metaCatalogClient.getProductSetProducts(item.id, accessToken);
        const setProducts = productsRes.data || [];
        productRetailerIds = setProducts.map(p => p.retailer_id || p.id).filter(Boolean);
      } catch (prodErr) {
        logger.warn(`[PRODUCT SET SERVICE] Could not fetch products for Product Set ${item.id}: ${prodErr.message}`);
      }

      const setDocData = {
        userId,
        catalogId: effectiveCatalogId,
        metaProductSetId: item.id,
        name: item.name || 'Unnamed Product Set',
        status: 'active',
        filter: item.filter || {},
        productCount: item.product_count !== undefined ? item.product_count : productRetailerIds.length,
        productRetailerIds,
        source: 'META',
        lastSyncedAt: now
      };

      const doc = await ProductSet.findOneAndUpdate(
        { userId, catalogId: effectiveCatalogId, metaProductSetId: item.id },
        setDocData,
        { upsert: true, new: true }
      );

      syncedIds.push(doc._id);
    }

    // 3. Mark old product sets for this catalog that were NOT returned by Meta as inactive
    if (syncedIds.length > 0) {
      await ProductSet.updateMany(
        { userId, catalogId: effectiveCatalogId, _id: { $nin: syncedIds } },
        { status: 'inactive' }
      );
    }

    // Return updated product sets list
    const updatedSets = await ProductSet.find({ userId, catalogId: effectiveCatalogId, status: 'active' }).sort({ name: 1 });

    return {
      message: `Successfully synchronized ${metaSets.length} Product Sets with Meta Commerce Manager.`,
      count: metaSets.length,
      productSets: updatedSets
    };
  }

  /**
   * Get paginated Product Sets for a catalog
   */
  async getProductSets(userId, catalogId, queryParams = {}) {
    const setting = await Setting.findOne({ userId });
    const effectiveCatalogId = catalogId || setting?.catalogId;

    if (!effectiveCatalogId) {
      return {
        status: 'NOT_CONNECTED',
        productSets: [],
        message: 'Catalog is not linked yet.'
      };
    }

    const { search = '', page = 1, limit = 50 } = queryParams;
    const query = { userId, catalogId: effectiveCatalogId, status: 'active' };

    if (search) {
      query.name = { $regex: search, $options: 'i' };
    }

    const skip = (Math.max(1, parseInt(page)) - 1) * parseInt(limit);
    const total = await ProductSet.countDocuments(query);
    const productSets = await ProductSet.find(query)
      .sort({ name: 1 })
      .skip(skip)
      .limit(parseInt(limit));

    return {
      status: 'CONNECTED',
      catalogId: effectiveCatalogId,
      productSets,
      total,
      page: parseInt(page),
      limit: parseInt(limit)
    };
  }

  /**
   * Get single Product Set by ID
   */
  async getProductSetById(userId, catalogId, setId) {
    const query = { userId };
    if (catalogId) query.catalogId = catalogId;

    if (/^[0-9a-fA-F]{24}$/.test(setId)) {
      query.$or = [{ _id: setId }, { metaProductSetId: setId }];
    } else {
      query.metaProductSetId = setId;
    }

    const productSet = await ProductSet.findOne(query);
    if (!productSet) {
      throw new ValidationError(`Product Set "${setId}" not found.`, 'setId');
    }
    return productSet;
  }

  /**
   * Create a new Product Set in Meta Catalog and sync locally
   */
  async createProductSet(userId, catalogId, { name, retailerIds, filter }) {
    if (!name || !name.trim()) {
      throw new ValidationError('Product Set name is required.', 'name');
    }

    const setting = await Setting.findOne({ userId });
    if (!setting || !setting.accessToken) {
      throw new ValidationError('Meta settings are not configured.');
    }

    const effectiveCatalogId = catalogId || setting.catalogId;
    if (!effectiveCatalogId) {
      throw new ValidationError('Catalog ID is required.');
    }

    // Build filter rule if retailerIds array was supplied
    let setFilter = filter || {};
    if ((!filter || Object.keys(filter).length === 0) && Array.isArray(retailerIds) && retailerIds.length > 0) {
      setFilter = {
        retailer_id: {
          is_any: retailerIds
        }
      };
    }

    // Call Meta API to create Product Set
    const metaResult = await metaCatalogClient.createProductSet(effectiveCatalogId, setting.accessToken, {
      name: name.trim(),
      filter: setFilter
    });

    const metaProductSetId = metaResult.id;

    // Create local MongoDB doc
    const newProductSet = new ProductSet({
      userId,
      catalogId: effectiveCatalogId,
      metaProductSetId,
      name: name.trim(),
      status: 'active',
      filter: setFilter,
      productCount: Array.isArray(retailerIds) ? retailerIds.length : 0,
      productRetailerIds: Array.isArray(retailerIds) ? retailerIds : [],
      source: 'META',
      lastSyncedAt: new Date()
    });

    await newProductSet.save();

    return {
      message: 'Product Set successfully created in Meta Catalog and synced locally.',
      productSet: newProductSet
    };
  }

  /**
   * Delete a Product Set from Meta and local DB
   */
  async deleteProductSet(userId, catalogId, setId) {
    const productSet = await this.getProductSetById(userId, catalogId, setId);

    const setting = await Setting.findOne({ userId });
    if (setting && setting.accessToken && productSet.metaProductSetId) {
      try {
        await metaCatalogClient.deleteProductSet(productSet.metaProductSetId, setting.accessToken);
      } catch (err) {
        logger.warn(`[PRODUCT SET SERVICE] Meta Product Set deletion failed: ${err.message}. Proceeding with local removal.`);
      }
    }

    await ProductSet.deleteOne({ _id: productSet._id });

    return {
      message: 'Product Set successfully deleted.'
    };
  }

  /**
   * Resolve products for a product set
   */
  async resolveProducts(userId, catalogId, setId, options = {}) {
    const setting = await Setting.findOne({ userId });
    if (setting && setting.accessToken) {
      options.accessToken = setting.accessToken;
    }
    return await productSetResolver.resolveProducts(userId, catalogId, setId, options);
  }
}

module.exports = new ProductSetService();
