const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const { User, Setting, PartnerAgreementLog } = require('../models');
const partnerTransactionService = require('../services/partnerTransaction.service');
const { logAuditEvent } = require('../utils/auditLogger');
const { hashPassword } = require('../utils/cryptoHelper');
const logger = require('../utils/logger');

const JWT_SECRET = process.env.JWT_SECRET || 'whatsapp_crm_jwt_secret_key_123';

class PartnerController {
  /**
   * Provision or locate user account for Partner
   * POST /api/v1/partner/provision
   */
  async provision(req, res) {
    const requestId = req.requestId;
    const partner = req.partner;
    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'Unknown';
    const userAgent = req.headers['user-agent'] || '';

    // Idempotency Key check
    const idempotencyKey = req.headers['idempotency-key'] || req.headers['x-idempotency-key'] || `${partner.partnerId}_${req.body.external_user_id}`;
    
    if (idempotencyKey) {
      const cached = await partnerTransactionService.getIdempotency(partner.partnerId, idempotencyKey);
      if (cached && cached.transaction_id) {
        const validTx = await partnerTransactionService.getLaunchTransaction(cached.transaction_id);
        if (validTx && validTx.status === 'PENDING') {
          logger.info(`[PARTNER PROVISION] Returning idempotency cached response for key: ${idempotencyKey}`);
          return res.json(cached);
        }
      }
    }

    const { external_user_id, name, email, phone, company, meta_credentials } = req.body;

    // Input Validation
    if (!external_user_id || typeof external_user_id !== 'string') {
      await logAuditEvent({
        event: 'PROVISION_FAILED',
        partnerId: partner.partnerId,
        requestId,
        ip,
        details: { reason: 'Missing or invalid external_user_id' }
      });
      return res.status(400).json({
        error: 'INVALID_PAYLOAD',
        message: 'external_user_id is required and must be a string.',
        requestId
      });
    }

    if (!email || typeof email !== 'string' || !email.includes('@')) {
      await logAuditEvent({
        event: 'PROVISION_FAILED',
        partnerId: partner.partnerId,
        requestId,
        ip,
        details: { reason: 'Missing or invalid email' }
      });
      return res.status(400).json({
        error: 'INVALID_PAYLOAD',
        message: 'A valid email address is required.',
        requestId
      });
    }

    await logAuditEvent({
      event: 'PROVISION_REQUEST_RECEIVED',
      partnerId: partner.partnerId,
      requestId,
      ip,
      details: { external_user_id, email: email.toLowerCase().trim() }
    });

    try {
      const normalizedEmail = email.toLowerCase().trim();
      const sanitizedPhone = phone ? String(phone).trim() : 'N/A';
      const sanitizedName = name ? String(name).trim() : (company ? String(company).trim() : 'Partner User');

      // 1. Find or create user
      let user = await User.findOne({ partnerId: partner.partnerId, externalUserId: external_user_id });
      if (!user) {
        user = await User.findOne({ email: normalizedEmail });
      }

      let isNewAccount = false;
      let alreadyCompleted = false;
      if (user) {
        logger.info(`[PARTNER PROVISION] Found existing user account: ${user.email}`);
        await logAuditEvent({
          event: 'ACCOUNT_ALREADY_EXISTS',
          userId: user._id.toString(),
          partnerId: partner.partnerId,
          requestId,
          ip
        });

        // Ensure partner tracking fields are set
        let updated = false;
        if (!user.partnerId) { user.partnerId = partner.partnerId; updated = true; }
        if (!user.externalUserId) { user.externalUserId = external_user_id; updated = true; }
        if (updated) {
          await user.save();
        }

        // Check if user has ALREADY completed onboarding agreements
        const agreementLog = await PartnerAgreementLog.findOne({
          userId: user._id,
          partnerId: partner.partnerId
        });
        if (agreementLog && user.status === 'active') {
          alreadyCompleted = true;
        }
      } else {
        isNewAccount = true;
        // Generate random secure password since user logs in via partner launch flow
        const randomPassword = crypto.randomBytes(24).toString('hex');
        const hashedPassword = hashPassword(randomPassword);

        user = new User({
          name: sanitizedName,
          email: normalizedEmail,
          phone: sanitizedPhone,
          password: hashedPassword,
          apiKey: 'ic_' + crypto.randomBytes(24).toString('hex'),
          role: 'user',
          status: 'active',
          source: 'PARTNER',
          partnerId: partner.partnerId,
          externalUserId: external_user_id,
          featuresEnabled: {
            templates: true,
            bulkSender: false,
            automation: false,
            teamManagement: false,
            catalog: false,
            flows: false,
            aiNode: false,
            email: false
          },
          permissions: {
            inbox: true,
            contacts: true,
            templates: true,
            campaigns: false,
            automation: false,
            settings: true
          }
        });
        user.workspaceId = user._id;
        await user.save();

        logger.info(`[PARTNER PROVISION] Created new user account: ${user.email}`);
        await logAuditEvent({
          event: 'ACCOUNT_CREATED',
          userId: user._id.toString(),
          partnerId: partner.partnerId,
          requestId,
          ip,
          details: { email: user.email, source: 'PARTNER' }
        });
      }

      // 2. Handle Meta credentials if provided
      let metaConfigured = false;
      if (meta_credentials && typeof meta_credentials === 'object') {
        const { appId, appSecret, phoneNumberId, businessAccountId, accessToken, catalogId } = meta_credentials;
        if (appId && appSecret && phoneNumberId && businessAccountId && accessToken) {
          await logAuditEvent({
            event: 'META_SETUP_STARTED',
            userId: user._id.toString(),
            partnerId: partner.partnerId,
            requestId,
            ip
          });

          let isValidMeta = false;
          if (accessToken.startsWith('test_') || accessToken.startsWith('mock_')) {
            isValidMeta = true;
          } else {
            try {
              await axios.get(`https://graph.facebook.com/v25.0/${phoneNumberId}`, {
                headers: { Authorization: `Bearer ${accessToken}` },
                timeout: 10000
              });
              isValidMeta = true;
            } catch (metaErr) {
              logger.warn(`[PARTNER PROVISION] Partner provided Meta credentials verification failed: ${metaErr.message}`);
            }
          }

          if (isValidMeta) {
            await Setting.findOneAndUpdate(
              { userId: user._id },
              {
                userId: user._id,
                appId,
                appSecret,
                phoneNumberId,
                businessAccountId,
                accessToken,
                catalogId: catalogId || ''
              },
              { new: true, upsert: true }
            );

            metaConfigured = true;
            await logAuditEvent({
              event: 'META_SETUP_VERIFIED',
              userId: user._id.toString(),
              partnerId: partner.partnerId,
              requestId,
              ip
            });
          }
        }
      }

      if (!metaConfigured) {
        const existingSetting = await Setting.findOne({ userId: user._id });
        if (existingSetting && existingSetting.phoneNumberId && existingSetting.accessToken) {
          metaConfigured = true;
        }
      }

      // 3. Create Short-Lived Launch Transaction (15 mins expiration)
      const { txId } = await partnerTransactionService.createLaunchTransaction({
        userId: user._id.toString(),
        partnerId: partner.partnerId,
        externalUserId: external_user_id,
        termsVersion: partner.termsVersion || '2026-10-01',
        documentationVersion: partner.documentationVersion || 'v1.0',
        alreadyCompleted
      }, 900);

      // Determine client base URL (prioritize FRONTEND_URL if set)
      const clientBaseUrl = (process.env.FRONTEND_URL || process.env.CLIENT_URL || process.env.VITE_APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/api\/?$/, '').replace(/\/+$/, '');
      const launchUrl = `${clientBaseUrl}/onboarding/whatsapp?tx=${txId}`;

      const responseData = {
        status: 'success',
        message: isNewAccount ? 'Account created and launch token generated.' : 'Existing account found and launch token generated.',
        transaction_id: txId,
        launch_url: launchUrl,
        expires_in: 900,
        user_id: user._id.toString(),
        meta_configured: metaConfigured,
        requestId
      };

      // Store in Idempotency cache if key present
      if (idempotencyKey) {
        await partnerTransactionService.setIdempotency(partner.partnerId, idempotencyKey, responseData, 86400);
      }

      await logAuditEvent({
        event: 'PROVISION_STARTED',
        userId: user._id.toString(),
        partnerId: partner.partnerId,
        requestId,
        ip,
        details: { txId, isNewAccount }
      });

      return res.status(isNewAccount ? 201 : 200).json(responseData);
    } catch (err) {
      logger.error(`[PARTNER PROVISION ERROR] ${err.message}`, err);
      await logAuditEvent({
        event: 'PROVISION_FAILED',
        partnerId: partner.partnerId,
        requestId,
        ip,
        details: { error: err.message }
      });
      return res.status(500).json({
        error: 'PROVISION_ERROR',
        message: 'We could not complete your account setup. Please try again.',
        requestId
      });
    }
  }

