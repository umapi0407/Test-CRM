const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const metaConfig = require('../integrations/meta/meta.config');
const logger = require('../utils/logger');
const metaPricingHelper = require('../utils/metaPricingHelper');

class MetaGroupService {
  constructor() {
    this.baseUrl = metaConfig.baseGraphUrl;
    this.apiVersion = metaConfig.apiVersion;
  }

  /**
   * Helper to get request headers with Bearer token
   */
  _getHeaders(accessToken, extraHeaders = {}) {
    return {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...extraHeaders
    };
  }

  /**
   * Create a new WhatsApp Group
   * POST /{PHONE_NUMBER_ID}/groups
   * @param {Object} setting - CRM Setting containing accessToken and phoneNumberId
   * @param {Object} data - { subject, description, joinApprovalMode }
   * @returns {Object} { id: string }
   */
  async createGroup(setting, { subject, description, joinApprovalMode = 'approval_required' }) {
    const url = `${this.baseUrl}/${setting.phoneNumberId}/groups`;
    const payload = {
      messaging_product: 'whatsapp',
      subject: subject.trim().substring(0, 100),
      join_approval_mode: joinApprovalMode === 'open' ? 'open' : 'approval_required'
    };

    if (description && description.trim()) {
      payload.description = description.trim().substring(0, 512);
    }

    logger.info(`[META GROUP SERVICE] Creating group at ${url}. Subject: "${payload.subject}", ApprovalMode: ${payload.join_approval_mode}`);

    try {
      const response = await axios.post(url, payload, {
        headers: this._getHeaders(setting.accessToken)
      });

      logger.info(`[META GROUP SERVICE] Group created successfully. Meta ID: ${response.data?.id}`);
      return response.data;
    } catch (err) {
      const errorData = err.response?.data?.error;
      const errMsg = errorData?.message || err.message;
      logger.error(`[META GROUP SERVICE] Create group failed: ${errMsg}`, errorData);
      throw new Error(errMsg);
    }
  }

