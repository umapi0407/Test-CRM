const { BulkCampaign, BulkCampaignLog, Notification, Template, Setting } = require('../models');
const bulkSenderService = require('../services/bulkSender.service');
const templateMessageService = require('../services/templateMessage.service');
const cacheService = require('../services/cache.service');
const { getDisplayError } = require('../utils/errorHelper');

class CampaignWorker {
  constructor() {
    this.io = null;
    this.isCampaignWorkerRunning = false;
  }

  /**
   * Start worker processing loop and schedulers
   * @param {object} io Socket.IO instance
   */
  start(io) {
    this.io = io;
    console.log('[CAMPAIGN WORKER] Initializing worker...');

    // Periodically poll for scheduled campaigns (every 10 seconds)
    setInterval(() => {
      this.pollScheduledCampaigns().catch(err => {
        console.error('[SCHEDULER] Error in polling interval:', err);
      });
    }, 10000);

    // Initial startup trigger after 5 seconds
    setTimeout(() => {
      this.triggerCampaignWorker();
    }, 5000);
  }

  async triggerCampaignWorker() {
    if (this.isCampaignWorkerRunning) return;
    this.isCampaignWorkerRunning = true;

    try {
      await this.processCampaignQueue();
    } catch (err) {
      console.error('[CAMPAIGN WORKER] Error in queue processing loop:', err);
    } finally {
      this.isCampaignWorkerRunning = false;
    }
  }

  async processCampaignQueue() {
    // Find one campaign that is in PROCESSING or PENDING status, prioritizing PROCESSING
    let campaign = await BulkCampaign.findOne({ status: 'PROCESSING' });
    if (!campaign) {
      campaign = await BulkCampaign.findOne({ status: 'PENDING' });
    }

    if (!campaign) {
      // No campaigns to process
      return;
    }

    // If status is PENDING, change to PROCESSING
    if (campaign.status === 'PENDING') {
      campaign.status = 'PROCESSING';
      await campaign.save();
      if (this.io) {
        await campaign.populate('templateId', 'name');
        this.io.to(`user_${campaign.userId}`).emit('campaign_status_update', campaign);
      }
    }

    // Get up to 10 pending logs for this campaign
    const logsToProcess = await BulkCampaignLog.find({
      campaignId: campaign._id,
      status: 'PENDING'
    }).limit(10);

    if (logsToProcess.length === 0) {
      const pendingCount = await BulkCampaignLog.countDocuments({ campaignId: campaign._id, status: 'PENDING' });
      if (pendingCount === 0) {
        // Campaign finished processing! Update status to COMPLETED
        campaign.status = 'COMPLETED';
        await campaign.save();
        console.log(`[CAMPAIGN WORKER] Campaign ${campaign.name} (${campaign._id}) completed processing.`);

        // Emit update socket
        const updatedCampaign = await BulkCampaign.findById(campaign._id).populate('templateId', 'name');
        if (this.io) {
          this.io.to(`user_${campaign.userId}`).emit('campaign_status_update', updatedCampaign);
        }
      }

      // Check next campaign after a brief delay
      setTimeout(() => {
        this.triggerCampaignWorker();
      }, 1000);
      return;
    }

    console.log(`[CAMPAIGN WORKER] Processing chunk of ${logsToProcess.length} messages for Campaign ${campaign.name} (${campaign._id})`);

    const [preloadedTemplate, preloadedSetting] = await Promise.all([
      Template.findById(campaign.templateId).lean(),
      cacheService.getOrSetSetting(campaign.userId, Setting)
    ]);

    for (const log of logsToProcess) {
      try {
        let bodyParams = [];
        if (log.parameters && log.parameters.length > 0) {
          bodyParams = log.parameters;
        } else {
          bodyParams = [log.name || '', log.orderId || '', log.amount || ''];
        }

        const result = await templateMessageService.sendTemplateMessageHelper({
          userId: campaign.userId,
          phone: log.phone,
          templateId: campaign.templateId,
          bodyParams,
          headerParam: campaign.headerParam,
          authType: 'SYSTEM',
          orderId: log.orderId,
          io: this.io,
          preloadedSetting,
          preloadedTemplate
        });

        log.status = 'SENT';
        log.metaMessageId = result.metaMessageId;
        log.sentAt = new Date();
        await log.save();
      } catch (sendErr) {
        const errorMsg = sendErr.message || 'Unknown error';
        console.error(`[CAMPAIGN WORKER] Failed to send message to ${log.phone} for campaign ${campaign._id}:`, errorMsg);

        const isDev = process.env.DEVELOPMENT === 'true' || process.env.development === 'true';
        const dbError = getDisplayError(errorMsg, 'Failed to send bulk message', isDev);
        log.status = 'FAILED';
        log.errorMessage = dbError;
        await log.save();
      }

      // Wait between messages in the chunk to avoid hammering Meta API
      const delayMs = (campaign.delayPerMessage || 0) * 1000 + 200;
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }

    // Coalesce campaign aggregate update once per chunk instead of per message
    await bulkSenderService.updateCampaignAggregates(campaign._id, this.io);

    // Check next chunk / next campaign
    setTimeout(() => {
      this.processCampaignQueue()
        .catch(err => console.error('[CAMPAIGN WORKER] Inner loop error:', err));
    }, 1000);
  }