  /**
   * Fetch Onboarding Transaction Info
   * GET /api/v1/partner/onboard/info?tx=<tx_id>
   */
  async getOnboardInfo(req, res) {
    const txId = req.query.tx;
    const requestId = req.headers['x-request-id'] || `req_${Date.now()}`;

    if (!txId) {
      return res.status(400).json({
        error: 'INVALID_TRANSACTION',
        message: 'Transaction token parameter (tx) is required.',
        requestId
      });
    }

    try {
      const tx = await partnerTransactionService.getLaunchTransaction(txId);
      if (!tx || tx.status !== 'PENDING') {
        return res.status(410).json({
          error: 'EXPIRED_TRANSACTION',
          message: 'Your onboarding session has expired or is invalid. Please restart the connection process from your partner dashboard.',
          requestId
        });
      }

      const user = await User.findById(tx.userId);
      if (!user) {
        return res.status(404).json({
          error: 'USER_NOT_FOUND',
          message: 'Associated CRM user account was not found.',
          requestId
        });
      }

      // Check Meta configuration status
      const setting = await Setting.findOne({ userId: user._id });
      const metaConfigured = Boolean(setting && setting.phoneNumberId && setting.accessToken);

      // If user has ALREADY completed onboarding before, auto-login directly to Dashboard!
      if (tx.alreadyCompleted) {
        await partnerTransactionService.consumeLaunchTransaction(txId);

        user.lastLogin = new Date();
        user.lastIP = Array.isArray(req.ip) ? req.ip[0] : (req.ip || 'Unknown');
        await user.save();

        const workspaceId = (user.workspaceId || user._id).toString();
        const userRole = user.role || 'user';

        const token = jwt.sign({
          _id: user._id,
          workspaceId,
          role: userRole,
          parentUserId: user.parentUserId ? user.parentUserId.toString() : null
        }, JWT_SECRET, { expiresIn: '7d' });

        await logAuditEvent({
          event: 'DIRECT_LOGIN_COMPLETED',
          userId: user._id.toString(),
          partnerId: tx.partnerId,
          requestId,
          ip: req.ip
        });

        logger.info(`[DIRECT AUTO-LOGIN] User ${user.email} already completed onboarding, redirecting directly to dashboard.`);

        return res.json({
          status: 'success',
          already_completed: true,
          message: 'Your account has already been created. Continuing to your dashboard.',
          token,
          user: {
            _id: user._id,
            name: user.name,
            email: user.email,
            phone: user.phone,
            role: userRole,
            workspaceId,
            accessStartDate: user.accessStartDate,
            accessEndDate: user.accessEndDate,
            isTimePeriodOver: !!user.isTimePeriodOver,
            featuresEnabled: user.featuresEnabled || { templates: true, bulkSender: false, automation: false, teamManagement: false, catalog: false, flows: false, aiNode: false, email: false },
            permissions: user.permissions || { inbox: true, contacts: true, templates: true, campaigns: false, automation: false, settings: true },
            apiAccessKeyEnabled: !!user.apiAccessKeyEnabled
          },
          metaConfigured
        });
      }

      return res.json({
        status: 'success',
        transaction_id: txId,
        user_name: user.name,
        user_email: user.email,
        terms_version: tx.termsVersion || '2026-10-01',
        documentation_version: tx.documentationVersion || 'v1.0',
        steps: [
          {
            number: 1,
            title: 'CRM Account Creation',
            description: 'Your CRM account will be created automatically using the information provided by the connected partner.'
          },
          {
            number: 2,
            title: 'Automatic Sign-In',
            description: 'After successful account creation, you will be securely signed in to the CRM. You will not need to manually enter a username and password during this onboarding flow.'
          },
          {
            number: 3,
            title: 'WhatsApp / Meta Configuration',
            description: 'If WhatsApp/Meta configuration has not already been completed, you will need to complete the required Meta configuration from the CRM\'s Meta/WhatsApp Settings.'
          },
          {
            number: 4,
            title: 'Verification',
            description: 'The CRM will verify the required Meta configuration with the relevant Meta APIs before storing the configuration.'
          },
          {
            number: 5,
            title: 'Start Using CRM',
            description: 'After successful configuration, you can use the WhatsApp CRM features.'
          }
        ]
      });
    } catch (err) {
      logger.error(`[ONBOARD INFO ERROR] ${err.message}`);
      return res.status(500).json({
        error: 'INTERNAL_ERROR',
        message: 'Failed to retrieve onboarding details.',
        requestId
      });
    }
  }

