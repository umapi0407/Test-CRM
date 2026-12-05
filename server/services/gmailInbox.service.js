/**
 * Gmail Inbox Service
 * Uses IMAP (nodemailer/imap-simple) to fetch, search, send and manage emails
 * for any connected EmailAccount (IMAP/SMTP or Gmail via App Password).
 */
const imapSimple = require('imap-simple');
const { simpleParser } = require('mailparser');
const nodemailer = require('nodemailer');
const { decrypt } = require('../utils/cryptoHelper');
const { EmailAccount } = require('../models');
const cacheService = require('./cache.service');
const redisService = require('./redis.service');

class GmailInboxService {
  /**
   * Helper: Invalidate cached email lists and details for an account
   */
  async invalidateAccountCache(accountId) {
    try {
      await redisService.delPattern(`*gmail*${accountId}*`);
    } catch (e) { }
  }

  /**
   * Build IMAP connection config from an EmailAccount document
   */
  _buildImapConfig(account, rawPassword) {
    return {
      imap: {
        user: account.username || account.email,
        password: rawPassword,
        host: account.imapHost || 'imap.gmail.com',
        port: parseInt(account.imapPort) || 993,
        tls: account.imapSecure !== false,
        tlsOptions: { rejectUnauthorized: false },
        authTimeout: 15000,
        connTimeout: 15000
      }
    };
  }

  async _connectImap(account, rawPassword) {
    const imapConfig = this._buildImapConfig(account, rawPassword);
    const connection = await imapSimple.connect(imapConfig);
    if (connection) {
      connection.on('error', (err) => {
        console.warn(`[GMAIL INBOX IMAP Error] Suppressed socket error for ${account.email}: ${err.message}`);
      });
      if (connection.imap) {
        connection.imap.on('error', (err) => {
          console.warn(`[GMAIL INBOX IMAP Socket Error] Suppressed socket error for ${account.email}: ${err.message}`);
        });
      }
    }
    return connection;
  }

  /**
   * Build SMTP transporter from EmailAccount document
   */
  _buildSmtpTransporter(account, rawPassword) {
    return nodemailer.createTransport({
      host: account.smtpHost || 'smtp.gmail.com',
      port: parseInt(account.smtpPort) || 465,
      secure: account.smtpSecure !== false,
      auth: {
        user: account.username || account.email,
        pass: rawPassword
      },
      tls: { rejectUnauthorized: false }
    });
  }

  /**
   * Map IMAP parsed message to a clean email object (full detail view)
   */
  _parseToEmailObj(parsed, uid, folder = 'INBOX') {
    return {
      uid,
      messageId: parsed.messageId || `${uid}_${Date.now()}`,
      threadId: parsed.inReplyTo || parsed.messageId || null,
      fromName: parsed.from?.value?.[0]?.name || '',
      fromEmail: parsed.from?.value?.[0]?.address || parsed.from?.text || '',
      to: (parsed.to?.value || []).map(a => `${a.name || ''} <${a.address}>`).join(', ') || '',
      cc: (parsed.cc?.value || []).map(a => a.address).join(', ') || '',
      bcc: (parsed.bcc?.value || []).map(a => a.address).join(', ') || '',
      subject: parsed.subject || '(No Subject)',
      snippet: parsed.text ? parsed.text.slice(0, 180) : (parsed.html ? parsed.html.replace(/<[^>]*>/g, '').slice(0, 180) : parsed.subject || ''),
      bodyText: parsed.text || '',
      bodyHtml: parsed.html || '',
      isRead: false,
      isStarred: false,
      hasAttachments: (parsed.attachments || []).length > 0,
      attachments: (parsed.attachments || []).map(att => ({
        filename: att.filename || 'attachment',
        mimeType: att.contentType || 'application/octet-stream',
        size: att.size || 0,
        content: att.content ? att.content.toString('base64') : null
      })),
      receivedAt: parsed.date ? new Date(parsed.date) : new Date(),
      folder,
      inReplyTo: parsed.inReplyTo || null,
      references: parsed.references || null
    };
  }

