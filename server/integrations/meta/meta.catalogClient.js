const axios = require('axios');
const { baseGraphUrl } = require('./meta.config');
const { MetaError, MetaInvalidCatalogError } = require('./meta.errors');

class MetaCatalogClient {
  /**
   * Fetch Product Sets for a catalog from Meta Business Manager
   * GET /{catalog-id}/product_sets
   */
  async getProductSets(catalogId, accessToken) {
    if (!catalogId || !accessToken) {
      throw new MetaError('Catalog ID and Access Token are required.', 'META_MISSING_CREDENTIALS', 400);
    }

    const url = `${baseGraphUrl}/${catalogId}/product_sets`;

    try {
      console.log(`[META CATALOG CLIENT] Fetching Product Sets for catalog: ${catalogId}`);
      const response = await axios.get(url, {
        headers: { Authorization: `Bearer ${accessToken}` },
        params: {
          fields: 'id,name,filter,product_count',
          limit: 100
        }
      });
      return response.data;
    } catch (err) {
      throw this.handleError(err, 'Failed to fetch Product Sets from Meta Catalog.');
    }
  }

  /**
   * Fetch Products belonging to a specific Meta Product Set
   * GET /{product-set-id}/products
   */
  async getProductSetProducts(productSetId, accessToken) {
    if (!productSetId || !accessToken) {
      throw new MetaError('Product Set ID and Access Token are required.', 'META_MISSING_CREDENTIALS', 400);
    }

    const url = `${baseGraphUrl}/${productSetId}/products`;

    try {
      console.log(`[META CATALOG CLIENT] Fetching products for Product Set: ${productSetId}`);
      const response = await axios.get(url, {
        headers: { Authorization: `Bearer ${accessToken}` },
        params: {
          fields: 'id,name,description,image_url,price,currency,availability,retailer_id',
          limit: 150
        }
      });
      return response.data;
    } catch (err) {
      throw this.handleError(err, 'Failed to fetch products for Product Set from Meta.');
    }
  }

  /**
   * Create a new Product Set in Meta Catalog
   * POST /{catalog-id}/product_sets
   */
  async createProductSet(catalogId, accessToken, { name, filter }) {
    if (!catalogId || !accessToken) {
      throw new MetaError('Catalog ID and Access Token are required.', 'META_MISSING_CREDENTIALS', 400);
    }
    if (!name) {
      throw new MetaError('Product Set name is required.', 'VALIDATION_ERROR', 400);
    }

    const url = `${baseGraphUrl}/${catalogId}/product_sets`;
    const payload = {
      name,
      filter: filter || {}
    };

    try {
      console.log(`[META CATALOG CLIENT] Creating Product Set "${name}" for catalog ${catalogId}`);
      const response = await axios.post(url, payload, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        }
      });
      return response.data; // { id: "metaProductSetId" }
    } catch (err) {
      throw this.handleError(err, 'Failed to create Product Set in Meta Catalog.');
    }
  }

  /**
   * Delete a Product Set from Meta Catalog
   * DELETE /{product-set-id}
   */
  async deleteProductSet(productSetId, accessToken) {
    if (!productSetId || !accessToken) {
      throw new MetaError('Product Set ID and Access Token are required.', 'META_MISSING_CREDENTIALS', 400);
    }

    const url = `${baseGraphUrl}/${productSetId}`;

    try {
      console.log(`[META CATALOG CLIENT] Deleting Product Set: ${productSetId}`);
      const response = await axios.delete(url, {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      return response.data;
    } catch (err) {
      throw this.handleError(err, 'Failed to delete Product Set from Meta Catalog.');
    }
  }

  /**
   * Centralized Meta error handling
   */
  handleError(err, fallbackMessage) {
    const errorData = err.response?.data?.error;
    const errorMsg = errorData?.message || err.message || fallbackMessage;
    const errorCode = errorData?.code;
    const errorDetails = errorData?.error_data?.details;

    console.error(`[META CATALOG CLIENT ERROR] Code: ${errorCode}, Message: ${errorMsg}, Details: ${errorDetails}`);

    if (errorCode === 131009 || (errorDetails && errorDetails.includes('Invalid catalog_id'))) {
      return new MetaInvalidCatalogError(errorMsg, err);
    }

    return new MetaError(errorMsg, 'META_API_ERROR', err.response?.status || 400, err);
  }
}

module.exports = new MetaCatalogClient();