  /**
   * List active groups with cursor-based pagination
   * GET /{PHONE_NUMBER_ID}/groups
   * @param {Object} setting
   * @param {Object} query - { limit, after, before }
   * @returns {Object} { data: [...], paging: { cursors: { before, after } } }
   */
  async listGroups(setting, { limit = 25, after = null, before = null } = {}) {
    let url = `${this.baseUrl}/${setting.phoneNumberId}/groups?limit=${Math.min(100, Math.max(1, limit))}`;
    if (after) url += `&after=${encodeURIComponent(after)}`;
    if (before) url += `&before=${encodeURIComponent(before)}`;

    logger.info(`[META GROUP SERVICE] Fetching active groups from ${url}`);

    try {
      const response = await axios.get(url, {
        headers: this._getHeaders(setting.accessToken)
      });
      return response.data;
    } catch (err) {
      const errMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[META GROUP SERVICE] List groups failed: ${errMsg}`);
      throw new Error(errMsg);
    }
  }

  /**
   * View group details and metadata
   * GET /{GROUP_ID}
   * @param {Object} setting
   * @param {string} groupId
   * @returns {Object} Group info object
   */
  async getGroupDetails(setting, groupId) {
    const url = `${this.baseUrl}/${groupId}`;
    logger.info(`[META GROUP SERVICE] Fetching group details: ${url}`);

    try {
      const response = await axios.get(url, {
        headers: this._getHeaders(setting.accessToken)
      });
      return response.data;
    } catch (err) {
      const errMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[META GROUP SERVICE] Get group details failed: ${errMsg}`);
      throw new Error(errMsg);
    }
  }

  /**
   * Retrieve group invitation link
   * GET /{GROUP_ID}/invite_link
   * @param {Object} setting
   * @param {string} groupId
   * @returns {Object} { invite_link: string }
   */
  async getInviteLink(setting, groupId) {
    const url = `${this.baseUrl}/${groupId}/invite_link`;
    logger.info(`[META GROUP SERVICE] Getting invite link: ${url}`);

    try {
      const response = await axios.get(url, {
        headers: this._getHeaders(setting.accessToken)
      });
      return response.data;
    } catch (err) {
      const errMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[META GROUP SERVICE] Get invite link failed: ${errMsg}`);
      throw new Error(errMsg);
    }
  }

  /**
   * Reset / cycle group invitation link
   * POST /{GROUP_ID}/invite_link
   * @param {Object} setting
   * @param {string} groupId
   * @returns {Object} { invite_link: string }
   */
  async resetInviteLink(setting, groupId) {
    const url = `${this.baseUrl}/${groupId}/invite_link`;
    logger.info(`[META GROUP SERVICE] Resetting invite link: ${url}`);

    try {
      const response = await axios.post(
        url,
        { messaging_product: 'whatsapp' },
        { headers: this._getHeaders(setting.accessToken) }
      );
      return response.data;
    } catch (err) {
      const errMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[META GROUP SERVICE] Reset invite link failed: ${errMsg}`);
      throw new Error(errMsg);
    }
  }

  /**
   * Get pending join requests
   * GET /{GROUP_ID}/join_requests
   * @param {Object} setting
   * @param {string} groupId
   * @returns {Object} { data: [ { user_id, timestamp, ... } ] }
   */
  async getJoinRequests(setting, groupId) {
    const url = `${this.baseUrl}/${groupId}/join_requests`;
    logger.info(`[META GROUP SERVICE] Fetching join requests: ${url}`);

    try {
      const response = await axios.get(url, {
        headers: this._getHeaders(setting.accessToken)
      });
      return response.data;
    } catch (err) {
      const errMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[META GROUP SERVICE] Get join requests failed: ${errMsg}`);
      throw new Error(errMsg);
    }
  }

  /**
   * Approve one or multiple join requests
   * POST /{GROUP_ID}/join_requests
   * @param {Object} setting
   * @param {string} groupId
   * @param {string[]} userIds - Array of participant user identifiers
   * @returns {Object}
   */
  async approveJoinRequests(setting, groupId, userIds) {
    const url = `${this.baseUrl}/${groupId}/join_requests`;
    const users = Array.isArray(userIds) ? userIds : [userIds];

    logger.info(`[META GROUP SERVICE] Approving join requests for group ${groupId}: ${users.join(', ')}`);

    try {
      const response = await axios.post(
        url,
        {
          messaging_product: 'whatsapp',
          users
        },
        { headers: this._getHeaders(setting.accessToken) }
      );
      return response.data;
    } catch (err) {
      const errMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[META GROUP SERVICE] Approve join requests failed: ${errMsg}`);
      throw new Error(errMsg);
    }
  }

  /**
   * Reject one or multiple join requests
   * DELETE /{GROUP_ID}/join_requests
   * @param {Object} setting
   * @param {string} groupId
   * @param {string[]} userIds
   * @returns {Object}
   */
  async rejectJoinRequests(setting, groupId, userIds) {
    const url = `${this.baseUrl}/${groupId}/join_requests`;
    const users = Array.isArray(userIds) ? userIds : [userIds];

    logger.info(`[META GROUP SERVICE] Rejecting join requests for group ${groupId}: ${users.join(', ')}`);

    try {
      const response = await axios.delete(url, {
        headers: this._getHeaders(setting.accessToken),
        data: {
          messaging_product: 'whatsapp',
          users
        }
      });
      return response.data;
    } catch (err) {
      const errMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[META GROUP SERVICE] Reject join requests failed: ${errMsg}`);
      throw new Error(errMsg);
    }
  }

  /**
   * Remove participants from group.
   * Enforces Meta's hard limit of maximum 8 participants per request by chunking requests.
   * DELETE /{GROUP_ID}/participants
   * @param {Object} setting
   * @param {string} groupId
   * @param {string[]} participantPhonesOrIds - Array of phone numbers/user IDs
   * @returns {Object} { success: boolean, removed: string[], failed: Array<{ id: string, error: string }> }
   */
  async removeParticipants(setting, groupId, participantPhonesOrIds) {
    const url = `${this.baseUrl}/${groupId}/participants`;
    const all = Array.isArray(participantPhonesOrIds) ? participantPhonesOrIds : [participantPhonesOrIds];

    // Chunk into batches of up to 8
    const CHUNK_SIZE = 8;
    const chunks = [];
    for (let i = 0; i < all.length; i += CHUNK_SIZE) {
      chunks.push(all.slice(i, i + CHUNK_SIZE));
    }

    const result = {
      success: true,
      removed: [],
      failed: []
    };

    logger.info(`[META GROUP SERVICE] Removing ${all.length} participant(s) from group ${groupId} in ${chunks.length} batch(es).`);

    for (const chunk of chunks) {
      try {
        const participants = chunk.map(id => ({ phone: id.toString().replace(/\D/g, '') || id.toString() }));
        await axios.delete(url, {
          headers: this._getHeaders(setting.accessToken),
          data: {
            messaging_product: 'whatsapp',
            participants
          }
        });
        result.removed.push(...chunk);
      } catch (err) {
        result.success = false;
        const errMsg = err.response?.data?.error?.message || err.message;
        logger.warn(`[META GROUP SERVICE] Batch removal failed for [${chunk.join(', ')}]: ${errMsg}`);
        for (const item of chunk) {
          result.failed.push({ id: item, error: errMsg });
        }
      }
    }

    return result;
  }

  /**
   * Update group settings (Subject, Description, and/or Profile Picture)
   * POST /{GROUP_ID}
   * @param {Object} setting
   * @param {string} groupId
   * @param {Object} options - { subject, description, fileBuffer, fileName, mimeType }
   * @returns {Object}
   */
  async updateGroupSettings(setting, groupId, { subject, description, fileBuffer, fileName, mimeType }) {
    const url = `${this.baseUrl}/${groupId}`;
    logger.info(`[META GROUP SERVICE] Updating group settings for ${groupId}`);

    try {
      if (fileBuffer) {
        // Multipart/form-data for image upload
        const form = new FormData();
        form.append('messaging_product', 'whatsapp');
        if (subject) form.append('subject', subject.trim().substring(0, 100));
        if (description !== undefined) form.append('description', description.trim().substring(0, 512));
        form.append('file', fileBuffer, {
          filename: fileName || 'profile_picture.jpg',
          contentType: mimeType || 'image/jpeg'
        });

        const response = await axios.post(url, form, {
          headers: {
            Authorization: `Bearer ${setting.accessToken}`,
            ...form.getHeaders()
          }
        });
        return response.data;
      } else {
        // Standard JSON update
        const payload = { messaging_product: 'whatsapp' };
        if (subject) payload.subject = subject.trim().substring(0, 100);
        if (description !== undefined) payload.description = description.trim().substring(0, 512);

        const response = await axios.post(url, payload, {
          headers: this._getHeaders(setting.accessToken)
        });
        return response.data;
      }
    } catch (err) {
      const errMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[META GROUP SERVICE] Update group settings failed: ${errMsg}`);
      throw new Error(errMsg);
    }
  }

  /**
   * Delete a WhatsApp Group with explicit confirmation
   * DELETE /{GROUP_ID}
   * @param {Object} setting
   * @param {string} groupId
   * @returns {Object}
   */
  async deleteGroup(setting, groupId) {
    const url = `${this.baseUrl}/${groupId}`;
    logger.warn(`[META GROUP SERVICE] Deleting group ${groupId} at ${url}`);

    try {
      const response = await axios.delete(url, {
        headers: this._getHeaders(setting.accessToken)
      });
      return response.data;
    } catch (err) {
      const errMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[META GROUP SERVICE] Delete group failed: ${errMsg}`);
      throw new Error(errMsg);
    }
  }

  /**
   * Send a message to a group
   * POST /{PHONE_NUMBER_ID}/messages
   * recipient_type: "group", to: GROUP_ID
   * @param {Object} setting
   * @param {string} groupId
   * @param {Object} messageData - { type, content, fileUrl, mediaId, fileName, caption, template }
   * @returns {string} metaMessageId
   */
  async sendGroupMessage(setting, groupId, messageData) {
    const url = `${this.baseUrl}/${setting.phoneNumberId}/messages`;
    const type = (messageData.type || 'TEXT').toLowerCase();

    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'group',
      to: groupId
    };

    if (type === 'text') {
      payload.type = 'text';
      payload.text = { body: messageData.content || '' };
    } else if (type === 'image') {
      payload.type = 'image';
      payload.image = messageData.mediaId
        ? { id: messageData.mediaId, caption: messageData.caption || messageData.content || '' }
        : { link: messageData.fileUrl, caption: messageData.caption || messageData.content || '' };
    } else if (type === 'video') {
      payload.type = 'video';
      payload.video = messageData.mediaId
        ? { id: messageData.mediaId, caption: messageData.caption || messageData.content || '' }
        : { link: messageData.fileUrl, caption: messageData.caption || messageData.content || '' };
    } else if (type === 'audio' || type === 'voice') {
      payload.type = 'audio';
      payload.audio = messageData.mediaId
        ? { id: messageData.mediaId }
        : { link: messageData.fileUrl };
    } else if (type === 'document') {
      payload.type = 'document';
      payload.document = messageData.mediaId
        ? {
            id: messageData.mediaId,
            filename: messageData.fileName || 'document.pdf',
            caption: messageData.caption || messageData.content || ''
          }
        : {
            link: messageData.fileUrl,
            filename: messageData.fileName || 'document.pdf',
            caption: messageData.caption || messageData.content || ''
          };
    } else if (type === 'template' && messageData.template) {
      payload.type = 'template';
      payload.template = messageData.template;
    } else {
      payload.type = 'text';
      payload.text = { body: messageData.content || '' };
    }

    logger.info(`[META GROUP SERVICE] Sending group message to ${groupId}. Type: ${payload.type}`);

    try {
      const response = await axios.post(url, payload, {
        headers: this._getHeaders(setting.accessToken)
      });
      const metaMessageId = response.data?.messages?.[0]?.id;
      logger.info(`[META GROUP SERVICE] Group message sent. Meta Message ID: ${metaMessageId}`);
      return metaMessageId;
    } catch (err) {
      const errMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[META GROUP SERVICE] Send group message failed: ${errMsg}`, err.response?.data);
      throw new Error(`Meta API Error: ${errMsg}`);
    }
  }

  /**
   * Send a Group Invite message template to an individual contact
   * Uses pre-approved template with group_id parameter
   * @param {Object} setting
   * @param {string} recipientPhone
   * @param {Object} templateConfig - { name, language, groupId, inviteLink, bodyParams }
   * @returns {string} metaMessageId
   */
  async sendGroupInviteTemplate(setting, recipientPhone, { name, language = 'en_US', groupId, inviteLink, bodyParams = [] }) {
    const url = `${this.baseUrl}/${setting.phoneNumberId}/messages`;
    const cleanPhone = recipientPhone.toString().replace(/\D/g, '');

    const parameters = [
      { type: 'text', text: inviteLink || groupId }
    ];

    if (Array.isArray(bodyParams)) {
      for (const param of bodyParams) {
        parameters.push({ type: 'text', text: String(param) });
      }
    }

    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: cleanPhone,
      type: 'template',
      template: {
        name,
        language: { code: language },
        components: [
          {
            type: 'body',
            parameters
          }
        ]
      }
    };

    logger.info(`[META GROUP SERVICE] Sending group invite template to ${cleanPhone}. Template: ${name}`);

    try {
      const response = await axios.post(url, payload, {
        headers: this._getHeaders(setting.accessToken)
      });
      const metaMessageId = response.data?.messages?.[0]?.id;
      return metaMessageId;
    } catch (err) {
      const errMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[META GROUP SERVICE] Send group invite template failed: ${errMsg}`);
      throw new Error(`Meta API Error: ${errMsg}`);
    }
  }
}

module.exports = new MetaGroupService();
