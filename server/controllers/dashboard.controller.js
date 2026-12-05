const { Contact, Template, Message, ActivityLog, BulkCampaign } = require('../models');
const { getDailyMessageUsage, syncMetaLimitTier } = require('../services/metaLimit.service');
const logger = require('../utils/logger');
const { toObjectId } = require('../utils/mongoHelper');

function getLocalTimezoneOffsetString() {
  const offsetMins = -new Date().getTimezoneOffset();
  const sign = offsetMins >= 0 ? '+' : '-';
  const absMins = Math.abs(offsetMins);
  const hh = String(Math.floor(absMins / 60)).padStart(2, '0');
  const mm = String(absMins % 60).padStart(2, '0');
  return `${sign}${hh}:${mm}`;
}

/**
 * GET /api/dashboard/stats
 * Fetches dashboard summary statistics (Message limit usage, total contacts, total templates).
 */
exports.getStats = async (req, res) => {
  try {
    const userId = req.workspaceId || req.userId || req.user._id;
    const userObjId = toObjectId(userId);

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const startOfWeek = new Date();
    startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
    startOfWeek.setHours(0, 0, 0, 0);

    // Execute limit usage + 3 single-pass aggregations in parallel (vs 11 separate countDocuments calls)
    const [limitUsage, contactAgg, templateAgg, messageAgg] = await Promise.all([
      getDailyMessageUsage(userId),
      Contact.aggregate([
        { $match: { userId: userObjId } },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            today: { $sum: { $cond: [{ $gte: ['$createdAt', startOfDay] }, 1, 0] } },
            thisWeek: { $sum: { $cond: [{ $gte: ['$createdAt', startOfWeek] }, 1, 0] } },
            starred: { $sum: { $cond: [{ $eq: ['$isStarred', true] }, 1, 0] } }
          }
        }
      ]),
      Template.aggregate([
        { $match: { userId: userObjId } },
        { $group: { _id: '$status', count: { $sum: 1 } } }
      ]),
      Message.aggregate([
        { $match: { userId: userObjId, direction: { $in: ['OUTGOING', 'INCOMING'] } } },
        { $group: { _id: '$direction', count: { $sum: 1 } } }
      ])
    ]);

    const cStats = contactAgg[0] || { total: 0, today: 0, thisWeek: 0, starred: 0 };

    let totalTemplates = 0;
    let approvedTemplates = 0;
    let pendingTemplates = 0;
    let rejectedTemplates = 0;
    let draftTemplates = 0;
    for (const row of templateAgg) {
      const cnt = row.count || 0;
      totalTemplates += cnt;
      if (row._id === 'APPROVED') approvedTemplates = cnt;
      else if (row._id === 'PENDING') pendingTemplates = cnt;
      else if (row._id === 'REJECTED') rejectedTemplates = cnt;
      else if (row._id === 'DRAFT') draftTemplates = cnt;
    }

    let totalSent = 0;
    let totalReceived = 0;
    for (const row of messageAgg) {
      if (row._id === 'OUTGOING') totalSent = row.count || 0;
      else if (row._id === 'INCOMING') totalReceived = row.count || 0;
    }

    return res.json({
      success: true,
      messageLimit: limitUsage,
      contacts: {
        total: cStats.total,
        today: cStats.today,
        thisWeek: cStats.thisWeek,
        starred: cStats.starred
      },
      templates: {
        total: totalTemplates,
        approved: approvedTemplates,
        pending: pendingTemplates,
        rejected: rejectedTemplates,
        draft: draftTemplates
      },
      messagesOverview: {
        totalSent,
        totalReceived,
        totalMessages: totalSent + totalReceived
      }
    });
  } catch (error) {
    logger.error('[DASHBOARD_CONTROLLER] Error fetching stats:', error);
    return res.status(500).json({ error: 'Failed to fetch dashboard statistics' });
  }
};

/**
 * GET /api/dashboard/charts
 * Generates daily received and sent chat messages chart data based on period:
 * today, this_week, this_month, or custom (startDate & endDate).
 */
