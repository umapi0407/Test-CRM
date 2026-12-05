const { BulkCampaign, BulkCampaignLog, Template, Setting, Contact } = require('../models');
const { normalizePhone } = require('../utils/phoneNormalizer');
const logger = require('../utils/logger');
const templateMessageService = require('./templateMessage.service');
const { getDisplayError } = require('../utils/errorHelper');
const cacheService = require('./cache.service');
const { toObjectId } = require('../utils/mongoHelper');

class BulkSenderService {
  /**
   * Process a single row record in a campaign
   */
  async processCampaignRecord({ campaign, log, setting, template, io = null }) {
    try {
      const normalizedPhone = normalizePhone(log.phone);
      if (!normalizedPhone) {
        throw new Error('Missing or invalid phone number');
      }

      // Collect body parameters dynamically from log record fields if present, prioritizing parameters array
      let bodyParams = [];
      if (log.parameters && log.parameters.length > 0) {
        bodyParams = log.parameters;
      } else {
        if (log.name) bodyParams.push(log.name);
        if (log.orderId) bodyParams.push(log.orderId);
        if (log.amount) bodyParams.push(log.amount);
      }

      // Send Template Message via unified TemplateMessageService (saves as PENDING, updates on response, prevents webhook placeholder bug)
      const result = await templateMessageService.sendTemplateMessageHelper({
        userId: campaign.userId,
        phone: normalizedPhone,
        templateId: template._id,
        bodyParams,
        headerParam: campaign.headerParam || null,
        authType: 'SYSTEM',
        orderId: log.orderId,
        io,
        preloadedSetting: setting,
        preloadedTemplate: template
      });

      log.status = 'SENT';
      log.metaMessageId = result.metaMessageId;
      log.sentAt = new Date();
      await log.save();

      campaign.sentCount = (campaign.sentCount || 0) + 1;
      await BulkCampaign.updateOne({ _id: campaign._id }, { $inc: { sentCount: 1 } });

      // Atomic upsert so concurrent campaign workers never duplicate contacts or waste a separate findOne + create round-trip
      const contact = await Contact.findOneAndUpdate(
        { userId: campaign.userId, phone: normalizedPhone },
        {
          $setOnInsert: {
            userId: campaign.userId,
            name: log.name || normalizedPhone,
            phone: normalizedPhone,
            tags: ['Bulk Lead'],
            lastActivity: new Date()
          }
        },
        { upsert: true, new: true }
      ).lean();

      if (contact) {
        const userIdStr = campaign.userId.toString();
        cacheService.patchChatSummaryContact(userIdStr, normalizedPhone, contact).catch(() => {});
      }

      return { success: true, metaMessageId: result.metaMessageId };
    } catch (err) {
      const errMsg = err.message || 'Unknown processing error';
      logger.error(`[BULK SENDER LOG ERROR] Failed log ${log._id} for phone ${log.phone}: ${errMsg}`);
      
      const isDev = process.env.DEVELOPMENT === 'true' || process.env.development === 'true';
      const dbError = getDisplayError(errMsg, 'Failed to send bulk message', isDev);
      log.status = 'FAILED';
      log.errorMessage = dbError;
      await log.save();

      campaign.failedCount = (campaign.failedCount || 0) + 1;
      await BulkCampaign.updateOne({ _id: campaign._id }, { $inc: { failedCount: 1 } }).catch(() => {});

      return { success: false, error: errMsg };
    }
  }

  /**
   * Start executing a bulk campaign queue with throttling/delay support
   */
  async executeCampaign(campaignId, io = null) {
    const campaign = await BulkCampaign.findById(campaignId);
    if (!campaign) return;

    campaign.status = 'PROCESSING';
    await campaign.save();
    await cacheService.invalidateCampaigns(campaign.userId, campaign._id);

    const [template, setting] = await Promise.all([
      Template.findById(campaign.templateId).lean(),
      cacheService.getOrSetSetting(campaign.userId, Setting)
    ]);

    if (!template || !setting) {
      campaign.status = 'FAILED';
      await campaign.save();
      await cacheService.invalidateCampaigns(campaign.userId, campaign._id);
      return;
    }

    const pendingLogs = await BulkCampaignLog.find({ campaignId, status: 'PENDING' });
    const delayMs = (campaign.delayPerMessage || 0) * 1000;
    const populatedTemplateSummary = { _id: template._id, name: template.name };

    for (const log of pendingLogs) {
      await this.processCampaignRecord({ campaign, log, setting, template, io });

      if (io) {
        const socketPayload = {
          ...(campaign.toObject ? campaign.toObject() : campaign),
          templateId: populatedTemplateSummary
        };
        io.to(`user_${campaign.userId}`).emit('campaign_status_update', socketPayload);
      }

      if (delayMs > 0) {
        await new Promise(resolve => setTimeout(resolve, delayMs));
      }
    }

    campaign.status = 'COMPLETED';
    await campaign.save();
    await cacheService.invalidateCampaigns(campaign.userId, campaign._id);

    if (io) {
      const finalPayload = {
        ...(campaign.toObject ? campaign.toObject() : campaign),
        templateId: populatedTemplateSummary
      };
      io.to(`user_${campaign.userId}`).emit('campaign_status_update', finalPayload);
    }
  }

  /**
   * Update campaign aggregates (sent, delivered, read, failed counters) in 1 single-pass $group query
   */
  async updateCampaignAggregates(campaignId, io = null) {
    try {
      const statusCounts = await BulkCampaignLog.aggregate([
        { $match: { campaignId: toObjectId(campaignId) } },
        { $group: { _id: '$status', count: { $sum: 1 } } }
      ]);

      let sentCount = 0;
      let deliveredCount = 0;
      let readCount = 0;
      let failedCount = 0;

      for (const row of statusCounts) {
        if (row._id === 'SENT') sentCount = row.count || 0;
        else if (row._id === 'DELIVERED') deliveredCount = row.count || 0;
        else if (row._id === 'READ') readCount = row.count || 0;
        else if (row._id === 'FAILED') failedCount = row.count || 0;
      }

      const campaign = await BulkCampaign.findByIdAndUpdate(
        campaignId,
        {
          $set: {
            sentCount,
            deliveredCount,
            readCount,
            failedCount
          }
        },
        { new: true }
      ).populate('templateId', 'name');

      if (campaign) {
        // Keep Redis cache in sync with latest counter stats
        await cacheService.invalidateCampaigns(campaign.userId, campaignId);
        await cacheService.setCampaign(campaign.userId.toString(), campaignId.toString(), campaign.toObject ? campaign.toObject() : campaign, 300);

        if (io) {
          io.to(`user_${campaign.userId}`).emit('campaign_status_update', campaign);
        }
      }
      return campaign;
    } catch (err) {
      logger.error(`[CAMPAIGN AGGREGATOR] Error updating aggregates for campaign ${campaignId}: ${err.message}`);
      return null;
    }
  }
}

module.exports = new BulkSenderService();