  /**
   * Fetch messages by sequence number range using node-imap directly.
   * Ensures all body streams finish accumulating before resolving each item.
   */
  _fetchBySeqRange(connection, seqRange, bodyParts) {
    return new Promise((resolve, reject) => {
      const results = [];
      let pending = 0;
      let fetchDone = false;

      const tryDone = () => {
        if (fetchDone && pending === 0) resolve(results);
      };

      try {
        const f = connection.imap.seq.fetch(seqRange, { bodies: bodyParts, struct: false });

        f.on('message', (msg) => {
          pending++;
          const item = { attributes: { flags: [], uid: 0 }, parts: [] };
          const bodyPromises = [];

          msg.on('attributes', (attrs) => {
            item.attributes.uid = attrs.uid || 0;
            item.attributes.flags = attrs.flags || [];
            item.attributes.seqno = attrs.seqno || 0;
          });

          msg.on('body', (stream, info) => {
            const bp = new Promise((resBody) => {
              const chunks = [];
              stream.on('data', chunk => {
                chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
              });
              stream.on('end', () => {
                item.parts.push({ which: info.which, body: Buffer.concat(chunks).toString('utf8') });
                resBody();
              });
              stream.on('error', () => resBody());
            });
            bodyPromises.push(bp);
          });

          msg.once('end', () => {
            Promise.all(bodyPromises).then(() => {
              results.push(item);
              pending--;
              tryDone();
            }).catch(() => {
              results.push(item);
              pending--;
              tryDone();
            });
          });
        });

        f.once('error', (err) => reject(err));
        f.once('end', () => { fetchDone = true; tryDone(); });
      } catch (e) {
        reject(e);
      }
    });
  }

  /**
   * List emails from a specific folder with fast sequence-number paging & Redis caching.
   * Uses seq.fetch() which reliably loads exactly `limit` emails per page.
   */
  async listMessages(account, { folder = 'INBOX', limit = 5, page = 1, searchQuery = '' } = {}) {
    const cacheKey = `crm:v1:gmail:list:${account._id}:${folder.toUpperCase()}:${page}:${limit}:${encodeURIComponent(searchQuery || '')}`;

    const cacheResult = await cacheService.getOrSet(cacheKey, async () => {
      const rawPassword = decrypt(account.encryptedPassword);
      let connection;
      try {
        connection = await this._connectImap(account, rawPassword);

        const folderMap = {
          'INBOX': 'INBOX',
          'SENT': '[Gmail]/Sent Mail',
          'DRAFTS': '[Gmail]/Drafts',
          'TRASH': '[Gmail]/Trash',
          'STARRED': '[Gmail]/Starred',
          'SPAM': '[Gmail]/Spam'
        };

        const imapFolder = folderMap[folder.toUpperCase()] || folder;
        let box;
        try {
          box = await connection.openBox(imapFolder);
        } catch (e) {
          try {
            box = await connection.openBox(folder);
          } catch (e2) {
            return { messages: [], total: 0, unreadCount: 0 };
          }
        }

        const total = (box && box.messages && box.messages.total) || 0;
        if (total === 0) return { messages: [], total: 0, unreadCount: 0 };

        // --- Search mode ---
        if (searchQuery) {
          const q = searchQuery.trim();
          let searchCriteria = ['ALL'];
          if (q.startsWith('from:')) searchCriteria = [['FROM', q.slice(5).trim()]];
          else if (q.startsWith('subject:')) searchCriteria = [['SUBJECT', q.slice(8).trim()]];
          else if (q.startsWith('is:unread')) searchCriteria = ['UNSEEN'];
          else if (q.startsWith('is:starred')) searchCriteria = ['FLAGGED'];
          else if (q.startsWith('to:')) searchCriteria = [['TO', q.slice(3).trim()]];
          else searchCriteria = [['OR', ['OR', ['FROM', q], ['SUBJECT', q]], ['BODY', q]]];

          const [allUids, unseenUids] = await Promise.all([
            connection.search(searchCriteria, { bodies: [] }).catch(() => []),
            connection.search(['UNSEEN'], { bodies: [] }).catch(() => [])
          ]);

          const searchTotal = allUids.length;
          const unreadCount = unseenUids.length;

          // Sort seq-nums descending (most recent first)
          const sortedSeqNos = allUids.map(m => m.attributes.seqno || m.seqno || 0).filter(Boolean).sort((a, b) => b - a);
          const startIdx = (page - 1) * limit;
          const pageSeqNos = sortedSeqNos.slice(startIdx, startIdx + limit);

          if (pageSeqNos.length === 0) return { messages: [], total: searchTotal, unreadCount };

          const seqRange = pageSeqNos.join(',');
          const headerItems = await this._fetchBySeqRange(connection, seqRange, ['HEADER']);

          const messages = await this._parseHeaderItems(headerItems, folder);
          return { messages, total: searchTotal, unreadCount };
        }

        // --- Fast path: sequence number paging (no search needed) ---
        // Most recent emails have the HIGHEST sequence numbers.
        const seqEnd = total - (page - 1) * limit;
        const seqStart = Math.max(1, seqEnd - limit + 1);

        if (seqEnd < 1) return { messages: [], total, unreadCount: 0 };

        const seqRange = `${seqStart}:${seqEnd}`;

        // Fetch headers + unread count in parallel
        const [headerItems, unseenUids] = await Promise.all([
          this._fetchBySeqRange(connection, seqRange, ['HEADER']),
          connection.search(['UNSEEN'], { bodies: [] }).catch(() => [])
        ]);

        const unreadCount = unseenUids.length;
        const messages = await this._parseHeaderItems(headerItems, folder);

        // Sort descending by date (most recent first)
        messages.sort((a, b) => new Date(b.receivedAt) - new Date(a.receivedAt));

        return { messages, total, unreadCount };
      } finally {
        if (connection) {
          try { await connection.end(); } catch (e) { }
        }
      }
    }, 90); // Cache for 90 seconds

    return cacheResult.data || { messages: [], total: 0, unreadCount: 0 };
  }

