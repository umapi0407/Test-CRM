/**
 * Meta WhatsApp Cloud API Pricing Helper
 * Handles extraction, normalization, and categorization of WhatsApp billing metadata.
 * Meta charges for group messages are calculated on the number of recipients to whom
 * a billable message is delivered, with pricing categories (authentication, marketing, utility, service).
 */

class MetaPricingHelper {
  /**
   * Parse pricing object from Meta webhook payload or API response
   * @param {Object} rawPricing - Meta pricing object (e.g., { pricing_model: 'CBP', billable: true, category: 'utility', type: 'regular' })
   * @returns {Object} normalized pricing metadata
   */
  parsePricing(rawPricing) {
    if (!rawPricing || typeof rawPricing !== 'object') {
      return {
        type: null,
        category: null,
        pricingModel: null,
        billable: false
      };
    }

    const pricingModel = rawPricing.pricing_model || rawPricing.pricingModel || 'CBP'; // Conversation-Based Pricing
    const category = (rawPricing.category || rawPricing.conversation_category || 'service').toUpperCase();
    const type = (rawPricing.type || rawPricing.pricing_type || 'regular').toLowerCase();
    const billable = rawPricing.billable !== undefined ? Boolean(rawPricing.billable) : true;

    return {
      type,
      category,
      pricingModel,
      billable
    };
  }

  /**
   * Formats a friendly label and billing badge for the CRM interface
   * @param {Object} pricing 
   * @returns {Object} { label: string, color: string, badge: string }
   */
  getPricingDisplay(pricing) {
    if (!pricing || !pricing.category) {
      return {
        label: 'Standard',
        badge: 'STANDARD',
        color: '#64748b'
      };
    }

    const cat = pricing.category.toUpperCase();
    switch (cat) {
      case 'MARKETING':
        return { label: 'Marketing Message', badge: 'MARKETING', color: '#8b5cf6' };
      case 'UTILITY':
        return { label: 'Utility Message', badge: 'UTILITY', color: '#3b82f6' };
      case 'AUTHENTICATION':
        return { label: 'Auth Code', badge: 'AUTH', color: '#10b981' };
      case 'SERVICE':
        return { label: 'Service Message', badge: 'SERVICE', color: '#059669' };
      default:
        return { label: cat, badge: cat, color: '#64748b' };
    }
  }
}

module.exports = new MetaPricingHelper();