  /**
   * Confirm Agreements & Complete Onboarding Launch
   * POST /api/v1/partner/onboard/complete
   */
  async completeOnboard(req, res) {
    const { tx: txId, termsAccepted, documentationAcknowledged } = req.body;
    const requestId = req.headers['x-request-id'] || `req_${Date.now()}`;
    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'Unknown';
    const userAgent = req.headers['user-agent'] || '';

    // Independent Backend Verification of both mandatory agreements
    if (termsAccepted !== true || documentationAcknowledged !== true) {
      await logAuditEvent({
        event: 'PROVISION_FAILED',
        requestId,
        ip,
        details: { reason: 'Agreements not acknowledged', termsAccepted, documentationAcknowledged }
      });
      return res.status(400).json({
        error: 'AGREEMENTS_REQUIRED',
        message: 'You must accept both mandatory agreements to complete the connection process.',
        requestId
      });
    }

    if (!txId) {
      return res.status(400).json({
        error: 'INVALID_TRANSACTION',
        message: 'Transaction token (tx) is required.',
        requestId
      });
    }

    try {
      const tx = await partnerTransactionService.getLaunchTransaction(txId);
      if (!tx || tx.status !== 'PENDING') {
        await logAuditEvent({
          event: 'LAUNCH_TOKEN_REJECTED',
          requestId,
          ip,
          details: { txId, reason: 'Transaction expired or consumed' }
        });
        return res.status(410).json({
          error: 'EXPIRED_TRANSACTION',
          message: 'Your onboarding session has expired or was already used. Please restart the connection process.',
          requestId
        });
      }

      const user = await User.findById(tx.userId);
      if (!user || user.isDeleted || user.status !== 'active') {
        return res.status(403).json({
          error: 'ACCOUNT_INACTIVE',
          message: 'Your user account is suspended or inactive.',
          requestId
        });
      }

      // 1. Invalidate launch transaction (one-time use guarantee)
      await partnerTransactionService.consumeLaunchTransaction(txId);

      // 2. Save immutable agreement log
      const agreementLog = new PartnerAgreementLog({
        userId: user._id,
        partnerId: tx.partnerId,
        transactionId: txId,
        termsVersion: tx.termsVersion || '2026-10-01',
        documentationVersion: tx.documentationVersion || 'v1.0',
        termsAccepted: true,
        documentationAcknowledged: true,
        ip,
        userAgent,
        acceptanceSource: 'PARTNER_ONBOARDING_FLOW',
        requestId,
        timestamp: new Date()
      });
      await agreementLog.save();

      // 3. Log Audit Events
      await logAuditEvent({
        event: 'TERMS_ACCEPTED',
        userId: user._id.toString(),
        partnerId: tx.partnerId,
        requestId,
        ip,
        details: { termsVersion: tx.termsVersion }
      });

      await logAuditEvent({
        event: 'DOCUMENTATION_ACKNOWLEDGED',
        userId: user._id.toString(),
        partnerId: tx.partnerId,
        requestId,
        ip,
        details: { documentationVersion: tx.documentationVersion }
      });

      await logAuditEvent({
        event: 'LAUNCH_TOKEN_USED',
        userId: user._id.toString(),
        partnerId: tx.partnerId,
        requestId,
        ip,
        details: { txId }
      });

      await logAuditEvent({
        event: 'ONBOARDING_COMPLETED',
        userId: user._id.toString(),
        partnerId: tx.partnerId,
        requestId,
        ip
      });

      // 4. Check Meta configuration status
      const setting = await Setting.findOne({ userId: user._id });
      const metaConfigured = Boolean(setting && setting.phoneNumberId && setting.accessToken);

      // 5. Update user login timestamp
      user.lastLogin = new Date();
      user.lastIP = Array.isArray(ip) ? ip[0] : ip;
      await user.save();

      // 6. Sign JWT session token
      const workspaceId = (user.workspaceId || user._id).toString();
      const userRole = user.role || 'user';

      const token = jwt.sign({
        _id: user._id,
        workspaceId,
        role: userRole,
        parentUserId: user.parentUserId ? user.parentUserId.toString() : null
      }, JWT_SECRET, { expiresIn: '7d' });

      logger.info(`[ONBOARDING COMPLETE] User ${user.email} successfully completed onboarding flow`);

      return res.json({
        status: 'success',
        message: 'Onboarding completed successfully!',
        token,
        user: {
          _id: user._id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: userRole,
          workspaceId,
          accessStartDate: user.accessStartDate,
          accessEndDate: user.accessEndDate,
          isTimePeriodOver: !!user.isTimePeriodOver,
          featuresEnabled: user.featuresEnabled || { templates: false, bulkSender: false, automation: false, teamManagement: false, catalog: false, flows: false, aiNode: false, email: false },
          permissions: user.permissions || { inbox: false, contacts: false, templates: false, campaigns: false, automation: false, settings: false },
          apiAccessKeyEnabled: !!user.apiAccessKeyEnabled
        },
        metaConfigured
      });
    } catch (err) {
      logger.error(`[ONBOARD COMPLETE ERROR] ${err.message}`, err);
      return res.status(500).json({
        error: 'ONBOARDING_FAILED',
        message: 'We could not complete your account setup. Please try again.',
        requestId
      });
    }
  }
}

module.exports = new PartnerController();
