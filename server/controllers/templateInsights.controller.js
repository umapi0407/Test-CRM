const templateInsightsService = require('../services/templateInsights.service');
const logger = require('../utils/logger');

class TemplateInsightsController {
  /**
   * GET /api/templates/:id/insights
   * Fetch insights for a given template
   */
  async getInsights(req, res) {
    try {
      const templateId = req.params.id;
      const { startDate, endDate, forceRefresh } = req.query;
      const userId = req.user._id;

      if (!templateId) {
        return res.status(400).json({ success: false, message: 'Template ID is required' });
      }

      const result = await templateInsightsService.getInsights({
        userId,
        templateId,
        startDate,
        endDate,
        forceRefresh: forceRefresh === 'true'
      });

      if (!result.success) {
        const statusCode = result.code === 'NOT_FOUND' ? 404 : 400;
        return res.status(statusCode).json(result);
      }

      return res.status(200).json(result);
    } catch (err) {
      logger.error(`[TEMPLATE INSIGHTS CONTROLLER] Error in getInsights:`, err);
      return res.status(500).json({
        success: false,
        message: err.message || 'Internal server error while fetching template insights'
      });
    }
  }

  /**
   * POST /api/templates/:id/insights/refresh
   * Force refresh insights from Meta API bypassing local cache
   */
  async refreshInsights(req, res) {
    try {
      const templateId = req.params.id;
      const { startDate, endDate } = req.body || {};
      const userId = req.user._id;

      if (!templateId) {
        return res.status(400).json({ success: false, message: 'Template ID is required' });
      }

      const result = await templateInsightsService.getInsights({
        userId,
        templateId,
        startDate,
        endDate,
        forceRefresh: true
      });

      if (!result.success) {
        const statusCode = result.code === 'NOT_FOUND' ? 404 : 400;
        return res.status(statusCode).json(result);
      }

      return res.status(200).json(result);
    } catch (err) {
      logger.error(`[TEMPLATE INSIGHTS CONTROLLER] Error in refreshInsights:`, err);
      return res.status(500).json({
        success: false,
        message: err.message || 'Internal server error while refreshing template insights'
      });
    }
  }
}

module.exports = new TemplateInsightsController();