  /**
   * Parse an array of raw IMAP fetch items (from _fetchBySeqRange) into email objects
   */
  async _parseHeaderItems(items, folder) {
    const messages = [];
    for (const item of items) {
      try {
        const headerPart = item.parts.find(p => p.which === 'HEADER');
        const rawHeader = headerPart ? headerPart.body : '';
        if (!rawHeader) continue;
        const parsed = await simpleParser(rawHeader);
        const flags = item.attributes.flags || [];
        const uid = item.attributes.uid || item.attributes.seqno || 0;
        const emailObj = this._parseToEmailObj(parsed, uid, folder);
        emailObj.isRead = flags.includes('\\Seen');
        emailObj.isStarred = flags.includes('\\Flagged');
        messages.push(emailObj);
      } catch (e) {
        console.error('[GMAIL SERVICE] Error parsing header item:', e.message);
      }
    }
    return messages;
  }

  /**
   * Get single email by UID and mark as read with Redis Caching
   */
  async getMessage(account, uid, { folder = 'INBOX', markRead = true } = {}) {
    const cacheKey = `crm:v1:gmail:msg:${account._id}:${uid}:${folder.toUpperCase()}`;

    const cacheResult = await cacheService.getOrSet(cacheKey, async () => {
      const rawPassword = decrypt(account.encryptedPassword);
      const imapConfig = this._buildImapConfig(account, rawPassword);

      let connection;
      try {
        connection = await imapSimple.connect(imapConfig);

        const folderMap = {
          'INBOX': 'INBOX',
          'SENT': '[Gmail]/Sent Mail',
          'DRAFTS': '[Gmail]/Drafts',
          'TRASH': '[Gmail]/Trash',
          'STARRED': '[Gmail]/Starred'
        };
        const imapFolder = folderMap[folder.toUpperCase()] || folder;

        try {
          await connection.openBox(imapFolder);
        } catch (e) {
          await connection.openBox(folder);
        }

        const messages = await connection.search(
          [['UID', String(uid)]],
          { bodies: ['HEADER', 'TEXT', ''], struct: true, markSeen: markRead }
        );

        if (!messages || messages.length === 0) {
          return null;
        }

        const item = messages[0];
        const allPart = item.parts.find(p => p.which === '');
        const rawBody = allPart ? allPart.body : '';
        const parsed = await simpleParser(rawBody);
        const flags = item.attributes.flags || [];

        const emailObj = this._parseToEmailObj(parsed, uid, folder);
        emailObj.isRead = markRead || flags.includes('\\Seen');
        emailObj.isStarred = flags.includes('\\Flagged');

        return emailObj;
      } finally {
        if (connection) {
          try { await connection.end(); } catch (e) { }
        }
      }
    }, 300); // Cache email detail for 5 minutes

    if (markRead && account._id) {
      this.invalidateAccountCache(account._id);
    }

    return cacheResult.data || null;
  }

