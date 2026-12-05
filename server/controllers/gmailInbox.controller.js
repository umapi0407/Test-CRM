const { EmailAccount, Contact } = require('../models');
const gmailInboxService = require('../services/gmailInbox.service');

class GmailInboxController {
  /**
   * Helper to find connected EmailAccount for current user / workspace
   */
  async _findAccount(req, accountId) {
    const userIds = Array.from(new Set([req.userId, req.workspaceId, req.user?._id].filter(Boolean)));
    const filter = { userId: { $in: userIds } };

    if (accountId && accountId !== 'undefined' && accountId !== 'null' && String(accountId).trim() !== '') {
      filter._id = accountId;
    }

    // First try finding account with connected/active status
    let account = await EmailAccount.findOne({
      ...filter,
      status: { $in: ['CONNECTED', 'connected', 'ACTIVE', 'active'] }
    });

    // Fallback: if not found by status filter, find any account matching user/workspace
    if (!account) {
      account = await EmailAccount.findOne(filter);
    }

    return account;
  }

  /**
   * GET /api/emails/inbox/messages
   * List emails with pagination, folder, and search
   */
  async listMessages(req, res) {
    try {
      const { accountId, folder = 'INBOX', page = 1, limit = 30, search = '' } = req.query;

      const account = await this._findAccount(req, accountId);
      if (!account) {
        return res.status(404).json({ success: false, error: 'No connected email account found. Please connect an email account first.' });
      }

      const result = await gmailInboxService.listMessages(account, {
        folder: folder.toUpperCase(),
        limit: parseInt(limit) || 30,
        page: parseInt(page) || 1,
        searchQuery: search
      });

      return res.json({
        success: true,
        data: result.messages,
        total: result.total,
        unreadCount: result.unreadCount,
        page: parseInt(page),
        limit: parseInt(limit),
        accountId: account._id,
        accountEmail: account.email
      });
    } catch (err) {
      console.error('[GMAIL INBOX] listMessages error:', err.message);
      return res.status(500).json({ success: false, error: err.message || 'Failed to fetch emails. Check your IMAP connection.' });
    }
  }

  /**
   * GET /api/emails/inbox/messages/:uid
   * Get a single email by UID and mark as read
   */
  async getMessage(req, res) {
    try {
      const { uid } = req.params;
      const { accountId, folder = 'INBOX' } = req.query;

      const account = await this._findAccount(req, accountId);
      if (!account) {
        return res.status(404).json({ success: false, error: 'No connected email account found.' });
      }

      const email = await gmailInboxService.getMessage(account, parseInt(uid), {
        folder: folder.toUpperCase(),
        markRead: true
      });

      if (!email) {
        return res.status(404).json({ success: false, error: 'Email not found.' });
      }

      // Check if sender exists in CRM contacts
      let crmContact = null;
      if (email.fromEmail) {
        const userIds = Array.from(new Set([req.userId, req.workspaceId, req.user?._id].filter(Boolean)));
        crmContact = await Contact.findOne({
          userId: { $in: userIds },
          email: email.fromEmail
        }).select('name phone email _id').lean();
      }

      return res.json({
        success: true,
        data: email,
        crmContact: crmContact || null
      });
    } catch (err) {
      console.error('[GMAIL INBOX] getMessage error:', err.message);
      return res.status(500).json({ success: false, error: err.message || 'Failed to fetch email.' });
    }
  }

  /**
   * PATCH /api/emails/inbox/messages/:uid
   * Update email flags: isRead, isStarred
   */
  async updateMessage(req, res) {
    try {
      const { uid } = req.params;
      const { accountId, folder = 'INBOX', isRead, isStarred } = req.body;

      const account = await this._findAccount(req, accountId);
      if (!account) {
        return res.status(404).json({ success: false, error: 'No connected email account found.' });
      }

      if (typeof isRead === 'boolean') {
        await gmailInboxService.markRead(account, parseInt(uid), isRead, folder);
      }
      if (typeof isStarred === 'boolean') {
        await gmailInboxService.markStarred(account, parseInt(uid), isStarred, folder);
      }

      return res.json({ success: true, message: 'Email updated successfully.' });
    } catch (err) {
      console.error('[GMAIL INBOX] updateMessage error:', err.message);
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  /**
   * DELETE /api/emails/inbox/messages/:uid
   * Move email to Trash
   */
  async deleteMessage(req, res) {
    try {
      const { uid } = req.params;
      const { accountId, folder = 'INBOX' } = req.query;

      const account = await this._findAccount(req, accountId);
      if (!account) {
        return res.status(404).json({ success: false, error: 'No connected email account found.' });
      }

      await gmailInboxService.deleteMessage(account, parseInt(uid), folder);

      return res.json({ success: true, message: 'Email moved to trash.' });
    } catch (err) {
      console.error('[GMAIL INBOX] deleteMessage error:', err.message);
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  /**
   * POST /api/emails/inbox/send
   * Send email (compose, reply, or forward)
   */
  async sendEmail(req, res) {
    try {
      const {
        accountId,
        to,
        cc,
        bcc,
        subject,
        text,
        html,
        attachments,
        inReplyTo,
        references
      } = req.body;

      if (!to || !subject) {
        return res.status(400).json({ success: false, error: 'Recipient (to) and Subject are required.' });
      }

      const account = await this._findAccount(req, accountId);
      if (!account) {
        return res.status(404).json({ success: false, error: 'No connected email account found.' });
      }

      const result = await gmailInboxService.sendEmail(account, {
        to,
        cc,
        bcc,
        subject,
        text,
        html,
        attachments,
        inReplyTo,
        references
      });

      return res.json({
        success: true,
        message: 'Email sent successfully!',
        data: result
      });
    } catch (err) {
      console.error('[GMAIL INBOX] sendEmail error:', err.message);
      return res.status(500).json({ success: false, error: err.message || 'Failed to send email.' });
    }
  }

  /**
   * GET /api/emails/inbox/unread-count
   * Get unread count for a connected account
   */
  async getUnreadCount(req, res) {
    try {
      const { accountId } = req.query;
      const account = await this._findAccount(req, accountId);
      if (!account) {
        return res.json({ success: true, count: 0 });
      }

      const count = await gmailInboxService.getUnreadCount(account);
      return res.json({ success: true, count });
    } catch (err) {
      console.error('[GMAIL INBOX] getUnreadCount error:', err.message);
      return res.json({ success: true, count: 0 });
    }
  }

  /**
   * GET /api/emails/inbox/accounts
   * List connected accounts (for account switcher in Gmail UI)
   */
  async listAccounts(req, res) {
    try {
      const userIds = Array.from(new Set([req.userId, req.workspaceId, req.user?._id].filter(Boolean)));
      const accounts = await EmailAccount.find({ userId: { $in: userIds } })
        .select('-encryptedPassword')
        .sort({ createdAt: -1 });

      return res.json({ success: true, data: accounts });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }
}

module.exports = new GmailInboxController();
