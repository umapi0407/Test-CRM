const axios = require('axios');
const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');

class MetaBusinessProfileService {
  /**
   * Fetch WhatsApp Business Profile details & Phone Number Metadata
   */
  async getBusinessProfile(setting) {
    const { accessToken, phoneNumberId } = setting;
    const baseUrl = `https://graph.facebook.com/v25.0`;

    try {
      logger.info(`[META PROFILE] Fetching profile for Phone Number ID: ${phoneNumberId}`);

      // 1. Fetch Whatsapp Business Profile details
      const profileRes = await axios.get(
        `${baseUrl}/${phoneNumberId}/whatsapp_business_profile`,
        {
          params: {
            fields: 'address,description,email,profile_picture_url,websites,vertical',
          },
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        }
      );

      // 2. Fetch Phone Number Metadata (Display Name, Verification/Review Status)
      const phoneRes = await axios.get(
        `${baseUrl}/${phoneNumberId}`,
        {
          params: {
            fields: 'verified_name,name_status,display_phone_number',
          },
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        }
      );

      const profileData = profileRes.data?.data?.[0] || {};
      const phoneData = phoneRes.data || {};

      return {
        display_name: phoneData.verified_name || '',
        name_status: phoneData.name_status || 'NONE',
        display_phone_number: phoneData.display_phone_number || '',
        phone_number_id: phoneNumberId || '',
        address: profileData.address || '',
        description: profileData.description || '',
        email: profileData.email || '',
        profile_picture: profileData.profile_picture_url || null,
        websites: profileData.websites || [],
        category: profileData.vertical || 'UNDEFINED',
      };
    } catch (err) {
      const errorMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[META PROFILE ERROR] Failed to fetch profile details: ${errorMsg}`, err.response?.data);
      throw new Error(`Meta API Error: ${errorMsg}`);
    }
  }

  /**
   * Update text/category/website fields on the Business Profile
   */
  async updateBusinessProfile(setting, profileData) {
    const { accessToken, phoneNumberId } = setting;
    const url = `https://graph.facebook.com/v25.0/${phoneNumberId}/whatsapp_business_profile`;

    try {
      logger.info(`[META PROFILE] Updating profile fields for Phone ID: ${phoneNumberId}`);

      const payload = {
        messaging_product: 'whatsapp',
        address: profileData.address || '',
        description: profileData.description || '',
        email: profileData.email || '',
        vertical: profileData.category || 'OTHER',
        websites: profileData.websites || [],
      };

      const response = await axios.post(url, payload, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });

      return response.data;
    } catch (err) {
      const errorMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[META PROFILE ERROR] Failed to update profile details: ${errorMsg}`, err.response?.data);
      throw new Error(`Meta API Error: ${errorMsg}`);
    }
  }

  /**
   * Submit/Request Display Name change (requires Meta review)
   */
  async updateDisplayName(setting, newName) {
    const { accessToken, phoneNumberId } = setting;
    const url = `https://graph.facebook.com/v25.0/${phoneNumberId}`;

    try {
      logger.info(`[META PROFILE] Requesting display name change to "${newName}" for Phone ID: ${phoneNumberId}`);

      const payload = {
        verified_name: newName,
      };

      const response = await axios.post(url, payload, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });

      return response.data;
    } catch (err) {
      const errorMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[META PROFILE ERROR] Failed to request display name change: ${errorMsg}`, err.response?.data);
      throw new Error(`Meta API Error: ${errorMsg}`);
    }
  }

  /**
   * Upload Profile Photo via Meta's 2-step Resumable Upload API
   */
  async uploadProfilePhoto(setting, filePath, mimeType) {
    const { accessToken, phoneNumberId } = setting;
    const baseUrl = `https://graph.facebook.com/v25.0`;

    try {
      if (!fs.existsSync(filePath)) {
        throw new Error('Local file path does not exist for profile photo upload');
      }

      const fileStats = fs.statSync(filePath);
      const fileSize = fileStats.size;

      logger.info(`[META PHOTO] Phase 1: Initializing resumable upload. Size: ${fileSize} bytes, Type: ${mimeType}`);

      // Step 1: Initialize Resumable Upload Session
      const initRes = await axios.post(
        `${baseUrl}/${phoneNumberId}/uploads`,
        null,
        {
          params: {
            file_length: fileSize,
            file_type: mimeType,
            access_token: accessToken,
          },
        }
      );

      const sessionId = initRes.data?.id;
      if (!sessionId) {
        throw new Error('Did not receive a valid upload session ID from Meta');
      }

      logger.info(`[META PHOTO] Phase 2: Uploading binary buffer for session ID: ${sessionId}`);

      // Step 2: Upload Binary Data to the Session URL
      const fileBuffer = fs.readFileSync(filePath);
      const uploadRes = await axios.post(
        `${baseUrl}/${sessionId}`,
        fileBuffer,
        {
          headers: {
            Authorization: `OAuth ${accessToken}`,
            file_offset: 0,
            'Content-Type': mimeType,
          },
        }
      );

      const imageHandle = uploadRes.data?.h;
      if (!imageHandle) {
        throw new Error('Did not receive an image handle "h" from binary upload');
      }

      logger.info(`[META PHOTO] Phase 3: Finalizing profile photo with handle: ${imageHandle}`);

      // Step 3: Update Business Profile with the Upload Handle
      const updateRes = await axios.post(
        `${baseUrl}/${phoneNumberId}/whatsapp_business_profile`,
        {
          messaging_product: 'whatsapp',
          profile_picture_handle: imageHandle,
        },
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
        }
      );

      logger.info(`[META PHOTO] Profile photo successfully updated.`);
      return updateRes.data;
    } catch (err) {
      const errorMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[META PHOTO ERROR] Failed to upload profile photo: ${errorMsg}`, err.response?.data);
      throw new Error(`Meta API Error: ${errorMsg}`);
    }
  }
}

module.exports = new MetaBusinessProfileService();
