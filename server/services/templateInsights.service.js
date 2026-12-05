const axios = require('axios');
const { Template, Setting, TemplateAnalyticsCache } = require('../models');
const logger = require('../utils/logger');

class TemplateInsightsService {
  /**
   * Fetch template analytics from Meta API or cache
   */
  async getInsights({ userId, templateId, startDate, endDate, forceRefresh = false }) {
    try {
      // 1. Fetch Template
      const template = await Template.findOne({ _id: templateId, userId });
      if (!template) {
        return { success: false, code: 'NOT_FOUND', message: 'Template not found or unauthorized' };
      }

      const metaTemplateId = template.metaTemplateId || template.templateId;
      if (!metaTemplateId || metaTemplateId.startsWith('mock_')) {
        // Return clear error if template is not synced with Meta
        return {
          success: false,
          code: 'NO_META_ID',
          message: `Template "${template.name}" is not synced with Meta yet. Please sync templates from Meta first.`
        };
      }

      // 2. Fetch User Settings
      const setting = await Setting.findOne({ userId });
      if (!setting || !setting.accessToken || !setting.businessAccountId) {
        return {
          success: false,
          code: 'NO_SETTINGS',
          message: 'Meta WhatsApp credentials (WABA ID / Access Token) are not configured in settings.'
        };
      }

      // Default date range: past 30 days if not provided
      const end = endDate ? new Date(endDate) : new Date();
      const start = startDate ? new Date(startDate) : new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);

      const startDateStr = start.toISOString().split('T')[0];
      const endDateStr = end.toISOString().split('T')[0];

      // 3. Check Cache if forceRefresh is false
      if (!forceRefresh) {
        const cached = await TemplateAnalyticsCache.findOne({
          userId,
          metaTemplateId,
          startDate: startDateStr,
          endDate: endDateStr
        });

        if (cached) {
          const ageMinutes = (Date.now() - new Date(cached.fetchedAt).getTime()) / (1000 * 60);
          if (ageMinutes < (cached.ttlMinutes || 60)) {
            logger.info(`[TEMPLATE INSIGHTS] Serving cached analytics for template ${metaTemplateId} (${startDateStr} to ${endDateStr})`);
            return {
              success: true,
              cached: true,
              data: {
                templateName: template.name,
                templateCategory: template.category,
                templateLanguage: template.language,
                metaTemplateId,
                startDate: startDateStr,
                endDate: endDateStr,
                summary: cached.computedStats,
                dailyBreakdown: cached.dailyBreakdown,
                fetchedAt: cached.fetchedAt,
                analyticsEnabled: cached.analyticsEnabled
              }
            };
          }
        }
      }

      // 4. Mock Token handling for testing/dev environments
      if (setting.accessToken.startsWith('EAAG_MOCK') || setting.businessAccountId.startsWith('mock_')) {
        logger.info(`[TEMPLATE INSIGHTS] Mock credentials detected. Returning generated mock analytics.`);
        const mockBreakdown = this._generateMockDailyBreakdown(startDateStr, endDateStr);
        const mockSummary = this._computeSummary(mockBreakdown);

        return {
          success: true,
          cached: false,
          isMock: true,
          data: {
            templateName: template.name,
            templateCategory: template.category,
            templateLanguage: template.language,
            metaTemplateId,
            startDate: startDateStr,
            endDate: endDateStr,
            summary: mockSummary,
            dailyBreakdown: mockBreakdown,
            fetchedAt: new Date(),
            analyticsEnabled: true
          }
        };
      }

      // 5. Build Meta Graph API Call
      const startUnix = Math.floor(new Date(`${startDateStr}T00:00:00Z`).getTime() / 1000);
      const endUnix = Math.floor(new Date(`${endDateStr}T23:59:59Z`).getTime() / 1000);
      const wabaId = setting.businessAccountId;

      const buildMetaUrl = (includeCost = true) => {
        const metrics = includeCost
          ? '["SENT","DELIVERED","READ","CLICKED","COST"]'
          : '["SENT","DELIVERED","READ","CLICKED"]';
        const fields = `template_analytics.start(${startUnix}).end(${endUnix}).granularity(DAILY).template_ids(["${metaTemplateId}"]).metric_types(${metrics})`;
        return `https://graph.facebook.com/v25.0/${wabaId}?fields=${encodeURIComponent(fields)}`;
      };

      logger.info(`[TEMPLATE INSIGHTS] Calling Meta Graph API for template ${metaTemplateId} (WABA: ${wabaId})`);

      let metaResponse;
      try {
        try {
          metaResponse = await axios.get(buildMetaUrl(true), {
            headers: { Authorization: `Bearer ${setting.accessToken}` },
            timeout: 15000
          });
        } catch (firstErr) {
          const firstErrMsg = firstErr.response?.data?.error?.message || '';
          if (firstErrMsg.toLowerCase().includes('metric') || firstErrMsg.toLowerCase().includes('cost')) {
            logger.warn(`[TEMPLATE INSIGHTS] Retrying Meta Graph API without COST metric for ${metaTemplateId}`);
            metaResponse = await axios.get(buildMetaUrl(false), {
              headers: { Authorization: `Bearer ${setting.accessToken}` },
              timeout: 15000
            });
          } else {
            throw firstErr;
          }
        }
      } catch (err) {
        const errorData = err.response?.data?.error || {};
        const errorMsg = errorData.message || err.message;
        const subcode = errorData.error_subcode;

        logger.error(`[TEMPLATE INSIGHTS] Meta API error for template ${metaTemplateId}:`, errorData);

        // Check for analytics opt-in error
        if (subcode === 2494084 || errorMsg.toLowerCase().includes('opt-in') || errorMsg.toLowerCase().includes('analytics')) {
          await TemplateAnalyticsCache.findOneAndUpdate(
            { userId, metaTemplateId, startDate: startDateStr, endDate: endDateStr },
            {
              userId,
              templateId: template._id,
              metaTemplateId,
              wabaId,
              startDate: startDateStr,
              endDate: endDateStr,
              metaError: errorMsg,
              analyticsEnabled: false,
              fetchedAt: new Date()
            },
            { upsert: true, new: true }
          );

          return {
            success: false,
            code: 'ANALYTICS_NOT_ENABLED',
            message: 'Template Analytics is not enabled for this WhatsApp Business Account. Please enable insights in Meta WhatsApp Manager.'
          };
        }

        return {
          success: false,
          code: 'META_API_ERROR',
          message: `Meta API Error: ${errorMsg}`
        };
      }


      // 6. Process Meta Response
      const analyticsData = metaResponse.data?.template_analytics?.data?.[0];
      const dataPoints = analyticsData?.data_points || [];

      const dailyBreakdown = dataPoints.map(dp => {
        const dateStr = new Date(dp.start * 1000).toISOString().split('T')[0];
        let dayCost = null;
        if (Array.isArray(dp.cost) && dp.cost.length > 0) {
          dayCost = dp.cost.reduce((sum, c) => sum + (Number(c.value) || 0), 0);
        }
        return {
          date: dateStr,
          sent: Number(dp.sent) || 0,
          delivered: Number(dp.delivered) || 0,
          read: Number(dp.read) || 0,
          clicked: Number(dp.clicked) || 0,
          cost: dayCost
        };
      });

      const summary = this._computeSummary(dailyBreakdown);

      // 7. Save to Cache DB
      await TemplateAnalyticsCache.findOneAndUpdate(
        { userId, metaTemplateId, startDate: startDateStr, endDate: endDateStr },
        {
          userId,
          templateId: template._id,
          metaTemplateId,
          wabaId,
          startDate: startDateStr,
          endDate: endDateStr,
          granularity: 'DAILY',
          rawAnalytics: metaResponse.data,
          computedStats: summary,
          dailyBreakdown,
          fetchedAt: new Date(),
          ttlMinutes: 60,
          analyticsEnabled: true,
          metaError: null
        },
        { upsert: true, new: true }
      );

      return {
        success: true,
        cached: false,
        data: {
          templateName: template.name,
          templateCategory: template.category,
          templateLanguage: template.language,
          metaTemplateId,
          startDate: startDateStr,
          endDate: endDateStr,
          summary,
          dailyBreakdown,
          fetchedAt: new Date(),
          analyticsEnabled: true
        }
      };
    } catch (err) {
      logger.error(`[TEMPLATE INSIGHTS] Unexpected service error:`, err);
      return {
        success: false,
        code: 'SERVER_ERROR',
        message: err.message || 'An unexpected error occurred while fetching template insights.'
      };
    }
  }

  /**
   * Helper to compute aggregate summary statistics
   */
  _computeSummary(dailyBreakdown) {
    let totalSent = 0;
    let totalDelivered = 0;
    let totalRead = 0;
    let totalClicked = 0;
    let totalCost = 0;
    let hasCostData = false;

    dailyBreakdown.forEach(dp => {
      totalSent += dp.sent || 0;
      totalDelivered += dp.delivered || 0;
      totalRead += dp.read || 0;
      totalClicked += dp.clicked || 0;
      if (dp.cost !== null && dp.cost !== undefined) {
        hasCostData = true;
        totalCost += dp.cost;
      }
    });

    const deliveryRate = totalSent > 0 ? ((totalDelivered / totalSent) * 100).toFixed(1) + '%' : 'N/A';
    const readRate = totalDelivered > 0 ? ((totalRead / totalDelivered) * 100).toFixed(1) + '%' : 'N/A';
    const clickRate = totalRead > 0 ? ((totalClicked / totalRead) * 100).toFixed(1) + '%' : 'N/A';

    return {
      totalSent,
      totalDelivered,
      totalRead,
      totalClicked,
      totalCost: hasCostData ? Number(totalCost.toFixed(4)) : null,
      deliveryRate,
      readRate,
      clickRate
    };
  }

  /**
   * Helper to generate mock daily breakdown for development
   */
  _generateMockDailyBreakdown(startDateStr, endDateStr) {
    const breakdown = [];
    const curr = new Date(startDateStr);
    const end = new Date(endDateStr);

    while (curr <= end) {
      const dateStr = curr.toISOString().split('T')[0];
      const sent = Math.floor(Math.random() * 50) + 10;
      const delivered = Math.floor(sent * (0.85 + Math.random() * 0.12));
      const read = Math.floor(delivered * (0.6 + Math.random() * 0.3));
      const clicked = Math.floor(read * (0.1 + Math.random() * 0.3));
      const cost = Number((sent * 0.008).toFixed(4));

      breakdown.push({
        date: dateStr,
        sent,
        delivered,
        read,
        clicked,
        cost
      });

      curr.setDate(curr.getDate() + 1);
    }
    return breakdown;
  }
}

module.exports = new TemplateInsightsService();