exports.getCharts = async (req, res) => {
  try {
    const userId = req.workspaceId || req.userId || req.user._id;
    const { period = 'this_week', startDate, endDate } = req.query;

    let matchStartDate = new Date();
    let matchEndDate = new Date();
    let isHourly = false;

    if (period === 'today') {
      matchStartDate.setHours(0, 0, 0, 0);
      matchEndDate.setHours(23, 59, 59, 999);
      isHourly = true;
    } else if (period === 'this_week') {
      const dayOfWeek = matchStartDate.getDay(); // 0 is Sun
      const distanceToMon = (dayOfWeek + 6) % 7; // Distance to previous Monday
      matchStartDate.setDate(matchStartDate.getDate() - distanceToMon);
      matchStartDate.setHours(0, 0, 0, 0);
      matchEndDate.setHours(23, 59, 59, 999);
    } else if (period === 'this_month') {
      matchStartDate.setDate(1);
      matchStartDate.setHours(0, 0, 0, 0);
      matchEndDate.setHours(23, 59, 59, 999);
    } else if (period === 'custom' && startDate) {
      matchStartDate = new Date(startDate);
      matchStartDate.setHours(0, 0, 0, 0);
      if (endDate) {
        matchEndDate = new Date(endDate);
        matchEndDate.setHours(23, 59, 59, 999);
      } else {
        matchEndDate = new Date(startDate);
        matchEndDate.setHours(23, 59, 59, 999);
      }
      // If single day range in custom selection, use hourly view
      if (matchStartDate.toDateString() === matchEndDate.toDateString()) {
        isHourly = true;
      }
    } else {
      // Default to last 7 days
      matchStartDate.setDate(matchStartDate.getDate() - 6);
      matchStartDate.setHours(0, 0, 0, 0);
      matchEndDate.setHours(23, 59, 59, 999);
    }

    // Build timeline buckets
    const labels = [];
    const sentCountsMap = {};
    const receivedCountsMap = {};

    if (isHourly) {
      // 24 hourly buckets (00:00 to 23:00)
      for (let h = 0; h < 24; h++) {
        const hourLabel = `${String(h).padStart(2, '0')}:00`;
        labels.push(hourLabel);
        sentCountsMap[hourLabel] = 0;
        receivedCountsMap[hourLabel] = 0;
      }
    } else {
      // Daily buckets between matchStartDate and matchEndDate
      const curr = new Date(matchStartDate);
      while (curr <= matchEndDate) {
        const dateStr = curr.toISOString().split('T')[0]; // YYYY-MM-DD
        labels.push(dateStr);
        sentCountsMap[dateStr] = 0;
        receivedCountsMap[dateStr] = 0;
        curr.setDate(curr.getDate() + 1);
      }
    }

    // Aggregate messages in MongoDB (preserving local hour buckets when isHourly, UTC YYYY-MM-DD when daily)
    const userObjId = toObjectId(userId);
    const bucketExpr = isHourly
      ? { $dateToString: { format: '%H:00', date: '$createdAt', timezone: getLocalTimezoneOffsetString() } }
      : { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } };

    const chartRows = await Message.aggregate([
      {
        $match: {
          userId: userObjId,
          createdAt: { $gte: matchStartDate, $lte: matchEndDate },
          direction: { $in: ['OUTGOING', 'INCOMING'] }
        }
      },
      {
        $group: {
          _id: { bucket: bucketExpr, direction: '$direction' },
          count: { $sum: 1 }
        }
      }
    ]);

    let totalSentPeriod = 0;
    let totalReceivedPeriod = 0;

    for (const row of chartRows) {
      const key = row._id?.bucket;
      const dir = row._id?.direction;
      const cnt = row.count || 0;
      if (dir === 'OUTGOING') {
        totalSentPeriod += cnt;
        if (sentCountsMap[key] !== undefined) sentCountsMap[key] = cnt;
      } else if (dir === 'INCOMING') {
        totalReceivedPeriod += cnt;
        if (receivedCountsMap[key] !== undefined) receivedCountsMap[key] = cnt;
      }
    }

    const sentData = labels.map(label => sentCountsMap[label] || 0);
    const receivedData = labels.map(label => receivedCountsMap[label] || 0);

    return res.json({
      success: true,
      period,
      isHourly,
      labels,
      sentData,
      receivedData,
      totalSentPeriod,
      totalReceivedPeriod,
      totalPeriodMessages: totalSentPeriod + totalReceivedPeriod
    });
  } catch (error) {
    logger.error('[DASHBOARD_CONTROLLER] Error generating chart data:', error);
    return res.status(500).json({ error: 'Failed to generate chart data' });
  }
};

