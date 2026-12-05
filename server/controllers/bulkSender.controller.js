const path = require('path');
const fs = require('fs');
const { BulkCampaign, BulkCampaignLog, Template } = require('../models');
const bulkSenderService = require('../services/bulkSender.service');
const { normalizePhone } = require('../utils/phoneNormalizer');
const { getDailyMessageUsage } = require('../services/metaLimit.service');
const { logActivity } = require('../utils/activityLogger');
const cacheService = require('../services/cache.service');
const { getPublicBaseUrl } = require('../utils/urlHelper');

const uploadsDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

class BulkSenderController {
  /**
   * Upload campaign header media file to local server storage (uploads/)
   * POST /api/campaigns/upload
   */
  async uploadCampaignMedia(req, res) {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No media file provided.' });
      }

      const publicBaseUrl = await getPublicBaseUrl(req);
      const relativeUrl = `/uploads/${req.file.filename}`;
      const absoluteUrl = `${publicBaseUrl}${relativeUrl}`;

      console.log(`[CAMPAIGN UPLOAD] Successfully saved campaign media file: ${req.file.filename} (${req.file.size} bytes)`);

      return res.status(200).json({
        success: true,
        url: relativeUrl,
        absoluteUrl,
        fileName: req.file.originalname,
        diskFileName: req.file.filename,
        mimetype: req.file.mimetype,
        size: req.file.size
      });
    } catch (err) {
      console.error('[CAMPAIGN UPLOAD ERROR] Failed to upload campaign media:', err);
      return res.status(500).json({ error: err.message || 'Failed to upload media file' });
    }
  }

  /**
   * Migrate legacy Base64 images in BulkCampaign documents to local uploads/ files
   * POST /api/campaigns/migrate-images
   */
  async migrateLegacyImages(req, res) {
    try {
      const campaigns = await BulkCampaign.find({
        userId: req.user._id,
        headerParam: { $regex: /^data:/ }
      });

      if (campaigns.length === 0) {
        return res.json({ message: 'No legacy Base64 campaigns found for this user.', migratedCount: 0 });
      }

      let migratedCount = 0;
      let totalBytesSaved = 0;

      for (const campaign of campaigns) {
        const rawHeader = campaign.headerParam;
        totalBytesSaved += rawHeader.length;

        const mimeMatch = rawHeader.match(/^data:([^;]+);base64,(.+)$/);
        let buffer;
        let ext = 'png';

        if (mimeMatch) {
          const mime = mimeMatch[1];
          ext = mime.split('/')[1] || 'png';
          if (ext === 'jpeg') ext = 'jpg';
          buffer = Buffer.from(mimeMatch[2], 'base64');
        } else {
          const commaIdx = rawHeader.indexOf(',');
          const b64 = commaIdx !== -1 ? rawHeader.substring(commaIdx + 1) : rawHeader;
          buffer = Buffer.from(b64, 'base64');
        }

        const diskFileName = `campaign_${campaign._id}_${Date.now()}.${ext}`;
        const diskPath = path.join(uploadsDir, diskFileName);
        fs.writeFileSync(diskPath, buffer);

        campaign.headerParam = `/uploads/${diskFileName}`;
        await campaign.save();
        migratedCount++;
      }

      await cacheService.invalidateCampaigns(req.user._id);

      return res.json({
        message: `Successfully migrated ${migratedCount} campaign(s).`,
        migratedCount,
        mbSaved: (totalBytesSaved / 1024 / 1024).toFixed(2)
      });
    } catch (err) {
      console.error('[CAMPAIGN MIGRATION ERROR]', err);
      return res.status(500).json({ error: err.message });
    }
  }

  /**
   * Create & launch bulk campaign
   * POST /api/campaigns
   */
  async createCampaign(req, res) {
    try {
      let { name, templateId, headerParam, records, scheduledAt, delayPerMessage } = req.body;

      // Check daily Meta message limit
      const usage = await getDailyMessageUsage(req.user._id);
      if (usage.isExhausted) {
        await logActivity({
          userId: req.user._id,
          action: 'LIMIT_REACHED',
          description: `Blocked campaign "${name}" creation: Daily Meta limit reached (${usage.sentToday}/${usage.dailyLimit})`,
          metadata: { name, sentToday: usage.sentToday, dailyLimit: usage.dailyLimit },
          type: 'bulk'
        });
        return res.status(400).json({
          error: `Daily Meta message limit reached (${usage.sentToday}/${usage.dailyLimit} messages sent today). Please try again after 24 hours.`
        });
      }

      if (!name || !templateId || !records || !Array.isArray(records) || records.length === 0) {
        return res.status(400).json({ error: 'Name, templateId, and valid non-empty records array are required' });
      }

      const template = await Template.findOne({ userId: req.user._id, _id: templateId });
      if (!template) {
        return res.status(404).json({ error: 'Template not found' });
      }

      // Safeguard: If headerParam contains a Base64 string, write to uploads/ and replace with URL
      let resolvedHeaderParam = headerParam;
      if (resolvedHeaderParam && typeof resolvedHeaderParam === 'string' && resolvedHeaderParam.startsWith('data:')) {
        try {
          const mimeMatch = resolvedHeaderParam.match(/^data:([^;]+);base64,(.+)$/);
          let buffer;
          let ext = 'png';
          if (mimeMatch) {
            const mime = mimeMatch[1];
            ext = mime.split('/')[1] || 'png';
            if (ext === 'jpeg') ext = 'jpg';
            buffer = Buffer.from(mimeMatch[2], 'base64');
          } else {
            const commaIdx = resolvedHeaderParam.indexOf(',');
            const b64 = commaIdx !== -1 ? resolvedHeaderParam.substring(commaIdx + 1) : resolvedHeaderParam;
            buffer = Buffer.from(b64, 'base64');
          }

          const diskFileName = `campaign_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${ext}`;
          const diskPath = path.join(uploadsDir, diskFileName);
          fs.writeFileSync(diskPath, buffer);
          resolvedHeaderParam = `/uploads/${diskFileName}`;
          console.log(`[CAMPAIGN AUTO-CONVERT] Saved Base64 headerParam to local disk: ${diskPath}`);
        } catch (convErr) {
          console.error('[CAMPAIGN AUTO-CONVERT ERROR] Failed to save base64 to file:', convErr.message);
        }
      }

      const validLogsData = [];
      for (const rec of records) {
        const rawPhone = rec.phone || rec.phone_number || rec.mobile || rec['Phone'] || rec['Mobile'];
        if (!rawPhone) continue;

        const cleanPhone = normalizePhone(rawPhone);
        if (!cleanPhone) continue;

        validLogsData.push({
          phone: cleanPhone,
          name: rec.name || rec['Name'] || '',
          orderId: rec.orderId || rec.order_id || rec['Order ID'] || '',
          amount: rec.amount || rec['Amount'] || '',
          parameters: rec.parameters || [],
          status: 'PENDING'
        });
      }

      if (validLogsData.length === 0) {
        return res.status(400).json({ error: 'No valid phone numbers found in records. "phone" column is required.' });
      }

      const isScheduled = Boolean(scheduledAt);
      const campaign = new BulkCampaign({
        userId: req.user._id,
        name,
        templateId,
        headerParam: resolvedHeaderParam,
        status: isScheduled ? 'SCHEDULED' : 'PENDING',
        totalRecords: validLogsData.length,
        scheduledAt: isScheduled ? new Date(scheduledAt) : undefined,
        delayPerMessage: Number(delayPerMessage) || 0
      });

      await campaign.save();

      const logDocs = validLogsData.map(log => ({
        ...log,
        campaignId: campaign._id,
        userId: req.user._id
      }));

      await BulkCampaignLog.insertMany(logDocs);

      // Invalidate campaign list cache so UI immediately sees new campaign
      await cacheService.invalidateCampaigns(req.user._id);

      await logActivity({
        userId: req.user._id,
        action: 'SEND_BULK',
        description: `Launched bulk campaign "${campaign.name}" to ${campaign.totalRecords} contacts`,
        metadata: { campaignId: campaign._id, campaignName: campaign.name, totalRecords: campaign.totalRecords },
        type: 'bulk'
      });

      console.log(`[CAMPAIGN] Created campaign: ${campaign.name} with status ${campaign.status} for user: ${req.user.email}`);

      if (!isScheduled) {
        // Trigger campaign execution asynchronously
        bulkSenderService.executeCampaign(campaign._id, req.app.get('io') || req.app.get('socketio'));
      }

      await campaign.populate('templateId', 'name');
      return res.status(201).json(campaign);
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  /**
   * Get campaign list
   * GET /api/campaigns
   */
  async getCampaigns(req, res) {
    try {
      const page = parseInt(req.query.page) || 1;
      const limit = parseInt(req.query.limit) || 10;
      const raw = req.query.raw === 'true';
      const skip = (page - 1) * limit;

      // 1. Try fetching from Redis Cache first
      const cached = await cacheService.getCampaignsList(req.user._id.toString(), page, limit, raw);
      if (cached) {
        return res.json(cached);
      }

      // 2. Query MongoDB in parallel with .lean() for minimal overhead
      const [total, campaigns] = await Promise.all([
        BulkCampaign.countDocuments({ userId: req.user._id }),
        BulkCampaign.find({ userId: req.user._id })
          .populate('templateId', 'name')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .allowDiskUse(true)
          .lean()
      ]);

      let responseData;
      if (raw) {
        responseData = campaigns;
      } else {
        responseData = {
          campaigns,
          pagination: {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
            hasMore: page * limit < total
          }
        };
      }

      // 3. Cache response in Redis for 5 minutes
      await cacheService.setCampaignsList(req.user._id.toString(), page, limit, raw, responseData, 300);

      return res.json(responseData);
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  /**
   * Get campaign status and metadata
   * GET /api/campaigns/:id
   */
  async getCampaignById(req, res) {
    try {
      // 1. Try reading from Redis Cache
      const cached = await cacheService.getCampaign(req.user._id.toString(), req.params.id);
      if (cached) {
        return res.json(cached);
      }

      const campaign = await BulkCampaign.findOne({ userId: req.user._id, _id: req.params.id })
        .populate('templateId', 'name')
        .lean();
      if (!campaign) {
        return res.status(404).json({ error: 'Campaign not found' });
      }

      // 2. Cache in Redis
      await cacheService.setCampaign(req.user._id.toString(), req.params.id, campaign, 300);

      return res.json(campaign);
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  /**
   * Get campaign logs (Paginated from MongoDB, Page 1 cached in Redis)
   * GET /api/campaigns/:id/logs
   */
  async getCampaignLogs(req, res) {
    try {
      const page = parseInt(req.query.page) || 1;
      const limit = parseInt(req.query.limit) || 30; // 30 logs per page batch
      const skip = (page - 1) * limit;
      const status = (req.query.status || '').toUpperCase();

      const campaign = await BulkCampaign.findOne({ userId: req.user._id, _id: req.params.id })
        .select('_id')
        .lean();
      if (!campaign) {
        return res.status(404).json({ error: 'Campaign not found' });
      }

      // 1. For Page 1, check fast Redis preview cache first (sub-5ms)
      if (page === 1) {
        const cachedLogs = await cacheService.getCampaignLogs(campaign._id.toString(), status, page, limit);
        if (cachedLogs) {
          return res.json(cachedLogs);
        }
      }

      // 2. Fetch count + logs in parallel from MongoDB with lean() and projection
      const query = { campaignId: campaign._id };
      if (status) {
        query.status = status;
      }

      const [total, logs] = await Promise.all([
        BulkCampaignLog.countDocuments(query),
        BulkCampaignLog.find(query)
          .select('phone name orderId amount parameters metaMessageId status errorMessage sentAt createdAt')
          .sort({ createdAt: 1 })
          .skip(skip)
          .limit(limit)
          .lean()
      ]);

      const responseData = {
        logs,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
          hasMore: page * limit < total
        }
      };

      // 3. Cache Page 1 with 2 minutes TTL for fast revisiting without wasting Redis RAM
      if (page === 1) {
        await cacheService.setCampaignLogs(campaign._id.toString(), status, page, limit, responseData, 120);
      }

      return res.json(responseData);
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  /**
   * Retry failed campaign messages
   * POST /api/campaigns/:id/retry
   */
  async retryCampaign(req, res) {
    try {
      const campaign = await BulkCampaign.findOne({ userId: req.user._id, _id: req.params.id });
      if (!campaign) {
        return res.status(404).json({ error: 'Campaign not found' });
      }

      const result = await BulkCampaignLog.updateMany(
        { campaignId: campaign._id, status: 'FAILED' },
        { $set: { status: 'PENDING', errorMessage: null } }
      );

      if (result.matchedCount > 0) {
        campaign.status = 'PROCESSING';
        await campaign.save();

        // Invalidate Redis caches for this campaign and user
        await cacheService.invalidateCampaigns(req.user._id, campaign._id);

        // Recalculate aggregates immediately so that UI counters reset
        await bulkSenderService.updateCampaignAggregates(campaign._id, req.app.get('io') || req.app.get('socketio'));
        console.log(`[CAMPAIGN] Retrying ${result.matchedCount} failed logs for campaign: ${campaign.name}`);
        // Run bulk execution service asynchronously
        bulkSenderService.executeCampaign(campaign._id, req.app.get('io') || req.app.get('socketio'));
      }

      return res.json({ message: `Retrying ${result.matchedCount} failed records`, campaign });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

   

  /**
   * Download campaign report in CSV format
   * GET /api/campaigns/:id/report
   */
  async downloadReport(req, res) {
    try {
      const campaign = await BulkCampaign.findOne({ userId: req.user._id, _id: req.params.id })
        .select('name')
        .lean();
      if (!campaign) {
        return res.status(404).json({ error: 'Campaign not found' });
      }

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="campaign_${(campaign.name || 'export').replace(/[^a-zA-Z0-9]/g, '_')}_report.csv"`);

      res.write('Phone,Name,OrderId,Amount,Status,MetaMessageId,ErrorMessage,SentAt\n');

      const logQuery = BulkCampaignLog.find({ campaignId: campaign._id })
        .select('phone name orderId amount status metaMessageId errorMessage sentAt')
        .sort({ createdAt: 1 });

      const writeCsvRow = (log) => {
        const escapedName = (log.name || '').replace(/"/g, '""');
        const escapedError = (log.errorMessage || '').replace(/"/g, '""');
        const sentAtStr = log.sentAt ? new Date(log.sentAt).toISOString() : '';
        res.write(`"${log.phone}","${escapedName}","${log.orderId || ''}","${log.amount || ''}","${log.status}","${log.metaMessageId || ''}","${escapedError}","${sentAtStr}"\n`);
      };

      const leanQuery = typeof logQuery.lean === 'function' ? logQuery.lean() : logQuery;
      if (leanQuery && typeof leanQuery.cursor === 'function') {
        const cursor = leanQuery.cursor();
        for await (const log of cursor) {
          writeCsvRow(log);
        }
      } else {
        const logs = await leanQuery;
        for (const log of logs) {
          writeCsvRow(log);
        }
      }

      return res.end();
    } catch (err) {
      if (!res.headersSent) {
        return res.status(500).json({ error: err.message });
      }
      return res.end();
    }
  }

  /**
   * Delete campaign and all associated logs
   * DELETE /api/campaigns/:id
   */
  async deleteCampaign(req, res) {
    try {
      if (req.role === 'agent' || req.agentId) {
        return res.status(403).json({ error: 'Access denied. Only account owner/team leader can delete campaigns.' });
      }

      const campaign = await BulkCampaign.findOne({ userId: req.user._id, _id: req.params.id });
      if (!campaign) {
        return res.status(404).json({ error: 'Campaign not found' });
      }

      await BulkCampaignLog.deleteMany({ campaignId: campaign._id });
      await BulkCampaign.deleteOne({ _id: campaign._id });

      // Invalidate Redis caches for this campaign and user
      await cacheService.invalidateCampaigns(req.user._id, campaign._id);

      await logActivity({
        userId: req.user._id,
        action: 'DELETE_CAMPAIGN',
        description: `Deleted campaign "${campaign.name}"`,
        metadata: { campaignId: campaign._id, campaignName: campaign.name },
        type: 'bulk'
      });

      return res.json({ message: 'Campaign deleted successfully', campaignId: campaign._id });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }
}

module.exports = new BulkSenderController();
