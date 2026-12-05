const jwt = require('jsonwebtoken');
const { Admin, SuperAdmin, User, Setting, Contact, Message, Template, BulkCampaign, BulkCampaignLog } = require('../models');
const { hashPassword, verifyPassword } = require('../utils/cryptoHelper');

const JWT_SECRET = process.env.JWT_SECRET || 'whatsapp_crm_jwt_secret_key_123';

class AdminController {
  /**
   * Verify if an administrator exists
   * GET /api/admin/auth/exists
   */
  async checkExists(req, res) {
    try {
      const superAdminCount = await SuperAdmin.countDocuments();
      const adminCount = await Admin.countDocuments();
      const legacyAdminCount = await User.countDocuments({ role: { $in: ['admin', 'superadmin'] } });
      const exists = superAdminCount > 0 || adminCount > 0 || legacyAdminCount > 0;
      res.json({ exists });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Admin Registration (First admin only)
   * POST /api/admin/auth/register
   */
  async register(req, res) {
    const { name, email, password, confirmPassword } = req.body;
    if (!name || !email || !password || !confirmPassword) {
      return res.status(400).json({ error: 'All fields are required' });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match' });
    }

    try {
      const adminCount = await Admin.countDocuments();
      const legacyAdminCount = await User.countDocuments({ role: 'admin' });
      if (adminCount > 0 || legacyAdminCount > 0) {
        return res.status(400).json({ error: 'Admin registration is restricted. An admin account already exists.' });
      }

      const existingAdmin = await Admin.findOne({ email: email.toLowerCase() });
      const existingUser = await User.findOne({ email: email.toLowerCase() });
      if (existingAdmin || existingUser) {
        return res.status(400).json({ error: 'Email already registered' });
      }

      const hashedPassword = hashPassword(password);
      const newAdmin = new Admin({
        name,
        email: email.toLowerCase(),
        password: hashedPassword
      });
      await newAdmin.save();

      console.log(`[ADMIN] Registered first administrator account: ${email}`);
      res.status(201).json({ status: 'success', message: 'Admin registration successful!' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Admin Login
   * POST /api/admin/auth/login
   */
  async login(req, res) {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    try {
      let admin = await Admin.findOne({ email: email.toLowerCase() });
      let isLegacy = false;

      if (!admin) {
        admin = await User.findOne({ email: email.toLowerCase(), role: 'admin' });
        if (admin) {
          isLegacy = true;
        }
      }

      if (!admin || !verifyPassword(password, admin.password)) {
        return res.status(401).json({ error: 'Invalid admin credentials' });
      }

      const token = jwt.sign(
        { _id: admin._id, email: admin.email, name: admin.name, role: 'admin' },
        JWT_SECRET,
        { expiresIn: '7d' }
      );

      console.log(`[ADMIN] Admin logged in successfully: ${email} (Legacy: ${isLegacy})`);
      res.json({
        status: 'success',
        token,
        user: {
          name: admin.name,
          email: admin.email,
          role: 'admin'
        }
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Admin Profile Update
   * PUT /api/admin/auth/profile
   */
  async updateProfile(req, res) {
    const { name, email, password } = req.body;
    const adminId = req.adminUser._id;

    try {
      let admin = await SuperAdmin.findById(adminId);
      if (!admin) {
        admin = await Admin.findById(adminId);
      }
      let isLegacy = false;

      if (!admin) {
        admin = await User.findById(adminId);
        if (admin && (admin.role === 'admin' || admin.role === 'superadmin')) {
          isLegacy = true;
        }
      }

      if (!admin) {
        return res.status(404).json({ error: 'Admin account not found' });
      }

      if (email && email.toLowerCase() !== admin.email) {
        const existAdmin = await Admin.findOne({ email: email.toLowerCase() });
        const existUser = await User.findOne({ email: email.toLowerCase() });
        if (existAdmin || existUser) {
          return res.status(400).json({ error: 'Email already in use' });
        }
        admin.email = email.toLowerCase();
      }

      if (name) {
        admin.name = name;
      }

      if (password && password.trim() !== '') {
        admin.password = hashPassword(password);
      }

      await admin.save();

      const token = jwt.sign(
        { _id: admin._id, email: admin.email, name: admin.name, role: 'admin' },
        JWT_SECRET,
        { expiresIn: '7d' }
      );

      console.log(`[ADMIN] Updated administrator details: ${admin.email}`);
      res.json({
        status: 'success',
        token,
        user: {
          name: admin.name,
          email: admin.email,
          role: 'admin'
        }
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Get all users
   * GET /api/admin/users
   */
  async getUsers(req, res) {
    try {
      const users = await User.find({ role: { $in: ['user', 'agent'] }, isDeleted: { $ne: true } }, '-password').sort({ createdAt: -1 });
      res.json(users);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Create a new CRM user
   * POST /api/admin/users
   */
  async createUser(req, res) {
    const { name, email, phone, password, accessStartDate, accessEndDate, isTimePeriodOver, featuresEnabled, apiAccessKeyEnabled } = req.body;
    if (!name || !email || !phone || !password) {
      return res.status(400).json({ error: 'Name, email, phone, and password are required' });
    }

    try {
      const existing = await User.findOne({ email: email.toLowerCase() });
      if (existing) {
        return res.status(400).json({ error: 'Email is already registered' });
      }

      const crypto = require('crypto');
      const hashedPassword = hashPassword(password);
      const user = new User({
        name,
        email: email.toLowerCase(),
        phone,
        password: hashedPassword,
        apiKey: 'ic_' + crypto.randomBytes(24).toString('hex'),
        role: 'user',
        accessStartDate: accessStartDate ? new Date(accessStartDate) : new Date(),
        accessEndDate: accessEndDate ? new Date(accessEndDate) : null,
        isTimePeriodOver: !!isTimePeriodOver,
        featuresEnabled: featuresEnabled || {
          templates: true,
          bulkSender: false,
          automation: false,
          teamManagement: false,
          catalog: false,
          flows: false,
          aiNode: false,
          email: false,
          groups: false,
          adsResponses: false
        },
        apiAccessKeyEnabled: !!apiAccessKeyEnabled
      });
      user.workspaceId = user._id;
      await user.save();

      console.log(`[ADMIN] Super Admin created user: ${email}`);
      const userObj = user.toObject();
      delete userObj.password;
      res.status(201).json({ status: 'success', user: userObj });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Edit user details, permissions, and time access period
   * PUT /api/admin/users/:id
   */
  async updateUser(req, res) {
    const { name, email, phone, featuresEnabled, apiAccessKeyEnabled, password, accessStartDate, accessEndDate, isTimePeriodOver } = req.body;
    try {
      const user = await User.findById(req.params.id);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      // Restrict subscription expiry & access period modifications to Super Admin only
      const isSuperAdmin = req.user?.role === 'superadmin';
      if (!isSuperAdmin && (accessStartDate !== undefined || accessEndDate !== undefined || isTimePeriodOver !== undefined)) {
        return res.status(403).json({ error: 'Access denied. Account expiration and subscription access period settings are restricted to Super Admin.' });
      }

      if (email && email.toLowerCase() !== user.email) {
        const existing = await User.findOne({ email: email.toLowerCase() });
        if (existing) {
          return res.status(400).json({ error: 'Email is already in use' });
        }
        user.email = email.toLowerCase();
      }

      if (name) user.name = name;
      if (phone) user.phone = phone;

      if (isSuperAdmin) {
        if (accessStartDate !== undefined) {
          user.accessStartDate = accessStartDate ? new Date(accessStartDate) : null;
        }
        if (accessEndDate !== undefined) {
          user.accessEndDate = accessEndDate ? new Date(accessEndDate) : null;
        }
        if (isTimePeriodOver !== undefined) {
          user.isTimePeriodOver = !!isTimePeriodOver;
        }
      }

      const previousCatalogState = user.featuresEnabled?.catalog || false;

      if (featuresEnabled) {
        user.featuresEnabled = {
          templates: featuresEnabled.templates !== undefined ? featuresEnabled.templates : (user.featuresEnabled?.templates !== undefined ? user.featuresEnabled.templates : true),
          bulkSender: featuresEnabled.bulkSender !== undefined ? featuresEnabled.bulkSender : (user.featuresEnabled?.bulkSender || false),
          automation: featuresEnabled.automation !== undefined ? featuresEnabled.automation : (user.featuresEnabled?.automation || false),
          teamManagement: featuresEnabled.teamManagement !== undefined ? featuresEnabled.teamManagement : (user.featuresEnabled?.teamManagement || false),
          catalog: featuresEnabled.catalog !== undefined ? featuresEnabled.catalog : (user.featuresEnabled?.catalog || false),
          flows: featuresEnabled.flows !== undefined ? featuresEnabled.flows : (user.featuresEnabled?.flows || false),
          aiNode: featuresEnabled.aiNode !== undefined ? featuresEnabled.aiNode : (user.featuresEnabled?.aiNode || false),
          email: featuresEnabled.email !== undefined ? featuresEnabled.email : (user.featuresEnabled?.email || false),
          groups: featuresEnabled.groups !== undefined ? featuresEnabled.groups : (user.featuresEnabled?.groups || false),
          adsResponses: featuresEnabled.adsResponses !== undefined ? featuresEnabled.adsResponses : (user.featuresEnabled?.adsResponses || false)
        };
      }


      const newCatalogState = user.featuresEnabled?.catalog || false;

      if (previousCatalogState !== newCatalogState) {
        try {
          const { BusinessProfileLog } = require('../models');
          const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
          const auditAction = newCatalogState ? 'CATALOG_ACCESS_ENABLED' : 'CATALOG_ACCESS_DISABLED';
          const log = new BusinessProfileLog({
            userId: user._id,
            action: auditAction,
            oldValue: { catalogAccess: previousCatalogState, adminEmail: req.adminUser?.email || 'admin' },
            newValue: { catalogAccess: newCatalogState, adminEmail: req.adminUser?.email || 'admin' },
            ipAddress: clientIp
          });
          await log.save();
          console.log(`[AUDIT] Admin ${req.adminUser?.email} changed catalog access for user ${user.email} to ${newCatalogState}`);
        } catch (auditErr) {
          console.error('[AUDIT ERROR] Failed to save catalog audit log:', auditErr.message);
        }
      }

      if (apiAccessKeyEnabled !== undefined) {
        user.apiAccessKeyEnabled = apiAccessKeyEnabled;
      }

      if (password) {
        user.password = hashPassword(password);
      }

      await user.save();
      console.log(`[ADMIN] User permissions and access updated for user: ${user.email}`);

      // Invalidate Redis user/agent/apiKey auth caches so middleware picks up changes immediately
      try {
        const { invalidateUserAuthCache } = require('../middleware/auth.middleware');
        await invalidateUserAuthCache(user._id, user.apiKey);
      } catch (cErr) {}

      // Emit feature flags & access period updates to the user's Socket.IO room in real-time
      const io = req.app.get('io') || req.app.get('socketio');
      if (io) {
        const now = new Date();
        const isExpired = user.isTimePeriodOver || (user.accessEndDate && new Date(user.accessEndDate) < now);
        console.log(`[SOCKET] Emitting updates to room: user_${user._id}`);
        io.to(`user_${user._id}`).emit('feature_status_changed', {
          featuresEnabled: user.featuresEnabled,
          apiAccessKeyEnabled: user.apiAccessKeyEnabled
        });
        io.to(`user_${user._id}`).emit('user_access_updated', {
          accessStartDate: user.accessStartDate,
          accessEndDate: user.accessEndDate,
          isTimePeriodOver: user.isTimePeriodOver,
          isExpired
        });
      }

      res.json({ status: 'success', user });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Delete a user and clean up all their data
   * DELETE /api/admin/users/:id
   */
  async deleteUser(req, res) {
    const userIdToDelete = req.params.id;

    if (userIdToDelete === req.adminUser._id.toString()) {
      return res.status(400).json({ error: 'You cannot delete your own admin account.' });
    }

    try {
      const user = await User.findById(userIdToDelete);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      await Contact.deleteMany({ userId: userIdToDelete });
      await Message.deleteMany({ userId: userIdToDelete });
      await Template.deleteMany({ userId: userIdToDelete });
      await Setting.deleteMany({ userId: userIdToDelete });
      await BulkCampaign.deleteMany({ userId: userIdToDelete });
      await BulkCampaignLog.deleteMany({ userId: userIdToDelete });
      await User.deleteOne({ _id: userIdToDelete });

      console.log(`[ADMIN] Deleted user and all related CRM data: ${user.email}`);
      res.json({ status: 'success', message: 'User deleted successfully' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Get all predefined templates created by this admin
   * GET /api/admin/templates
   */
  async getAdminTemplates(req, res) {
    try {
      const templates = await Template.find({ userId: req.adminUser._id }).sort({ createdAt: -1 });
      res.json(templates);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Create predefined template
   * POST /api/admin/templates
   */
  async createAdminTemplate(req, res) {
    const { name, category, language, type, header, body, footer, buttons, parameterFormat, variables } = req.body;
    try {
      if (!name || !body) {
        return res.status(400).json({ error: 'Template name and body content are required.' });
      }

      const newTpl = new Template({
        userId: req.adminUser._id,
        name,
        category: category || 'MARKETING',
        language: language || 'en_US',
        type: type || 'TEXT',
        header: header || { type: 'NONE', text: '' },
        body,
        footer: footer || '',
        buttons: buttons || [],
        status: 'APPROVED',
        templateId: 'admin_' + Date.now(),
        parameterFormat: parameterFormat || 'positional',
        variables: variables || {}
      });

      await newTpl.save();
      console.log(`[ADMIN] Created predefined template: ${name}`);
      res.json(newTpl);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Update predefined template
   * PUT /api/admin/templates/:id
   */
  async updateAdminTemplate(req, res) {
    const { category, language, type, header, body, footer, buttons, parameterFormat, variables } = req.body;
    try {
      const template = await Template.findOne({ _id: req.params.id, userId: req.adminUser._id });
      if (!template) {
        return res.status(404).json({ error: 'Predefined template not found' });
      }

      template.category = category || template.category;
      template.language = language || template.language;
      template.type = type || template.type;
      template.header = header || template.header;
      template.body = body || template.body;
      template.footer = footer !== undefined ? footer : template.footer;
      template.buttons = buttons || template.buttons;
      template.parameterFormat = parameterFormat || template.parameterFormat;
      template.variables = variables || template.variables;

      await template.save();
      console.log(`[ADMIN] Updated predefined template: ${template.name}`);
      res.json(template);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Delete predefined template
   * DELETE /api/admin/templates/:id
   */
  async deleteAdminTemplate(req, res) {
    try {
      const template = await Template.findOne({ _id: req.params.id, userId: req.adminUser._id });
      if (!template) {
        return res.status(404).json({ error: 'Predefined template not found' });
      }

      await Template.deleteOne({ _id: req.params.id });
      console.log(`[ADMIN] Deleted predefined template: ${template.name}`);
      res.json({ message: 'Predefined template deleted successfully' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
}

module.exports = new AdminController();
