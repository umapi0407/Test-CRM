const { EmailAccount, EmailWorkflow, EmailProcessed } = require('../models');
const { decrypt } = require('../utils/cryptoHelper');
const emailWorkflowEngine = require('../services/emailWorkflowEngine');
const imapSimple = require('imap-simple');
const { simpleParser } = require('mailparser');

class EmailPollerWorker {
  constructor() {
    this.intervalId = null;
    this.isPolling = false;
    this.io = null;
  }

  start(io = null) {
    if (this.intervalId) return;
    this.io = io;
    console.log('[EMAIL POLLER] Starting Email Agent IMAP Background Poller (every 30s)...');
    
    // Initial check after 5s
    setTimeout(() => this.pollAllAccounts().catch(e => console.error('[EMAIL POLLER] Error:', e.message)), 5000);

    // Poll every 30 seconds
    this.intervalId = setInterval(() => {
      this.pollAllAccounts().catch(e => console.error('[EMAIL POLLER] Interval Error:', e.message));
    }, 30000);
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  async pollAllAccounts() {
    if (this.isPolling) return;
    this.isPolling = true;

    try {
      // Find connected email accounts that have active email workflows
      const accounts = await EmailAccount.find({ status: 'CONNECTED' });
      for (const account of accounts) {
        try {
          await this.pollAccount(account);
        } catch (err) {
          console.error(`[EMAIL POLLER] Error polling account ${account.email}:`, err.message);
          account.errorMessage = err.message;
          await account.save().catch(() => {});
        }
      }
    } catch (err) {
      console.error('[EMAIL POLLER] Global polling error:', err.message);
    } finally {
      this.isPolling = false;
    }
  }

  async pollAccount(account) {
    const rawPassword = decrypt(account.encryptedPassword);
    const username = account.username || account.email;

    const imapConfig = {
      imap: {
        user: username,
        password: rawPassword,
        host: account.imapHost || 'imap.gmail.com',
        port: parseInt(account.imapPort) || 993,
        tls: account.imapSecure !== false,
        tlsOptions: { rejectUnauthorized: false },
        authTimeout: 10000
      }
    };

    let connection;
    try {
      connection = await imapSimple.connect(imapConfig);
      if (connection) {
        connection.on('error', (err) => {
          console.warn(`[EMAIL POLLER IMAP Error] Suppressed socket disconnect error for ${account.email}: ${err.message}`);
        });
        if (connection.imap) {
          connection.imap.on('error', (err) => {
            console.warn(`[EMAIL POLLER IMAP Socket Error] Suppressed socket disconnect error for ${account.email}: ${err.message}`);
          });
        }
      }
      await connection.openBox('INBOX');

      // Fetch UNSEEN / recent messages from last 2 days
      const searchCriteria = ['UNSEEN'];
      const fetchOptions = {
        bodies: ['HEADER', 'TEXT', ''],
        markSeen: true,
        struct: true
      };

      const messages = await connection.search(searchCriteria, fetchOptions);

      if (messages && messages.length > 0) {
        console.log(`[EMAIL POLLER] Found ${messages.length} new unread email(s) for ${account.email}`);

        for (const item of messages) {
          try {
            const allBodyParts = item.parts.find(p => p.which === '');
            const rawBody = allBodyParts ? allBodyParts.body : '';
            const parsed = await simpleParser(rawBody);

            const messageId = parsed.messageId || `${item.attributes.uid}_${Date.now()}`;

            // Deduplication Check in MongoDB
            const isAlreadyProcessed = await EmailProcessed.exists({
              emailAccountId: account._id,
              emailMessageId: messageId
            });

            if (isAlreadyProcessed) {
              continue;
            }

            // Record deduplication entry
            await EmailProcessed.create({
              userId: account.userId,
              emailAccountId: account._id,
              emailMessageId: messageId,
              processedAt: new Date()
            });

            const emailData = {
              messageId,
              senderName: parsed.from?.value?.[0]?.name || parsed.from?.text || 'Unknown Sender',
              senderEmail: parsed.from?.value?.[0]?.address || parsed.from?.text || '',
              subject: parsed.subject || '(No Subject)',
              body: parsed.text || parsed.html || '',
              receivedAt: parsed.date ? new Date(parsed.date) : new Date()
            };

            // Find Active Workflows for this user and email account
            const activeWorkflows = await EmailWorkflow.find({
              userId: account.userId,
              isActive: true,
              $or: [
                { emailAccountId: account._id },
                { emailAccountId: null },
                { emailAccountId: { $exists: false } }
              ]
            });

            console.log(`[EMAIL POLLER] Found ${activeWorkflows.length} active workflow(s) to execute for email "${emailData.subject}"`);

            for (const wf of activeWorkflows) {
              await emailWorkflowEngine.executeWorkflow(wf, emailData, this.io);
            }

          } catch (msgErr) {
            console.error('[EMAIL POLLER] Error processing individual email:', msgErr.message);
          }
        }
      }

      account.lastSyncedAt = new Date();
      account.errorMessage = '';
      await account.save().catch(() => {});

    } catch (pollErr) {
      console.error(`[EMAIL POLLER] Error polling account ${account.email}:`, pollErr.message);
      account.errorMessage = pollErr.message;
      account.status = 'ERROR';
      await account.save().catch(() => {});
    } finally {
      if (connection) {
        try {
          await connection.end();
        } catch (e) {}
      }
    }
  }
}

module.exports = new EmailPollerWorker();
