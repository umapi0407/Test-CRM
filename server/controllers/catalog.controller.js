const axios = require('axios');
const { Setting, Product } = require('../models');
const logger = require('../utils/logger');

class CatalogController {
  /**
   * Get cached catalog products for the logged-in user
   * GET /api/catalog/products
   */
  async getProducts(req, res) {
    try {
      const userId = req.user._id;

      // Find user settings to check catalogId
      const setting = await Setting.findOne({ userId });
      if (!setting || !setting.catalogId) {
        return res.json({
          status: 'NOT_CONNECTED',
          products: [],
          message: 'Catalog is not linked yet.'
        });
      }

      // Fetch cached products
      const search = req.query.search || '';
      const query = { userId, catalogId: setting.catalogId };

      if (search) {
        query.$or = [
          { name: { $regex: search, $options: 'i' } },
          { retailerId: { $regex: search, $options: 'i' } },
          { description: { $regex: search, $options: 'i' } }
        ];
      }

      const products = await Product.find(query).sort({ name: 1 });
      
      res.json({
        status: 'CONNECTED',
        catalogId: setting.catalogId,
        products
      });
    } catch (err) {
      logger.error('[CATALOG CONTROLLER] Error fetching products:', err);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Sync catalog products from Meta Business Manager
   * POST /api/catalog/sync
   */
  async syncProducts(req, res) {
    try {
      const userId = req.user._id;

      // 1. Fetch settings
      const setting = await Setting.findOne({ userId });
      if (!setting || !setting.catalogId || !setting.accessToken) {
        return res.status(400).json({
          error: 'Meta credentials and Catalog ID must be configured in settings before syncing.'
        });
      }

      const { catalogId, accessToken } = setting;
      console.log(`[CATALOG SYNC] Syncing products for user ${req.user.email}, Catalog ID: ${catalogId}`);

      // 2. Query Meta API
      // fields: id, name, description, image_url, price, currency, availability, retailer_id
      const metaUrl = `https://graph.facebook.com/v25.0/${catalogId}/products`;
      
      let response;
      try {
        response = await axios.get(metaUrl, {
          headers: { Authorization: `Bearer ${accessToken}` },
          params: {
            fields: 'id,name,description,image_url,price,currency,availability,retailer_id',
            limit: 150
          }
        });
      } catch (metaErr) {
        const errMsg = metaErr.response?.data?.error?.message || metaErr.message;
        console.error('[CATALOG SYNC] Meta Graph API returned error:', errMsg);
        return res.status(400).json({ error: `Meta Catalog Sync Failed: ${errMsg}` });
      }

      const metaProducts = response.data?.data || [];
      console.log(`[CATALOG SYNC] Synced ${metaProducts.length} items from Meta.`);

      const syncedIds = [];
      const now = new Date();

      // 3. Save / Update inside local cache
      for (const item of metaProducts) {
        let parsedPrice = 0;
        let parsedCurrency = item.currency || 'INR';

        // Parse price from meta payload
        if (item.price) {
          if (typeof item.price === 'string') {
            const match = item.price.replace(/[^\d.]/g, '');
            parsedPrice = parseFloat(match) || 0;
          } else if (typeof item.price === 'number') {
            parsedPrice = item.price;
          }
        }

        const updateData = {
          userId,
          catalogId,
          metaProductId: item.id,
          retailerId: item.retailer_id || item.id,
          name: item.name || 'Unnamed Product',
          description: item.description || '',
          price: parsedPrice,
          currency: parsedCurrency,
          imageUrl: item.image_url || '',
          availability: item.availability || 'in stock',
          status: 'active',
          lastSyncedAt: now
        };

        const doc = await Product.findOneAndUpdate(
          { userId, catalogId, metaProductId: item.id },
          updateData,
          { upsert: true, new: true }
        );
        syncedIds.push(doc._id);
      }

      // Mark other products of this catalog that were NOT returned by Meta as inactive/deleted if necessary
      if (syncedIds.length > 0) {
        await Product.updateMany(
          { userId, catalogId, _id: { $nin: syncedIds } },
          { status: 'inactive', availability: 'out of stock' }
        );
      }

      // Return updated products list
      const updatedProducts = await Product.find({ userId, catalogId }).sort({ name: 1 });
      res.json({
        message: `Successfully synchronized ${metaProducts.length} products with Meta Commerce Manager.`,
        products: updatedProducts
      });

    } catch (err) {
      logger.error('[CATALOG CONTROLLER] Error in syncProducts:', err);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Add a new product to Meta Catalog
   * POST /api/catalog/products
   */
  async addProduct(req, res) {
    try {
      const userId = req.user._id;
      const { retailerId, name, description, price, currency, imageUrl, availability } = req.body;

      if (!retailerId || !name || !price) {
        return res.status(400).json({ error: 'SKU/Retailer ID, Name, and Price are required.' });
      }

      const setting = await Setting.findOne({ userId });
      if (!setting || !setting.catalogId || !setting.accessToken) {
        return res.status(400).json({ error: 'Meta Catalog settings are not configured yet.' });
      }

      const { catalogId, accessToken } = setting;

      // Meta requires price in cents/subunits
      const centsPrice = Math.round(price * 100);

      const params = {
        name,
        retailer_id: retailerId,
        image_url: imageUrl || 'https://images.unsplash.com/photo-1542291026-7eec264c27ff',
        price: centsPrice,
        currency: currency || 'INR',
        availability: availability || 'in stock',
        description: description || '',
        brand: 'CRM Store',
        url: 'https://intency.in',
        condition: 'new'
      };

      const metaUrl = `https://graph.facebook.com/v25.0/${catalogId}/products`;
      
      let metaRes;
      try {
        metaRes = await axios.post(metaUrl, params, {
          headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }
        });
      } catch (metaErr) {
        const errMsg = metaErr.response?.data?.error?.message || metaErr.message;
        console.error('[CATALOG CREATE] Meta API error:', errMsg);
        return res.status(400).json({ error: `Meta Product Creation Failed: ${errMsg}` });
      }

      const metaProductId = metaRes.data?.id;

      // Insert product into local cache
      const newProduct = new Product({
        userId,
        catalogId,
        metaProductId,
        retailerId,
        name,
        description: description || '',
        price,
        currency: currency || 'INR',
        imageUrl: imageUrl || params.image_url,
        availability: availability || 'in stock',
        status: 'active',
        lastSyncedAt: new Date()
      });

      await newProduct.save();

      res.json({
        message: 'Product successfully added to Meta Catalog and synced locally.',
        product: newProduct
      });
    } catch (err) {
      logger.error('[CATALOG CONTROLLER] Error in addProduct:', err);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Bulk add products to Meta Catalog from Excel/CSV upload
   * POST /api/catalog/products/bulk
   */
  async bulkAddProducts(req, res) {
    try {
      const userId = req.user._id;
      const { products } = req.body;

      if (!products || !Array.isArray(products) || products.length === 0) {
        return res.status(400).json({ error: 'Valid products array is required.' });
      }

      const setting = await Setting.findOne({ userId });
      if (!setting || !setting.catalogId || !setting.accessToken) {
        return res.status(400).json({ error: 'Meta Catalog settings are not configured yet.' });
      }

      const { catalogId, accessToken } = setting;
      const metaUrl = `https://graph.facebook.com/v25.0/${catalogId}/products`;

      let successCount = 0;
      const failedItems = [];
      const savedProducts = [];

      // Process in sequential chunks of 5 to avoid Meta rate limits
      const chunkSize = 5;
      for (let i = 0; i < products.length; i += chunkSize) {
        const chunk = products.slice(i, i + chunkSize);
        await Promise.all(
          chunk.map(async (prod) => {
            const rawSku = prod.retailerId || prod.sku || prod.id;
            const rawName = prod.name || prod.title;
            const rawPrice = prod.price !== undefined ? Number(prod.price) : NaN;

            if (!rawSku || !rawName || isNaN(rawPrice) || rawPrice <= 0) {
              failedItems.push({
                sku: rawSku || 'N/A',
                name: rawName || 'N/A',
                error: 'Missing required SKU, Name, or positive Price.'
              });
              return;
            }

            const cleanSku = String(rawSku).trim().replace(/[^a-zA-Z0-9_-]/g, '_');
            const cleanName = String(rawName).trim();
            const cleanCurrency = (prod.currency || 'INR').toUpperCase();
            const cleanAvailability = String(prod.availability || 'in stock').toLowerCase().includes('out')
              ? 'out of stock'
              : 'in stock';

            const centsPrice = Math.round(rawPrice * 100);

            const params = {
              name: cleanName,
              retailer_id: cleanSku,
              image_url: prod.imageUrl || 'https://images.unsplash.com/photo-1542291026-7eec264c27ff',
              price: centsPrice,
              currency: cleanCurrency,
              availability: cleanAvailability,
              description: String(prod.description || '').trim(),
              brand: String(prod.brand || 'CRM Store').trim(),
              url: prod.url || 'https://intency.in',
              condition: 'new'
            };

            try {
              const metaRes = await axios.post(metaUrl, params, {
                headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
                timeout: 15000
              });

              const metaProductId = metaRes.data?.id;

              const savedDoc = await Product.findOneAndUpdate(
                { userId, catalogId, retailerId: cleanSku },
                {
                  userId,
                  catalogId,
                  metaProductId,
                  retailerId: cleanSku,
                  name: cleanName,
                  description: params.description,
                  price: rawPrice,
                  currency: cleanCurrency,
                  imageUrl: params.image_url,
                  availability: cleanAvailability,
                  status: 'active',
                  lastSyncedAt: new Date()
                },
                { upsert: true, new: true }
              );

              successCount++;
              savedProducts.push(savedDoc);
            } catch (metaErr) {
              const errMsg = metaErr.response?.data?.error?.message || metaErr.message;
              logger.warn(`[CATALOG BULK] Failed SKU ${cleanSku}: ${errMsg}`);
              failedItems.push({
                sku: cleanSku,
                name: cleanName,
                error: errMsg
              });
            }
          })
        );
      }

      return res.json({
        success: true,
        message: `Successfully processed ${products.length} products (${successCount} added, ${failedItems.length} failed).`,
        total: products.length,
        imported: successCount,
        failed: failedItems.length,
        failedItems,
        products: savedProducts
      });
    } catch (err) {
      logger.error('[CATALOG CONTROLLER] Error in bulkAddProducts:', err);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Edit a product in Meta Catalog
   * PUT /api/catalog/products/:id
   */
  async editProduct(req, res) {
    try {
      const userId = req.user._id;
      const { id } = req.params;
      const { name, description, price, currency, imageUrl, availability } = req.body;

      const product = await Product.findOne({ userId, _id: id });
      if (!product) {
        return res.status(404).json({ error: 'Product not found.' });
      }

      const setting = await Setting.findOne({ userId });
      if (!setting || !setting.accessToken) {
        return res.status(400).json({ error: 'Meta settings are not configured.' });
      }

      const centsPrice = Math.round(price * 100);

      const params = {
        name: name || product.name,
        description: description !== undefined ? description : product.description,
        price: centsPrice,
        currency: currency || product.currency,
        availability: availability || product.availability,
        image_url: imageUrl || product.imageUrl,
        brand: 'CRM Store',
        url: 'https://intency.in'
      };

      const metaUrl = `https://graph.facebook.com/v25.0/${product.metaProductId}`;

      try {
        await axios.post(metaUrl, params, {
          headers: { Authorization: `Bearer ${setting.accessToken}`, 'Content-Type': 'application/json' }
        });
      } catch (metaErr) {
        const errMsg = metaErr.response?.data?.error?.message || metaErr.message;
        console.error('[CATALOG UPDATE] Meta API error:', errMsg);
        return res.status(400).json({ error: `Meta Product Update Failed: ${errMsg}` });
      }

      // Update local database product
      product.name = params.name;
      product.description = params.description;
      product.price = price;
      product.currency = params.currency;
      product.imageUrl = params.image_url;
      product.availability = params.availability;
      product.lastSyncedAt = new Date();

      await product.save();

      res.json({
        message: 'Product successfully updated in Meta Catalog and local cache.',
        product
      });
    } catch (err) {
      logger.error('[CATALOG CONTROLLER] Error in editProduct:', err);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Delete a product from Meta Catalog
   * DELETE /api/catalog/products/:id
   */
  async deleteProduct(req, res) {
    try {
      const userId = req.user._id;
      const { id } = req.params;

      const product = await Product.findOne({ userId, _id: id });
      if (!product) {
        return res.status(404).json({ error: 'Product not found.' });
      }

      const setting = await Setting.findOne({ userId });
      if (!setting || !setting.accessToken) {
        return res.status(400).json({ error: 'Meta settings are not configured.' });
      }

      const metaUrl = `https://graph.facebook.com/v25.0/${product.metaProductId}`;

      try {
        await axios.delete(metaUrl, {
          headers: { Authorization: `Bearer ${setting.accessToken}` }
        });
      } catch (metaErr) {
        const errMsg = metaErr.response?.data?.error?.message || metaErr.message;
        console.error('[CATALOG DELETE] Meta API error:', errMsg);
        if (metaErr.response?.status !== 404 && metaErr.response?.status !== 400) {
          return res.status(400).json({ error: `Meta Product Deletion Failed: ${errMsg}` });
        }
      }

      await Product.deleteOne({ userId, _id: id });

      res.json({
        message: 'Product successfully deleted from Meta Catalog and local database.'
      });
    } catch (err) {
      logger.error('[CATALOG CONTROLLER] Error in deleteProduct:', err);
      res.status(500).json({ error: err.message });
    }
  }
}

module.exports = new CatalogController();
