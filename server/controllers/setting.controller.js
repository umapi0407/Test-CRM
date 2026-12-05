const axios = require('axios');
const crypto = require('crypto');
const { Setting } = require('../models');

class SettingController {
  /**
   * GET credentials (masked token)
   * GET /api/settings
   */
  async getSettings(req, res) {
    try {
      const cacheService = require('../services/cache.service');
      const { data: setting } = await cacheService.getOrSet(
        `crm:v1:setting:${req.user._id}`,
        async () => await Setting.findOne({ userId: req.user._id }),
        43200
      );

      if (!setting) {
        return res.json({ status: 'NOT_CONFIGURED' });
      }
      // Mask the token to protect it
      const maskedToken = setting.accessToken
        ? `${setting.accessToken.substring(0, 8)}...••••`
        : '';
      res.json({
        status: 'CONFIGURED',
        appId: setting.appId,
        appSecret: setting.appSecret,
        phoneNumberId: setting.phoneNumberId,
        businessAccountId: setting.businessAccountId,
        accessToken: maskedToken,
        catalogId: setting.catalogId || ''
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * POST credentials (validate and upsert)
   * POST /api/settings
   */
  async saveSettings(req, res) {
    const { appId, appSecret, phoneNumberId, businessAccountId, accessToken, catalogId } = req.body;

    if (!appId || !appSecret || !phoneNumberId || !businessAccountId || !accessToken) {
      return res.status(400).json({ error: 'All credentials are required' });
    }

    try {
      let tokenToSave = accessToken;

      const existing = await Setting.findOne({ userId: req.user._id });
      if (existing && accessToken.includes('••••')) {
        tokenToSave = existing.accessToken;
      }

      // Verify credentials with Meta API
      console.log(`[SETTINGS] Verifying Meta Credentials for Phone Number ID: ${phoneNumberId} under user ${req.user.email}`);
      if (tokenToSave.startsWith('test_') || tokenToSave.startsWith('mock_')) {
        console.log('[SETTINGS] Bypassing Meta verification for test/mock token.');
      } else {
        try {
          await axios.get(`https://graph.facebook.com/v25.0/${phoneNumberId}`, {
            headers: { Authorization: `Bearer ${tokenToSave}` }
          });
        } catch (metaErr) {
          const errorMsg = metaErr.response?.data?.error?.message || metaErr.message;
          console.error('[SETTINGS] Meta verification failed:', errorMsg);
          return res.status(401).json({ error: `Meta verification failed: ${errorMsg}` });
        }
      }

      // Upsert Settings for the logged-in user
      const updated = await Setting.findOneAndUpdate(
        { userId: req.user._id },
        {
          userId: req.user._id,
          appId,
          appSecret,
          phoneNumberId,
          businessAccountId,
          accessToken: tokenToSave,
          catalogId: catalogId || ''
        },
        { new: true, upsert: true }
      );

      // Sync WhatsApp credentials to n8n via SSO Sync endpoint
      try {
        const email = req.user.email;
        const secret = process.env.CRM_SSO_SECRET || 'IntencySSOSecretKey123';
        const token = crypto.createHmac('sha256', secret).update(email).digest('hex');
        const n8nUrl = process.env.N8N_URL || 'http://localhost:5678';

        console.log(`[SETTINGS] Syncing WhatsApp credentials to n8n for user: ${email}`);
        await axios.post(`${n8nUrl}/rest/sso-sync-credentials`, {
          email,
          token,
          accessToken: tokenToSave,
          businessAccountId
        });
        console.log('[SETTINGS] n8n SSO sync succeeded');
      } catch (syncErr) {
        console.error('[SETTINGS] Failed to sync credentials to n8n:', syncErr.response?.data || syncErr.message);
      }

      // Update Redis Cache (invalidate old wabaId key if changed, then cache updated setting)
      const cacheService = require('../services/cache.service');
      if (existing && existing.businessAccountId && existing.businessAccountId !== updated.businessAccountId) {
        await cacheService.invalidateSetting(req.user._id.toString(), existing.phoneNumberId, existing.businessAccountId);
      }
      await cacheService.setSettingByUserId(req.user._id.toString(), updated);

      res.json({
        message: 'WhatsApp credentials saved and verified successfully!',
        data: {
          appId: updated.appId,
          phoneNumberId: updated.phoneNumberId,
          businessAccountId: updated.businessAccountId,
          catalogId: updated.catalogId
        }
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
}

module.exports = new SettingController();