  /**
   * Mark email as read/unread
   */
  async markRead(account, uid, isRead, folder = 'INBOX') {
    const rawPassword = decrypt(account.encryptedPassword);
    const imapConfig = this._buildImapConfig(account, rawPassword);

    let connection;
    try {
      connection = await imapSimple.connect(imapConfig);
      const folderMap = {
        'INBOX': 'INBOX',
        'SENT': '[Gmail]/Sent Mail',
        'TRASH': '[Gmail]/Trash'
      };
      try {
        await connection.openBox(folderMap[folder.toUpperCase()] || folder);
      } catch (e) {
        await connection.openBox(folder);
      }

      if (isRead) {
        await connection.addFlags([uid], '\\Seen');
      } else {
        await connection.delFlags([uid], '\\Seen');
      }
      this.invalidateAccountCache(account._id);
      return true;
    } finally {
      if (connection) {
        try { await connection.end(); } catch (e) { }
      }
    }
  }

  /**
   * Star/unstar email
   */
  async markStarred(account, uid, isStarred, folder = 'INBOX') {
    const rawPassword = decrypt(account.encryptedPassword);
    const imapConfig = this._buildImapConfig(account, rawPassword);

    let connection;
    try {
      connection = await imapSimple.connect(imapConfig);
      const folderMap = {
        'INBOX': 'INBOX',
        'SENT': '[Gmail]/Sent Mail',
        'TRASH': '[Gmail]/Trash'
      };
      try {
        await connection.openBox(folderMap[folder.toUpperCase()] || folder);
      } catch (e) {
        await connection.openBox(folder);
      }

      if (isStarred) {
        await connection.addFlags([uid], '\\Flagged');
      } else {
        await connection.delFlags([uid], '\\Flagged');
      }
      this.invalidateAccountCache(account._id);
      return true;
    } finally {
      if (connection) {
        try { await connection.end(); } catch (e) { }
      }
    }
  }

  /**
   * Move email to Trash
   */
  async deleteMessage(account, uid, folder = 'INBOX') {
    const rawPassword = decrypt(account.encryptedPassword);
    const imapConfig = this._buildImapConfig(account, rawPassword);

    let connection;
    try {
      connection = await imapSimple.connect(imapConfig);
      const folderMap = {
        'INBOX': 'INBOX',
        'SENT': '[Gmail]/Sent Mail',
        'STARRED': '[Gmail]/Starred'
      };
      try {
        await connection.openBox(folderMap[folder.toUpperCase()] || folder);
      } catch (e) {
        await connection.openBox(folder);
      }

      try {
        await connection.moveMessage([uid], '[Gmail]/Trash');
      } catch (e) {
        await connection.addFlags([uid], '\\Deleted');
        await connection.imap.expunge();
      }
      this.invalidateAccountCache(account._id);
      return true;
    } finally {
      if (connection) {
        try { await connection.end(); } catch (e) { }
      }
    }
  }

  /**
   * Send email (compose, reply, forward)
   * Preserves thread via In-Reply-To and References headers
   */
  async sendEmail(account, {
    to,
    cc = '',
    bcc = '',
    subject,
    text,
    html,
    attachments = [],
    inReplyTo = null,
    references = null,
    messageId = null
  }) {
    const rawPassword = decrypt(account.encryptedPassword);
    const transporter = this._buildSmtpTransporter(account, rawPassword);

    const mailOptions = {
      from: `${account.accountName} <${account.email}>`,
      to,
      cc: cc || undefined,
      bcc: bcc || undefined,
      subject,
      text: text || '',
      html: html || text || ''
    };

    if (inReplyTo) {
      mailOptions.inReplyTo = inReplyTo;
    }
    if (references) {
      mailOptions.references = Array.isArray(references)
        ? references.join(' ')
        : references;
    }

    if (attachments && attachments.length > 0) {
      mailOptions.attachments = attachments.map(att => ({
        filename: att.filename || 'attachment',
        content: att.content ? Buffer.from(att.content, 'base64') : undefined,
        contentType: att.mimeType
      })).filter(a => a.content);
    }

    const info = await transporter.sendMail(mailOptions);
    this.invalidateAccountCache(account._id);
    return {
      messageId: info.messageId,
      accepted: info.accepted || [],
      rejected: info.rejected || []
    };
  }

  /**
   * Get unread count for inbox only
   */
  async getUnreadCount(account) {
    const rawPassword = decrypt(account.encryptedPassword);
    const imapConfig = this._buildImapConfig(account, rawPassword);
    let connection;
    try {
      connection = await imapSimple.connect(imapConfig);
      await connection.openBox('INBOX');
      const unseen = await connection.search(['UNSEEN'], { bodies: [] });
      return unseen.length;
    } catch (e) {
      return 0;
    } finally {
      if (connection) {
        try { await connection.end(); } catch (e) { }
      }
    }
  }
}

module.exports = new GmailInboxService();
