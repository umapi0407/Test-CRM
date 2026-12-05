const { User } = require('../models');
const { hashPasswordAsync } = require('../utils/cryptoHelper');

// Password requirement regex (at least 8 chars, 1 uppercase, 1 lowercase, 1 digit, 1 special char)
const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;

class TeamController {
  /**
   * List all team members under the parent user workspace
   * GET /api/team
   */
  async listTeamMembers(req, res) {
    try {
      // workspaceId is extracted by the auth middleware from decoded token
      const workspaceId = req.workspaceId;

      // Check if team management feature is enabled for this workspace
      const owner = await User.findById(workspaceId).select('featuresEnabled').lean();
      if (!owner || owner.featuresEnabled?.teamManagement === false) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. The Team Members management feature is disabled for your workspace.',
          data: null
        });
      }

      // Extract search, pagination options
      const { search = '', page = 1, limit = 10 } = req.query;
      const parsedPage = Math.max(1, parseInt(page));
      const parsedLimit = Math.max(1, parseInt(limit));
      const skip = (parsedPage - 1) * parsedLimit;

      // Build filter
      const filter = {
        workspaceId,
        role: 'agent',
        isDeleted: { $ne: true }
      };

      if (search.trim()) {
        const regex = new RegExp(search.trim(), 'i');
        filter.$or = [
          { name: regex },
          { email: regex },
          { phone: regex }
        ];
      }

      const [totalCount, members] = await Promise.all([
        User.countDocuments(filter),
        User.find(filter, '-password')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(parsedLimit)
          .lean()
      ]);

      return res.json({
        success: true,
        message: 'Team members fetched successfully',
        data: {
          members,
          pagination: {
            total: totalCount,
            page: parsedPage,
            limit: parsedLimit,
            pages: Math.ceil(totalCount / parsedLimit)
          }
        }
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: err.message,
        data: null
      });
    }
  }

  /**
   * Create a new team member (agent)
   * POST /api/team
   */
  async addTeamMember(req, res) {
    try {
      // Backend authorization: Only standard workspace owners (users) can create team members
      if (req.role !== 'user') {
        return res.status(403).json({
          success: false,
          message: 'Access denied. Only workspace owners can manage team members.',
          data: null
        });
      }

      // Check if team management feature is enabled
      const owner = await User.findById(req.workspaceId).select('featuresEnabled').lean();
      if (!owner || owner.featuresEnabled?.teamManagement === false) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. The Team Members management feature is disabled for your workspace.',
          data: null
        });
      }

      const { name, email, phone, password, permissions } = req.body;
      if (!name || !email || !phone || !password) {
        return res.status(400).json({
          success: false,
          message: 'All fields (name, email, phone, and password) are required.',
          data: null
        });
      }

      // Check duplicate email & phone in parallel across active users
      const emailLower = email.toLowerCase();
      const [existingEmail, existingPhone] = await Promise.all([
        User.findOne({ email: emailLower, isDeleted: { $ne: true } }).select('_id').lean(),
        User.findOne({ phone, isDeleted: { $ne: true } }).select('_id').lean()
      ]);

      if (existingEmail) {
        return res.status(400).json({
          success: false,
          message: 'This email is already registered inside another user/agent account.',
          data: null
        });
      }

      if (existingPhone) {
        return res.status(400).json({
          success: false,
          message: 'This phone number is already registered inside another user/agent account.',
          data: null
        });
      }

      // Password Strength Verification
      if (!PASSWORD_REGEX.test(password)) {
        return res.status(400).json({
          success: false,
          message: 'Password must be at least 8 characters long, contain an uppercase letter, a lowercase letter, a number, and a special character.',
          data: null
        });
      }

      // Fetch parent to check featuresEnabled constraints
      const parent = await User.findById(req.userId);
      const parentFeatures = parent?.featuresEnabled || { templates: true, bulkSender: true, automation: true };

      const finalPermissions = {
        inbox: permissions?.inbox !== undefined ? !!permissions.inbox : true,
        contacts: permissions?.contacts !== undefined ? !!permissions.contacts : true,
        templates: parentFeatures.templates ? (permissions?.templates !== undefined ? !!permissions.templates : true) : false,
        campaigns: parentFeatures.bulkSender ? (permissions?.campaigns !== undefined ? !!permissions.campaigns : true) : false,
        automation: parentFeatures.automation ? (permissions?.automation !== undefined ? !!permissions.automation : true) : false,
        settings: permissions?.settings !== undefined ? !!permissions.settings : true
      };

      const hashedPassword = await hashPasswordAsync(password);
      const newAgent = new User({
        name,
        email: emailLower,
        phone,
        password: hashedPassword,
        role: 'agent',
        parentUserId: req.userId, // req.userId is the logged in user actual ID
        workspaceId: req.workspaceId, // req.workspaceId is parent workspace ID
        status: 'active',
        featuresEnabled: {
          templates: true,
          bulkSender: true,
          automation: true
        },
        permissions: finalPermissions,
        apiAccessKeyEnabled: false
      });

      await newAgent.save();
      console.log(`[TEAM] Workspace ${req.workspaceId} created agent account: ${emailLower}`);

      const result = newAgent.toObject();
      delete result.password;

      return res.status(201).json({
        success: true,
        message: 'Team member added successfully',
        data: { member: result }
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: err.message,
        data: null
      });
    }
  }

  /**
   * Edit a team member
   * PUT /api/team/:id
   */
  async updateTeamMember(req, res) {
    try {
      // Backend authorization
      if (req.role !== 'user') {
        return res.status(403).json({
          success: false,
          message: 'Access denied. Only workspace owners can manage team members.',
          data: null
        });
      }

      // Check if team management feature is enabled
      const owner = await User.findById(req.workspaceId).select('featuresEnabled').lean();
      if (!owner || owner.featuresEnabled?.teamManagement === false) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. The Team Members management feature is disabled for your workspace.',
          data: null
        });
      }

      const memberId = req.params.id;
      const workspaceId = req.workspaceId;

      const member = await User.findOne({ _id: memberId, workspaceId, role: 'agent', isDeleted: { $ne: true } });
      if (!member) {
        return res.status(404).json({
          success: false,
          message: 'Team member not found in this workspace.',
          data: null
        });
      }

      const { name, email, phone, password, status, permissions } = req.body;

      const needEmailCheck = email && email.toLowerCase() !== member.email;
      const needPhoneCheck = phone && phone !== member.phone;
      const emailLower = needEmailCheck ? email.toLowerCase() : null;

      const [existingEmail, existingPhone] = await Promise.all([
        needEmailCheck ? User.findOne({ email: emailLower, isDeleted: { $ne: true } }).select('_id').lean() : Promise.resolve(null),
        needPhoneCheck ? User.findOne({ phone, isDeleted: { $ne: true } }).select('_id').lean() : Promise.resolve(null)
      ]);

      if (needEmailCheck) {
        if (existingEmail) {
          return res.status(400).json({
            success: false,
            message: 'This email is already in use by another user.',
            data: null
          });
        }
        member.email = emailLower;
      }

      if (needPhoneCheck) {
        if (existingPhone) {
          return res.status(400).json({
            success: false,
            message: 'This phone number is already in use.',
            data: null
          });
        }
        member.phone = phone;
      }

      if (name) member.name = name;

      if (password && password.trim() !== '') {
        if (!PASSWORD_REGEX.test(password)) {
          return res.status(400).json({
            success: false,
            message: 'Password must be at least 8 characters long, contain an uppercase letter, a lowercase letter, a number, and a special character.',
            data: null
          });
        }
        member.password = await hashPasswordAsync(password);
      }

      if (status && ['active', 'inactive', 'suspended'].includes(status)) {
        member.status = status;
      }

      // Constrain and save updated agent permissions (reuse already-fetched owner when matching)
      if (permissions) {
        const parent = req.userId?.toString() === req.workspaceId?.toString()
          ? owner
          : await User.findById(req.userId).select('featuresEnabled').lean();
        const parentFeatures = parent?.featuresEnabled || { templates: true, bulkSender: true, automation: true };

        member.permissions = {
          inbox: permissions.inbox !== undefined ? !!permissions.inbox : (member.permissions?.inbox !== undefined ? member.permissions.inbox : true),
          contacts: permissions.contacts !== undefined ? !!permissions.contacts : (member.permissions?.contacts !== undefined ? member.permissions.contacts : true),
          templates: parentFeatures.templates ? (permissions.templates !== undefined ? !!permissions.templates : (member.permissions?.templates !== undefined ? member.permissions.templates : true)) : false,
          campaigns: parentFeatures.bulkSender ? (permissions.campaigns !== undefined ? !!permissions.campaigns : (member.permissions?.campaigns !== undefined ? member.permissions.campaigns : true)) : false,
          automation: parentFeatures.automation ? (permissions.automation !== undefined ? !!permissions.automation : (member.permissions?.automation !== undefined ? member.permissions.automation : true)) : false,
          settings: permissions.settings !== undefined ? !!permissions.settings : (member.permissions?.settings !== undefined ? member.permissions.settings : true)
        };
      }

      await member.save();
      try {
        const { invalidateUserAuthCache } = require('../middleware/auth.middleware');
        await invalidateUserAuthCache(member._id, member.apiKey);
      } catch (cErr) {}
      console.log(`[TEAM] Workspace ${workspaceId} updated agent account details: ${member.email}`);

      const result = member.toObject();
      delete result.password;

      // Emit realtime socket event to agent's user room
      const io = req.app.get('io') || req.app.get('socketio');
      if (io) {
        io.to(`user_${member._id}`).emit('user:profile_updated', {
          user: result
        });
      }

      return res.json({
        success: true,
        message: 'Team member details updated successfully',
        data: { member: result }
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: err.message,
        data: null
      });
    }
  }

  /**
   * Remove a team member (Soft Delete)
   * DELETE /api/team/:id
   */
  async deleteTeamMember(req, res) {
    try {
      // Backend authorization
      if (req.role !== 'user') {
        return res.status(403).json({
          success: false,
          message: 'Access denied. Only workspace owners can manage team members.',
          data: null
        });
      }

      // Check if team management feature is enabled
      const owner = await User.findById(req.workspaceId).select('featuresEnabled').lean();
      if (!owner || owner.featuresEnabled?.teamManagement === false) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. The Team Members management feature is disabled for your workspace.',
          data: null
        });
      }

      const memberId = req.params.id;
      const workspaceId = req.workspaceId;

      const member = await User.findOne({ _id: memberId, workspaceId, role: 'agent', isDeleted: { $ne: true } });
      if (!member) {
        return res.status(404).json({
          success: false,
          message: 'Team member not found or already deleted.',
          data: null
        });
      }

      // Soft delete: isDeleted = true, status = inactive
      member.isDeleted = true;
      member.deletedAt = new Date();
      member.status = 'inactive';
      await member.save();
      try {
        const { invalidateUserAuthCache } = require('../middleware/auth.middleware');
        await invalidateUserAuthCache(member._id, member.apiKey);
      } catch (cErr) {}

      console.log(`[TEAM] Workspace ${workspaceId} soft-deleted agent account: ${member.email}`);

      return res.json({
        success: true,
        message: 'Team member removed successfully (soft deleted)',
        data: null
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: err.message,
        data: null
      });
    }
  }

  /**
   * Get Voice Task Assistant settings & audit logs
   * GET /api/team/voice-assistant
   */
  async getVoiceAssistantConfig(req, res) {
    try {
      const workspaceId = req.workspaceId;
      const { VoiceAssistantLog } = require('../models');

      const [owner, members, logs] = await Promise.all([
        User.findById(workspaceId).select('voiceTaskAssistant').lean(),
        User.find(
          { workspaceId, isDeleted: { $ne: true } },
          '_id name email role phone status'
        ).sort({ name: 1 }).lean(),
        VoiceAssistantLog.find({ workspaceId })
          .sort({ createdAt: -1 })
          .limit(30)
          .lean()
      ]);

      if (!owner) {
        return res.status(404).json({ success: false, message: 'Workspace owner not found.' });
      }

      const voiceConfig = owner.voiceTaskAssistant || { enabled: false, openaiApiKey: '', authorizedUsers: [], authorizedPhones: [] };
      const rawKey = voiceConfig.openaiApiKey || '';
      const hasApiKey = !!(rawKey && rawKey.trim());
      
      let maskedKey = '';
      if (hasApiKey) {
        const trimmed = rawKey.trim();
        maskedKey = trimmed.length > 10 ? `${trimmed.substring(0, 7)}...${trimmed.substring(trimmed.length - 4)}` : 'sk-****';
      }

      return res.json({
        success: true,
        data: {
          enabled: voiceConfig.enabled === true,
          hasApiKey,
          maskedApiKey: maskedKey,
          authorizedUsers: voiceConfig.authorizedUsers || [],
          authorizedPhones: voiceConfig.authorizedPhones || [],
          members,
          logs
        }
      });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * Update Voice Task Assistant settings (Owner only)
   * PUT /api/team/voice-assistant
   */
  async updateVoiceAssistantConfig(req, res) {
    try {
      if (req.role !== 'user') {
        return res.status(403).json({ success: false, message: 'Access denied. Only workspace owners can update Voice Assistant settings.' });
      }

      const workspaceId = req.workspaceId;
      const { enabled, openaiApiKey, authorizedUsers, authorizedPhones } = req.body;

      const owner = await User.findById(workspaceId);
      if (!owner) {
        return res.status(404).json({ success: false, message: 'Workspace owner not found.' });
      }

      if (!owner.voiceTaskAssistant) {
        owner.voiceTaskAssistant = { enabled: false, openaiApiKey: '', authorizedUsers: [], authorizedPhones: [] };
      }

      const targetUsers = Array.isArray(authorizedUsers) ? authorizedUsers : (owner.voiceTaskAssistant.authorizedUsers || []);
      const targetPhones = Array.isArray(authorizedPhones) ? authorizedPhones.map(p => p.toString().trim()).filter(Boolean) : (owner.voiceTaskAssistant.authorizedPhones || []);

      // Validate Max 2 Authorized Items Total (Users + Custom Phone Numbers)
      if (targetUsers.length + targetPhones.length > 2) {
        return res.status(400).json({
          success: false,
          message: 'Strict Security Limit: You can authorize a maximum of 2 total numbers/users for the Voice Assistant.'
        });
      }

      const updateFields = {};
      if (Array.isArray(authorizedUsers)) {
        updateFields['voiceTaskAssistant.authorizedUsers'] = targetUsers;
      }
      if (Array.isArray(authorizedPhones)) {
        updateFields['voiceTaskAssistant.authorizedPhones'] = targetPhones;
      }

      let finalKey = owner.voiceTaskAssistant?.openaiApiKey || '';
      if (openaiApiKey !== undefined && openaiApiKey !== 'KEEP_CURRENT' && !openaiApiKey.includes('...')) {
        finalKey = openaiApiKey.trim();
        updateFields['voiceTaskAssistant.openaiApiKey'] = finalKey;
      }

      let finalEnabled = owner.voiceTaskAssistant?.enabled === true;
      if (enabled === true) {
        if (!finalKey || !finalKey.trim()) {
          return res.status(400).json({
            success: false,
            message: 'OpenAI API Key is required. Please enter a valid OpenAI API key to enable the Voice Assistant.'
          });
        }
        finalEnabled = true;
        updateFields['voiceTaskAssistant.enabled'] = true;
      } else if (enabled === false) {
        finalEnabled = false;
        updateFields['voiceTaskAssistant.enabled'] = false;
      }

      const updatedOwner = await User.findByIdAndUpdate(
        workspaceId,
        { $set: updateFields },
        { new: true }
      );

      const voiceConf = updatedOwner?.voiceTaskAssistant || {};
      const rawKey = voiceConf.openaiApiKey || '';
      const hasApiKey = !!(rawKey && rawKey.trim());
      let maskedKey = '';
      if (hasApiKey) {
        const trimmed = rawKey.trim();
        maskedKey = trimmed.length > 10 ? `${trimmed.substring(0, 7)}...${trimmed.substring(trimmed.length - 4)}` : 'sk-****';
      }

      return res.json({
        success: true,
        message: 'Voice Assistant configuration updated successfully.',
        data: {
          enabled: voiceConf.enabled === true,
          hasApiKey,
          maskedApiKey: maskedKey,
          authorizedUsers: voiceConf.authorizedUsers || [],
          authorizedPhones: voiceConf.authorizedPhones || []
        }
      });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }
}

module.exports = new TeamController();

