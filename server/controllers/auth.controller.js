const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { User, Admin, SuperAdmin } = require('../models');
const { hashPasswordAsync, verifyPasswordAsync } = require('../utils/cryptoHelper');

const JWT_SECRET = process.env.JWT_SECRET || 'whatsapp_crm_jwt_secret_key_123';

class AuthController {
  /**
   * Dedicated Super Admin Login
   * POST /api/auth/super-admin-login
   */
  async superAdminLogin(req, res) {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    try {
      let admin = await SuperAdmin.findOne({ email: email.toLowerCase() });
      if (!admin) {
        admin = await Admin.findOne({ email: email.toLowerCase() });
      }
      if (!admin) {
        const userAdmin = await User.findOne({ email: email.toLowerCase(), role: { $in: ['admin', 'superadmin'] } });
        if (userAdmin) {
          admin = userAdmin;
        }
      }

      if (!admin || !(await verifyPasswordAsync(password, admin.password))) {
        return res.status(401).json({ error: 'Invalid Super Admin credentials' });
      }

      const token = jwt.sign({
        _id: admin._id,
        email: admin.email,
        name: admin.name,
        role: 'superadmin'
      }, JWT_SECRET, { expiresIn: '7d' });

      console.log(`[SUPER ADMIN] Super Admin logged in successfully: ${email}`);
      res.json({
        status: 'success',
        token,
        user: {
          _id: admin._id,
          name: admin.name,
          email: admin.email,
          role: 'superadmin'
        }
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Register a new user
   * POST /api/auth/register
   */
  async register(req, res) {
    const { name, email, phone, password, confirmPassword } = req.body;
    if (!name || !email || !phone || !password || !confirmPassword) {
      return res.status(400).json({ error: 'All fields are required' });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match' });
    }

    try {
      const existing = await User.findOne({ email: email.toLowerCase() });
      if (existing) {
        return res.status(400).json({ error: 'Email already registered' });
      }

      const hashedPassword = await hashPasswordAsync(password);
      const user = new User({
        name,
        email: email.toLowerCase(),
        phone,
        password: hashedPassword,
        apiKey: 'ic_' + crypto.randomBytes(24).toString('hex'),
        role: 'user',
        featuresEnabled: {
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
        apiAccessKeyEnabled: false

      });
      user.workspaceId = user._id; // Set workspaceId to their own ID
      await user.save();

      console.log(`[AUTH] Successfully registered client user: ${email} with role: user`);
      res.status(201).json({ status: 'success', message: 'Registration successful!' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Login user
   * POST /api/auth/login
   */
  async login(req, res) {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    try {
      const user = await User.findOne({ email: email.toLowerCase() });
      if (!user || !(await verifyPasswordAsync(password, user.password))) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      // Check status and deletion flags
      if (user.isDeleted) {
        return res.status(401).json({ error: 'Account has been deleted.' });
      }
      if (user.status !== 'active') {
        return res.status(401).json({ error: `Account is currently ${user.status}. Access denied.` });
      }

      // Check Time-Based Expiry & Team Leader Soft Expiry
      if (user.role !== 'superadmin' && user.role !== 'admin') {
        const now = new Date();

        // 1. Direct Expiry Check
        let isDirectExpired = user.isTimePeriodOver;
        if (user.accessEndDate && new Date(user.accessEndDate) < now) {
          isDirectExpired = true;
          if (!user.isTimePeriodOver) {
            user.isTimePeriodOver = true;
            await user.save();
          }
        }

        if (isDirectExpired) {
          const errorMsg = user.parentUserId 
            ? 'Your account access period has expired. Please contact your team leader.' 
            : 'Your CRM account access period has expired. To restore access and keep your account active, please contact our support team to extend your subscription.';
          return res.status(403).json({ isTimePeriodOver: true, error: errorMsg });
        }

        // 2. Team Leader (Parent) Expiry Check
        if (user.parentUserId) {
          const parentUser = await User.findById(user.parentUserId);
          if (parentUser) {
            let isParentExpired = parentUser.isTimePeriodOver;
            if (parentUser.accessEndDate && new Date(parentUser.accessEndDate) < now) {
              isParentExpired = true;
              if (!parentUser.isTimePeriodOver) {
                parentUser.isTimePeriodOver = true;
                await parentUser.save();
              }
            }

            if (isParentExpired) {
              return res.status(403).json({
                isTimePeriodOver: true,
                isParentExpired: true,
                error: "Your team leader's account access period has expired. Please contact your team leader."
              });
            }
          }
        }
      }

      // Audit Login Metadata
      const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'Unknown';
      const userAgent = req.headers['user-agent'] || '';

      // Simple self-contained user agent parser
      let browser = 'Unknown';
      let device = 'Desktop';
      const ua = userAgent.toLowerCase();
      if (ua.includes('firefox')) browser = 'Firefox';
      else if (ua.includes('chrome') && !ua.includes('chromium')) browser = 'Chrome';
      else if (ua.includes('safari') && !ua.includes('chrome')) browser = 'Safari';
      else if (ua.includes('edge')) browser = 'Edge';
      else if (ua.includes('opera') || ua.includes('opr')) browser = 'Opera';

      if (ua.includes('mobi') || ua.includes('android') || ua.includes('iphone') || ua.includes('ipad')) {
        device = 'Mobile';
        if (ua.includes('ipad')) device = 'Tablet';
      }

      user.lastLogin = new Date();
      user.lastIP = Array.isArray(ip) ? ip[0] : ip;
      user.device = device;
      user.browser = browser;

      // If workspaceId is not set, initialize it retro-compatibly
      if (!user.workspaceId) {
        user.workspaceId = user.parentUserId || user._id;
      }
      await user.save();

      const userRole = user.role || 'user';
      const workspaceId = user.workspaceId.toString();

      // Sign JWT with clean payload
      const token = jwt.sign({
        _id: user._id,
        workspaceId: workspaceId,
        role: userRole,
        parentUserId: user.parentUserId ? user.parentUserId.toString() : null
      }, JWT_SECRET, { expiresIn: '7d' });

      console.log(`[AUTH] User logged in successfully: ${email} with role: ${userRole}`);
      res.json({
        status: 'success',
        token,
        user: {
          _id: user._id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: userRole,
          workspaceId: workspaceId,
          accessStartDate: user.accessStartDate,
          accessEndDate: user.accessEndDate,
          isTimePeriodOver: !!user.isTimePeriodOver,
          featuresEnabled: user.featuresEnabled || { templates: true, bulkSender: false, automation: false, teamManagement: false, catalog: false, flows: false, aiNode: false, email: false, groups: false, adsResponses: false },
          permissions: user.permissions || { inbox: true, contacts: true, templates: true, campaigns: true, automation: true, settings: true },
          apiAccessKeyEnabled: !!user.apiAccessKeyEnabled
        }
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Edit user profile
   * PUT /api/auth/profile
  /**
   * Get current authenticated user profile
   * GET /api/auth/me
   */
  async getMe(req, res) {
    try {
      const user = await User.findById(req.userId || req.user._id).select('-password');
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      const userRole = user.role || 'user';
      const workspaceId = (user.workspaceId || user._id).toString();

      return res.json({
        status: 'success',
        user: {
          _id: user._id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: userRole,
          workspaceId: workspaceId,
          accessStartDate: user.accessStartDate,
          accessEndDate: user.accessEndDate,
          isTimePeriodOver: !!user.isTimePeriodOver,
          featuresEnabled: user.featuresEnabled || { templates: true, bulkSender: false, automation: false, teamManagement: false, catalog: false, flows: false, aiNode: false, email: false, groups: false, adsResponses: false },
          permissions: user.permissions || { inbox: true, contacts: true, templates: true, campaigns: true, automation: true, settings: true },
          apiAccessKeyEnabled: !!user.apiAccessKeyEnabled
        }
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  /**
   * Edit user profile
   * PUT /api/auth/profile
   */
  async updateProfile(req, res) {
    if (req.role === 'agent') {
      return res.status(403).json({ error: 'Access denied. Agent profile details can only be modified by the Account Owner.' });
    }

    const { name, email, password } = req.body;
    try {
      const user = await User.findById(req.user._id);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      if (email && email.toLowerCase() !== user.email) {
        const existing = await User.findOne({ email: email.toLowerCase() });
        if (existing) {
          return res.status(400).json({ error: 'Email already in use by another user' });
        }
        user.email = email.toLowerCase();
      }

      if (name) {
        user.name = name;
      }

      if (password && password.trim() !== '') {
        user.password = await hashPasswordAsync(password);
        console.log(`[AUTH] Password updated for user: ${user.email}`);
      }

      await user.save();

      const userRole = user.role || 'user';
      const workspaceId = (user.workspaceId || user._id).toString();

      const token = jwt.sign({
        _id: user._id,
        workspaceId: workspaceId,
        role: userRole,
        parentUserId: user.parentUserId ? user.parentUserId.toString() : null
      }, JWT_SECRET, { expiresIn: '7d' });

      res.json({
        status: 'success',
        token,
        user: {
          _id: user._id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: userRole,
          workspaceId: workspaceId,
          featuresEnabled: user.featuresEnabled || { templates: true, bulkSender: false, automation: false, teamManagement: false, catalog: false, flows: false, aiNode: false, email: false, groups: false, adsResponses: false },
          permissions: user.permissions || { inbox: true, contacts: true, templates: true, campaigns: true, automation: true, settings: true },
          apiAccessKeyEnabled: !!user.apiAccessKeyEnabled
        }
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Get current user's API Key
   * GET /api/auth/api-key
   */
  async getApiKey(req, res) {
    try {
      const user = await User.findById(req.user._id);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }
      if (!user.apiKey) {
        user.apiKey = 'ic_' + crypto.randomBytes(24).toString('hex');
        await user.save();
      }
      res.json({ status: 'success', apiKey: user.apiKey });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Regenerate current user's API Key
   * POST /api/auth/api-key/regenerate
   */
  async regenerateApiKey(req, res) {
    try {
      const user = await User.findById(req.user._id);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }
      user.apiKey = 'ic_' + crypto.randomBytes(24).toString('hex');
      await user.save();
      console.log(`[AUTH] Regenerated API Key for user: ${user.email}`);
      res.json({ status: 'success', apiKey: user.apiKey });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Get n8n SSO Signed Redirect URL
   * GET /api/auth/n8n-sso
   */
  async getN8nSso(req, res) {
    try {
      const email = req.user.email;
      if (!email) {
        return res.status(400).json({ error: 'User email is required' });
      }
      const secret = process.env.CRM_SSO_SECRET || 'IntencySSOSecretKey123';
      const signature = crypto.createHmac('sha256', secret).update(email).digest('hex');
      const n8nBaseUrl = process.env.N8N_URL || 'https://n8n.intency.in';
      const ssoUrl = `${n8nBaseUrl}/rest/sso-login?email=${encodeURIComponent(email)}&token=${signature}`;

      res.json({ status: 'success', ssoUrl });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
}

module.exports = new AuthController();