/**
 * GET /api/dashboard/activities
 * Returns recent activity list (creating templates, launching bulk campaigns, adding contacts, etc.).
 */
exports.getActivities = async (req, res) => {
  try {
    const userId = req.workspaceId || req.userId || req.user._id;
    const limit = parseInt(req.query.limit) || 15;

    // Fetch logged activities from ActivityLog collection
    let activities = await ActivityLog.find({ userId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    // Fallback/Augmentation: If ActivityLog has few entries, pull recent entities dynamically
    if (activities.length < limit) {
      const existingTypes = new Set(activities.map(a => a.type));

      const [recentTemplates, recentCampaigns, recentContacts] = await Promise.all([
        Template.find({ userId }).sort({ createdAt: -1 }).limit(5).lean(),
        BulkCampaign.find({ userId }).sort({ createdAt: -1 }).limit(5).lean(),
        Contact.find({ userId }).sort({ createdAt: -1 }).limit(5).lean()
      ]);

      const syntheticActivities = [];

      recentTemplates.forEach(t => {
        syntheticActivities.push({
          _id: `synth_tpl_${t._id}`,
          userId,
          action: 'CREATE_TEMPLATE',
          description: `Created message template "${t.name}" (${t.category})`,
          metadata: { templateId: t._id, templateName: t.name, status: t.status },
          type: 'template',
          createdAt: t.createdAt
        });
      });

      recentCampaigns.forEach(c => {
        syntheticActivities.push({
          _id: `synth_cmp_${c._id}`,
          userId,
          action: 'SEND_BULK',
          description: `Launched bulk campaign "${c.name}" to ${c.totalRecords || 0} contacts`,
          metadata: { campaignId: c._id, campaignName: c.name, status: c.status },
          type: 'bulk',
          createdAt: c.createdAt
        });
      });

      recentContacts.forEach(cnt => {
        syntheticActivities.push({
          _id: `synth_cnt_${cnt._id}`,
          userId,
          action: 'ADD_CONTACT',
          description: `Added contact "${cnt.name}" (${cnt.phone})`,
          metadata: { contactId: cnt._id, contactName: cnt.name, phone: cnt.phone },
          type: 'contact',
          createdAt: cnt.createdAt
        });
      });

      // Combine and sort by createdAt descending
      const combined = [...activities, ...syntheticActivities];
      combined.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      activities = combined.slice(0, limit);
    }

    return res.json({
      success: true,
      activities
    });
  } catch (error) {
    logger.error('[DASHBOARD_CONTROLLER] Error fetching activities:', error);
    return res.status(500).json({ error: 'Failed to fetch recent activities' });
  }
};

/**
 * POST /api/dashboard/sync-limit
 * Triggers a real-time sync of Meta message limit tier with Meta Graph API.
 */
exports.syncLimit = async (req, res) => {
  try {
    const userId = req.workspaceId || req.userId || req.user._id;
    await syncMetaLimitTier(userId);
    const limitUsage = await getDailyMessageUsage(userId);

    return res.json({
      success: true,
      message: 'Meta limit synchronized successfully',
      messageLimit: limitUsage
    });
  } catch (error) {
    logger.error('[DASHBOARD_CONTROLLER] Error syncing Meta limit:', error);
    return res.status(500).json({ error: 'Failed to sync Meta limit' });
  }
};
