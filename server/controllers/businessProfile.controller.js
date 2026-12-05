const fs = require('fs');
const { Setting, BusinessProfileLog } = require('../models');
const metaBusinessProfileService = require('../services/metaBusinessProfile');
const logger = require('../utils/logger');

// Simple helper to extract client IP address
const getClientIp = (req) => {
  return (
    req.headers['x-forwarded-for']?.split(',')[0] ||
    req.ip ||
    req.socket.remoteAddress ||
    '127.0.0.1'
  );
};

class BusinessProfileController {
  /**
   * GET /api/business-profile
   */
  async getProfile(req, res) {
    try {
      const userId = req.user._id;
      const setting = await Setting.findOne({ userId });

      if (!setting || !setting.accessToken || !setting.phoneNumberId) {
        return res.status(400).json({
          error: 'WhatsApp credentials are not configured. Please complete settings first.',
        });
      }

      const profile = await metaBusinessProfileService.getBusinessProfile(setting);
      return res.json(profile);
    } catch (err) {
      logger.error(`[PROFILE CONTROLLER GET] Error: ${err.message}`);
      return res.status(400).json({ error: err.message });
    }
  }

  /**
   * POST /api/business-profile
   */
  async updateProfile(req, res) {
    try {
      const userId = req.user._id;
      const setting = await Setting.findOne({ userId });

      if (!setting || !setting.accessToken || !setting.phoneNumberId) {
        return res.status(400).json({
          error: 'WhatsApp credentials are not configured. Please complete settings first.',
        });
      }

      const {
        display_name,
        category,
        email,
        address,
        websites,
        description,
      } = req.body;

      // Backend Validations
      if (!display_name || display_name.trim() === '') {
        return res.status(400).json({ error: 'Display Name is required.' });
      }

      if (display_name.length > 256) {
        return res.status(400).json({ error: 'Display Name exceeds Meta maximum length (256 characters).' });
      }

      if (description && description.length > 512) {
        return res.status(400).json({ error: 'Description exceeds Meta limit of 512 characters.' });
      }

      if (address && address.length > 256) {
        return res.status(400).json({ error: 'Address exceeds Meta limit of 256 characters.' });
      }

      if (email) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email) || email.length > 128) {
          return res.status(400).json({ error: 'Provide a valid email (max 128 characters).' });
        }
      }

      if (websites && Array.isArray(websites)) {
        if (websites.length > 2) {
          return res.status(400).json({ error: 'You can provide a maximum of 2 websites.' });
        }
        for (const url of websites) {
          if (url) {
            try {
              new URL(url); // basic validation
            } catch (urlErr) {
              return res.status(400).json({ error: `Invalid website URL: ${url}. Ensure it starts with http:// or https://` });
            }
            if (url.length > 256) {
              return res.status(400).json({ error: 'Website URL exceeds 256 characters.' });
            }
          }
        }
      }

      const clientIp = getClientIp(req);

      // Fetch current profile first to generate a detailed diff for the audit log
      let currentProfile = {};
      try {
        currentProfile = await metaBusinessProfileService.getBusinessProfile(setting);
      } catch (fetchErr) {
        logger.warn(`[PROFILE CONTROLLER UPDATE] Could not fetch current profile for diff: ${fetchErr.message}`);
      }

      // Check if Display Name is changing (requires a different endpoint / review flow)
      let nameUpdateResult = null;
      if (display_name !== currentProfile.display_name) {
        nameUpdateResult = await metaBusinessProfileService.updateDisplayName(setting, display_name);
      }

      // Update remaining WhatsApp business profile fields
      const profileUpdateResult = await metaBusinessProfileService.updateBusinessProfile(setting, {
        address: address || '',
        description: description || '',
        email: email || '',
        category: category || 'UNDEFINED',
        websites: websites || [],
      });

      // Save audit logs to DB
      const oldVal = {
        display_name: currentProfile.display_name,
        category: currentProfile.category,
        email: currentProfile.email,
        address: currentProfile.address,
        websites: currentProfile.websites,
        description: currentProfile.description,
      };

      const newVal = {
        display_name,
        category,
        email,
        address,
        websites,
        description,
      };

      const log = new BusinessProfileLog({
        userId,
        action: 'UPDATE_FIELDS',
        oldValue: oldVal,
        newValue: newVal,
        ipAddress: clientIp,
      });
      await log.save();

      return res.json({
        status: 'success',
        message: 'Business Profile updated successfully.',
        nameUpdateResult,
        profileUpdateResult,
      });
    } catch (err) {
      logger.error(`[PROFILE CONTROLLER POST] Error: ${err.message}`);
      return res.status(400).json({ error: err.message });
    }
  }

  /**
   * POST /api/business-profile/photo
   */
  async uploadPhoto(req, res) {
    try {
      const userId = req.user._id;
      const setting = await Setting.findOne({ userId });

      if (!setting || !setting.accessToken || !setting.phoneNumberId) {
        // Clean up uploaded file if it exists
        if (req.file && fs.existsSync(req.file.path)) {
          fs.unlinkSync(req.file.path);
        }
        return res.status(400).json({
          error: 'WhatsApp credentials are not configured. Please complete settings first.',
        });
      }

      if (!req.file) {
        return res.status(400).json({ error: 'No image file uploaded.' });
      }

      // Check mimetype
      const allowedMimes = ['image/jpeg', 'image/png', 'image/jpg'];
      if (!allowedMimes.includes(req.file.mimetype)) {
        if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
        return res.status(400).json({ error: 'Invalid file format. Allowed formats: JPG, JPEG, PNG.' });
      }

      // Check size (5MB limit)
      const maxLimit = 5 * 1024 * 1024;
      if (req.file.size > maxLimit) {
        if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
        return res.status(400).json({ error: 'Image size exceeds maximum limit of 5 MB.' });
      }

      const clientIp = getClientIp(req);

      // Fetch current profile to capture old photo url
      let currentProfile = {};
      try {
        currentProfile = await metaBusinessProfileService.getBusinessProfile(setting);
      } catch (fetchErr) {
        logger.warn(`[PROFILE CONTROLLER PHOTO] Could not fetch current profile: ${fetchErr.message}`);
      }

      // Call Meta Resumable Upload
      await metaBusinessProfileService.uploadProfilePhoto(setting, req.file.path, req.file.mimetype);

      // Clean up local temp file
      if (fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }

      // Log action in audit history
      const log = new BusinessProfileLog({
        userId,
        action: 'UPDATE_PHOTO',
        oldValue: { profile_picture: currentProfile.profile_picture || null },
        newValue: { profile_picture: 'UPDATED' },
        ipAddress: clientIp,
      });
      await log.save();

      return res.json({
        status: 'success',
        message: 'Profile picture updated successfully.',
      });
    } catch (err) {
      // Clean up uploaded file if it exists in case of failure
      if (req.file && fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
      logger.error(`[PROFILE CONTROLLER PHOTO POST] Error: ${err.message}`);
      return res.status(400).json({ error: err.message });
    }
  }
}

module.exports = new BusinessProfileController();
