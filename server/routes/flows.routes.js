const express = require('express');
const router = express.Router();
const flowsController = require('../controllers/flows.controller');
const { authenticateToken } = require('../middleware/auth.middleware');

const upload = require('../middleware/upload.middleware');

// Workflows CRUD
router.get('/workflows', authenticateToken, flowsController.getWorkflows);
router.post('/workflows', authenticateToken, flowsController.createWorkflow);
router.put('/workflows/:id', authenticateToken, flowsController.updateWorkflow);
router.delete('/workflows/:id', authenticateToken, flowsController.deleteWorkflow);
router.post('/workflows/:id/toggle', authenticateToken, flowsController.toggleWorkflowActive);

// Workflow Media Header Upload & Import
router.post('/upload-media', authenticateToken, upload.single('file'), flowsController.uploadWorkflowMedia);
router.post('/import-media', authenticateToken, flowsController.importWorkflowMediaUrl);

// Flows Settings
router.get('/settings', authenticateToken, flowsController.getFlowSettings);
router.post('/settings', authenticateToken, flowsController.saveFlowSettings);

// Google Sheets Helpers
router.get('/sheets/meta/:spreadsheetId', authenticateToken, flowsController.getSpreadsheetMeta);
router.get('/sheets/columns/:spreadsheetId/:sheetName', authenticateToken, flowsController.getSpreadsheetColumns);
router.get('/sheets/data/:spreadsheetId/:sheetName', authenticateToken, flowsController.getSpreadsheetData);

// Phone Call Dialer Redirect Helper
router.get('/dialer', flowsController.handlePhoneDialerRedirect);

// HTTP & MongoDB Test Helpers
router.post('/http-test', authenticateToken, flowsController.testHttpRequest);
router.post('/mongodb/test-connection', authenticateToken, flowsController.testMongoDbConnection);

// Native WhatsApp Flows (Interactive Forms)
router.get('/native', authenticateToken, flowsController.getWhatsAppFlows);
router.get('/native/:id', authenticateToken, flowsController.getWhatsAppFlowById);
router.post('/native', authenticateToken, flowsController.createWhatsAppFlow);
router.put('/native/:id', authenticateToken, flowsController.updateWhatsAppFlow);
router.delete('/native/:id', authenticateToken, flowsController.deleteWhatsAppFlow);
router.post('/native/:id/publish', authenticateToken, flowsController.publishWhatsAppFlow);
router.post('/native/:id/unpublish', authenticateToken, flowsController.unpublishWhatsAppFlow);
router.post('/native/:id/toggle-status', authenticateToken, flowsController.toggleWhatsAppFlowStatus);
router.post('/native/:id/send', authenticateToken, flowsController.sendWhatsAppFlowToContact);
router.get('/native/:id/submissions', authenticateToken, flowsController.getWhatsAppFlowSubmissions);

module.exports = router;