  async pollScheduledCampaigns() {
    const now = new Date();

    // 1. Identify campaigns that were missed (scheduled in the past by > 5 minutes, but status is still SCHEDULED)
    const fiveMinutesAgo = new Date(now.getTime() - 5 * 60 * 1000);
    const missedCampaigns = await BulkCampaign.find({
      status: 'SCHEDULED',
      scheduledAt: { $lt: fiveMinutesAgo }
    });

    for (const campaign of missedCampaigns) {
      campaign.status = 'FAILED';
      await campaign.save();

      // Update all pending logs for this campaign to FAILED
      await BulkCampaignLog.updateMany(
        { campaignId: campaign._id, status: 'PENDING' },
        { $set: { status: 'FAILED', errorMessage: 'Scheduled time missed due to server downtime' } }
      );

      // Generate an in-app notification for the user
      const notif = new Notification({
        userId: campaign.userId,
        title: 'Scheduled Campaign Missed',
        message: `Your scheduled campaign "${campaign.name}" was not completed due to technical issues (system offline). Please reschedule or clone it.`,
        type: 'ERROR'
      });
      await notif.save();

      // Emit real-time notification & campaign status update via Socket.IO
      if (this.io) {
        this.io.to(`user_${campaign.userId}`).emit('new_notification', notif);
        await campaign.populate('templateId', 'name');
        this.io.to(`user_${campaign.userId}`).emit('campaign_status_update', campaign);
      }
      console.warn(`[SCHEDULER] Missed scheduled campaign "${campaign.name}" (${campaign._id}). Marked as FAILED and notified user.`);
    }

    // 2. Identify campaigns that are due now (scheduledAt <= now AND scheduledAt >= fiveMinutesAgo)
    const dueCampaigns = await BulkCampaign.find({
      status: 'SCHEDULED',
      scheduledAt: { $lte: now, $gte: fiveMinutesAgo }
    });

    if (dueCampaigns.length > 0) {
      for (const campaign of dueCampaigns) {
        campaign.status = 'PENDING';
        await campaign.save();

        if (this.io) {
          await campaign.populate('templateId', 'name');
          this.io.to(`user_${campaign.userId}`).emit('campaign_status_update', campaign);
        }
        console.log(`[SCHEDULER] Scheduled campaign "${campaign.name}" is now due. Set to PENDING.`);
      }
      // Start processing queue
      this.triggerCampaignWorker();
    }
  }
}

module.exports = new CampaignWorker();
