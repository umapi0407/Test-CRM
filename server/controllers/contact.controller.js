const mongoose = require('mongoose');
const axios = require('axios');
const { Contact } = require('../models');
const { normalizePhone } = require('../utils/phoneNormalizer');

class ContactController {
  /**
   * Get all distinct custom field keys used by this user's contacts
   * GET /api/contacts/custom-field-keys
   */
  async getCustomFieldKeys(req, res) {
    try {
      const userId = new mongoose.Types.ObjectId(req.user._id);
      const keys = await Contact.aggregate([
        { $match: { userId, customAttributes: { $exists: true, $ne: null } } },
        { $project: { attrs: { $objectToArray: "$customAttributes" } } },
        { $unwind: "$attrs" },
        { $group: { _id: "$attrs.k" } },
        { $sort: { _id: 1 } }
      ]);
      const distinctKeys = keys.map(k => k._id).filter(Boolean);
      res.json({ keys: distinctKeys });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * List all contacts
   * GET /api/contacts
   */
  async getContacts(req, res) {
    try {
      const filter = { userId: req.user._id };
      if (req.role === 'agent') {
        const queryAgentId = req.query.assignedAgentId;
        if (queryAgentId !== undefined) {
          if (queryAgentId === 'null') {
            filter.assignedAgentId = null;
          } else if (queryAgentId === req.agentId.toString()) {
            filter.assignedAgentId = req.agentId;
          } else {
            // Unauthorized access to another agent's private contacts -> return empty list!
            return res.json([]);
          }
        }
      } else {
        if (req.query.assignedAgentId !== undefined) {
          filter.assignedAgentId = req.query.assignedAgentId === 'null' ? null : req.query.assignedAgentId;
        }
      }

      // 1. Server-side search filter across name, phone, email, tags, notes, and customAttributes
      if (req.query.search && req.query.search.trim() !== '') {
        const searchTerm = req.query.search.trim();
        const escapedSearch = searchTerm.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
        const searchRegex = new RegExp(escapedSearch, 'i');
        const digitsOnly = searchTerm.replace(/\D/g, '');

        const orConditions = [
          { name: searchRegex },
          { phone: searchRegex },
          { email: searchRegex },
          { tags: searchRegex },
          { notes: searchRegex }
        ];

        if (digitsOnly && digitsOnly.length >= 3) {
          orConditions.push({ phone: new RegExp(digitsOnly, 'i') });
        }

        // Also search within customAttributes values
        try {
          orConditions.push({
            $expr: {
              $gt: [
                {
                  $size: {
                    $filter: {
                      input: { $objectToArray: { $ifNull: ["$customAttributes", {}] } },
                      as: "attr",
                      cond: {
                        $regexMatch: {
                          input: { $toString: "$$attr.v" },
                          regex: escapedSearch,
                          options: "i"
                        }
                      }
                    }
                  }
                },
                0
              ]
            }
          });
        } catch (exprErr) {
          // Fallback if $expr is not supported in edge mongo environments
        }

        filter.$or = orConditions;
      }

      // 2. Server-side tag filter
      if (req.query.tag && req.query.tag.trim() !== '') {
        filter.tags = req.query.tag.trim();
      }

      // 3. Server-side custom field key & value filter
      if (req.query.customFieldKey && req.query.customFieldKey.trim() !== '') {
        const cfKey = req.query.customFieldKey.trim();
        const cfVal = req.query.customFieldValue ? req.query.customFieldValue.trim() : '';
        if (cfVal) {
          const cfValRegex = new RegExp(cfVal.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&'), 'i');
          filter[`customAttributes.${cfKey}`] = cfValRegex;
        } else {
          filter[`customAttributes.${cfKey}`] = { $exists: true, $nin: ['', null] };
        }
      }

      // If export / all requested, stream/fetch all matching contacts without pagination limit
      if (req.query.all === 'true' || req.query.export === 'true') {
        const contacts = await Contact.find(filter)
          .sort({ lastActivity: -1 })
          .lean();
        return res.json({
          contacts,
          total: contacts.length
        });
      }

      const page = parseInt(req.query.page) || 1;
      const limit = parseInt(req.query.limit) || 100;
      const skip = (page - 1) * limit;

      const [total, contacts] = await Promise.all([
        Contact.countDocuments(filter),
        Contact.find(filter)
          .sort({ lastActivity: -1 })
          .skip(skip)
          .limit(limit)
          .lean()
      ]);

      if (req.query.raw === 'true') {
        return res.json(contacts);
      }

      return res.json({
        contacts,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
          hasMore: page * limit < total
        }
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Add new contact
   * POST /api/contacts
   */
  async createContact(req, res) {
    const { name, phone, email, tags, notes, about, customAttributes } = req.body;
    if (!name || !phone) {
      return res.status(400).json({ error: 'Name and phone number are required' });
    }

    try {
      const normalizedPhone = normalizePhone(phone);
      const existing = await Contact.findOne({ userId: req.user._id, phone: normalizedPhone });
      if (existing) {
        return res.status(400).json({ error: 'Contact with this phone number already exists' });
      }

      const contact = new Contact({
        userId: req.user._id,
        name,
        phone: normalizedPhone,
        email,
        tags,
        notes,
        about,
        customAttributes: customAttributes || {}
      });
      await contact.save();

      const cacheService = require('../services/cache.service');
      await cacheService.patchChatSummaryContact(req.user._id.toString(), contact.phone, contact);

      res.status(201).json(contact);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Bulk Import contacts
   * POST /api/contacts/bulk
   */
  async bulkImport(req, res) {
    const { contacts } = req.body;
    if (!contacts || !Array.isArray(contacts)) {
      return res.status(400).json({ error: 'contacts array is required' });
    }

    let insertedCount = 0;
    let skippedCount = 0;

    try {
      const seenInBatch = new Set();
      const candidates = [];

      for (const item of contacts) {
        const { name, phone, email, tags, customAttributes } = item || {};
        if (!name || !phone) {
          skippedCount++;
          continue;
        }

        let normalized;
        try {
          normalized = normalizePhone(phone);
        } catch (err) {
          skippedCount++;
          continue;
        }

        if (seenInBatch.has(normalized)) {
          skippedCount++;
          continue;
        }

        seenInBatch.add(normalized);
        candidates.push({
          userId: req.user._id,
          name,
          phone: normalized,
          email: email || undefined,
          tags: tags || [],
          customAttributes: customAttributes || {}
        });
      }

      if (candidates.length > 0) {
        const phonesToCheck = candidates.map((c) => c.phone);
        const existingContacts = await Contact.find({
          userId: req.user._id,
          phone: { $in: phonesToCheck }
        }).select('phone').lean();

        const existingPhoneSet = new Set(existingContacts.map((c) => c.phone));
        const docsToInsert = [];

        for (const doc of candidates) {
          if (existingPhoneSet.has(doc.phone)) {
            skippedCount++;
          } else {
            docsToInsert.push(doc);
          }
        }

        const CHUNK_SIZE = 500;
        for (let i = 0; i < docsToInsert.length; i += CHUNK_SIZE) {
          const chunk = docsToInsert.slice(i, i + CHUNK_SIZE);
          try {
            const inserted = await Contact.insertMany(chunk, { ordered: false });
            insertedCount += inserted.length;
          } catch (bulkErr) {
            const okCount = typeof bulkErr.result?.nInserted === 'number'
              ? bulkErr.result.nInserted
              : (Array.isArray(bulkErr.insertedDocs) ? bulkErr.insertedDocs.length : 0);
            insertedCount += okCount;
            skippedCount += Math.max(0, chunk.length - okCount);
          }
        }
      }

      res.json({ success: true, insertedCount, skippedCount });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Update contact
   * PUT /api/contacts/:id
   */
   async updateContact(req, res) {
    const { name, phone, email, tags, notes, about, isStarred, needsAction, customAttributes, assignedAgentId, automationPaused } = req.body;
    try {
      const contact = await Contact.findOne({ _id: req.params.id, userId: req.user._id });
      if (!contact) {
        return res.status(404).json({ error: 'Contact not found' });
      }

      let normalized = contact.phone;
      const previousPhone = contact.phone;
      if (phone) {
        normalized = normalizePhone(phone);
        if (normalized !== contact.phone) {
          const existing = await Contact.findOne({ userId: req.user._id, phone: normalized });
          if (existing) {
            return res.status(400).json({ error: 'Contact with this phone number already exists' });
          }
        }
      }

      contact.name = name || contact.name;
      contact.phone = normalized;
      contact.email = email !== undefined ? email : contact.email;
      contact.tags = tags || contact.tags;
      contact.notes = notes !== undefined ? notes : contact.notes;
      contact.about = about !== undefined ? about : contact.about;
      contact.isStarred = isStarred !== undefined ? isStarred : contact.isStarred;
      contact.needsAction = needsAction !== undefined ? needsAction : contact.needsAction;
      contact.customAttributes = customAttributes !== undefined ? customAttributes : contact.customAttributes;
      contact.assignedAgentId = assignedAgentId !== undefined ? (assignedAgentId || null) : contact.assignedAgentId;
      contact.automationPaused = automationPaused !== undefined ? automationPaused : contact.automationPaused;
      contact.lastActivity = new Date();
      await contact.save();

      // Patch Redis contact & chat summary in-place (prevents full chat cache miss)
      const cacheService = require('../services/cache.service');
      const userIdStr = req.user._id.toString();
      await cacheService.patchChatSummaryContact(userIdStr, contact.phone, contact, previousPhone);

      res.json(contact);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Delete contact
   * DELETE /api/contacts/:id
   */
  async deleteContact(req, res) {
    try {
      const contact = await Contact.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
      if (!contact) {
        return res.status(404).json({ error: 'Contact not found' });
      }

      const cacheService = require('../services/cache.service');
      await cacheService.markChatContactDeleted(req.user._id.toString(), contact.phone);

      res.json({ message: 'Contact deleted successfully (message history preserved)' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Verify phone number with Meta WhatsApp Cloud API
   * GET /api/contacts/verify-whatsapp
   */
  async verifyWhatsAppNumber(req, res) {
    const { phone } = req.query;
    if (!phone) {
      return res.status(400).json({ error: 'Phone number is required' });
    }

    try {
      const { Setting } = require('../models');
      const setting = await Setting.findOne({ userId: req.user._id });
      if (!setting || !setting.accessToken || !setting.phoneNumberId) {
        return res.status(400).json({ error: 'WhatsApp credentials not configured in settings.' });
      }

      const normalizedPhone = normalizePhone(phone);
      if (!normalizedPhone || !/^[1-9]\d{6,14}$/.test(normalizedPhone)) {
        return res.json({
          valid: false,
          error: `Invalid phone number format: "${phone}". Please enter a full international number with country code (e.g. +91, +1, +44) without leading 0s.`
        });
      }

      const metaUrl = `https://graph.facebook.com/v25.0/${setting.phoneNumberId}/contacts`;
      const response = await axios.post(metaUrl, {
        blocking: 'wait',
        contacts: [`+${normalizedPhone}`]
      }, {
        headers: {
          'Authorization': `Bearer ${setting.accessToken}`,
          'Content-Type': 'application/json'
        }
      });

      const checkResult = response.data?.contacts?.[0];
      if (checkResult && checkResult.status === 'valid') {
        return res.json({
          valid: true,
          wa_id: checkResult.wa_id,
          phone: checkResult.wa_id
        });
      } else {
        return res.json({
          valid: false,
          error: 'Not a valid WhatsApp number'
        });
      }
    } catch (err) {
      console.error('[VERIFY WA NUMBER ERROR]', err.response?.data || err.message);
      return res.status(500).json({ error: 'Failed to verify number with Meta: ' + (err.response?.data?.error?.message || err.message) });
    }
  }

  /**
   * Bulk Delete contacts
   * POST /api/contacts/delete-bulk
   */
  async deleteBulkContacts(req, res) {
    const { contactIds } = req.body;
    if (!contactIds || !Array.isArray(contactIds)) {
      return res.status(400).json({ error: 'contactIds array is required' });
    }

    try {
      const toDelete = await Contact.find({
        _id: { $in: contactIds },
        userId: req.user._id
      }).select('phone').lean();

      const result = await Contact.deleteMany({
        _id: { $in: contactIds },
        userId: req.user._id
      });

      if (toDelete.length > 0) {
        const cacheService = require('../services/cache.service');
        const userIdStr = req.user._id.toString();
        await Promise.all(
          toDelete.map((c) => cacheService.markChatContactDeleted(userIdStr, c.phone))
        );
      }

      res.json({ success: true, deletedCount: result.deletedCount });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
}

module.exports = new ContactController();
