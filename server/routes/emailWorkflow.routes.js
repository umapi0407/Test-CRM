const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middleware/auth.middleware');
const emailAccountController = require('../controllers/emailAccount.controller');
const emailWorkflowController = require('../controllers/emailWorkflow.controller');
const gmailInboxController = require('../controllers/gmailInbox.controller');

// --- Connected Email Accounts Routes ---
router.get('/accounts', authenticateToken, (req, res) => emailAccountController.getAccounts(req, res));
router.post('/accounts', authenticateToken, (req, res) => emailAccountController.addAccount(req, res));
router.post('/accounts/test', authenticateToken, (req, res) => emailAccountController.testAccountEndpoint(req, res));
router.delete('/accounts/:id', authenticateToken, (req, res) => emailAccountController.deleteAccount(req, res));

// --- Email Agent Workflows Routes ---
router.get('/workflows', authenticateToken, (req, res) => emailWorkflowController.getWorkflows(req, res));
router.post('/workflows', authenticateToken, (req, res) => emailWorkflowController.createWorkflow(req, res));
router.put('/workflows/:id', authenticateToken, (req, res) => emailWorkflowController.updateWorkflow(req, res));
router.post('/workflows/:id/duplicate', authenticateToken, (req, res) => emailWorkflowController.duplicateWorkflow(req, res));
router.post('/workflows/:id/toggle', authenticateToken, (req, res) => emailWorkflowController.toggleWorkflowActive(req, res));
router.delete('/workflows/:id', authenticateToken, (req, res) => emailWorkflowController.deleteWorkflow(req, res));
router.get('/logs', authenticateToken, (req, res) => emailWorkflowController.getWorkflowLogs(req, res));

// --- Gmail Inbox Routes ---
router.get('/inbox/messages', authenticateToken, (req, res) => gmailInboxController.listMessages(req, res));
router.get('/inbox/messages/:uid', authenticateToken, (req, res) => gmailInboxController.getMessage(req, res));
router.patch('/inbox/messages/:uid', authenticateToken, (req, res) => gmailInboxController.updateMessage(req, res));
router.delete('/inbox/messages/:uid', authenticateToken, (req, res) => gmailInboxController.deleteMessage(req, res));
router.post('/inbox/send', authenticateToken, (req, res) => gmailInboxController.sendEmail(req, res));
router.get('/inbox/unread-count', authenticateToken, (req, res) => gmailInboxController.getUnreadCount(req, res));
router.get('/inbox/accounts', authenticateToken, (req, res) => gmailInboxController.listAccounts(req, res));

module.exports = router;

