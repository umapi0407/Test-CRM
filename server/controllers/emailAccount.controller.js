const { EmailAccount } = require('../models');
const { encrypt, decrypt } = require('../utils/cryptoHelper');
const nodemailer = require('nodemailer');
const imapSimple = require('imap-simple');

class EmailAccountController {
  // Test connection to IMAP & SMTP before saving
  async testConnection(accountData) {
    const password = accountData.password;
    const username = accountData.username || accountData.email;
    
    // 1. Test SMTP Connection
    const smtpTransporter = nodemailer.createTransport({
      host: accountData.smtpHost || 'smtp.gmail.com',
      port: parseInt(accountData.smtpPort) || 465,
      secure: accountData.smtpSecure !== false,
      auth: {
        user: username,
        pass: password
      },
      tls: {
        rejectUnauthorized: false
      }
    });

    await smtpTransporter.verify();

    // 2. Test IMAP Connection
    const imapConfig = {
      imap: {
        user: username,
        password: password,
        host: accountData.imapHost || 'imap.gmail.com',
        port: parseInt(accountData.imapPort) || 993,
        tls: accountData.imapSecure !== false,
        tlsOptions: { rejectUnauthorized: false },
        authTimeout: 10000
      }
    };

    const connection = await imapSimple.connect(imapConfig);
    if (connection) {
      connection.on('error', () => {});
      if (connection.imap) connection.imap.on('error', () => {});
    }
    await connection.end();

    return true;
  }

  // List user email accounts
  async getAccounts(req, res) {
    try {
      const userIds = Array.from(new Set([req.userId, req.workspaceId, req.user?._id].filter(Boolean)));
      const accounts = await EmailAccount.find({ userId: { $in: userIds } })
        .select('-encryptedPassword')
        .sort({ createdAt: -1 });

      return res.json({ success: true, data: accounts });
    } catch (err) {
      console.error('[EMAIL ACCOUNT] Error fetching accounts:', err.message);
      return res.status(500).json({ error: err.message });
    }
  }

  // Add / Connect new Email Account
  async addAccount(req, res) {
    try {
      const {
        accountName,
        email,
        provider = 'IMAP/SMTP',
        imapHost = 'imap.gmail.com',
        imapPort = 993,
        imapSecure = true,
        smtpHost = 'smtp.gmail.com',
        smtpPort = 465,
        smtpSecure = true,
        username,
        password
      } = req.body;

      if (!accountName || !email || !password) {
        return res.status(400).json({ error: 'Account name, email, and password/app-password are required.' });
      }

      const accountPayload = {
        accountName,
        email,
        provider,
        imapHost,
        imapPort,
        imapSecure,
        smtpHost,
        smtpPort,
        smtpSecure,
        username: username || email,
        password
      };

      // Verify credentials via IMAP & SMTP test
      try {
        await new EmailAccountController().testConnection(accountPayload);
      } catch (connErr) {
        console.error('[EMAIL ACCOUNT] Connection test failed:', connErr.message);
        return res.status(400).json({
          error: `Connection Failed: ${connErr.message || 'Check IMAP/SMTP host, port, username or app password.'}`
        });
      }

      const encryptedPassword = encrypt(password);

      const newAccount = new EmailAccount({
        userId: req.userId,
        accountName,
        email,
        provider,
        imapHost,
        imapPort,
        imapSecure,
        smtpHost,
        smtpPort,
        smtpSecure,
        username: username || email,
        encryptedPassword,
        status: 'CONNECTED',
        lastSyncedAt: new Date()
      });

      await newAccount.save();

      const safeAccount = newAccount.toObject();
      delete safeAccount.encryptedPassword;

      return res.json({
        success: true,
        message: 'Email account connected successfully!',
        data: safeAccount
      });
    } catch (err) {
      console.error('[EMAIL ACCOUNT] Error adding account:', err.message);
      return res.status(500).json({ error: err.message });
    }
  }

  // Delete connected account
  async deleteAccount(req, res) {
    try {
      const account = await EmailAccount.findOneAndDelete({ _id: req.params.id, userId: req.userId });
      if (!account) {
        return res.status(404).json({ error: 'Account not found' });
      }
      return res.json({ success: true, message: 'Email account deleted.' });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  // Test connection endpoint
  async testAccountEndpoint(req, res) {
    try {
      await new EmailAccountController().testConnection(req.body);
      return res.json({ success: true, message: 'IMAP & SMTP Connection successful!' });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  }
}

module.exports = new EmailAccountController();
