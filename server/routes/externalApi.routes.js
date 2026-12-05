const express = require('express');
const router = express.Router();
const externalApiController = require('../controllers/externalApi.controller');
const externalMessageRoutes = require('./externalMessage.routes');
const { authenticateToken } = require('../middleware/auth.middleware');

// Public/External incoming message endpoint (/api/external/messages)
router.use('/', externalMessageRoutes);

// Route 1: Dedicated Third-Party Template Endpoint
router.post('/send-template', authenticateToken, externalApiController.sendTemplate);

// Route 2: Get All WhatsApp Templates (with variables, parameters & header document/media details)
router.get('/templates', authenticateToken, externalApiController.getTemplates);

// Route 3: Get Specific WhatsApp Template by ID, Meta TemplateId, or Name
router.get('/templates/:templateId', authenticateToken, externalApiController.getTemplateById);

// Route 4: Dedicated Third-Party Direct Media/Text Endpoint
router.post('/send-media', authenticateToken, externalApiController.sendMedia);

// Route 5: Legacy Backward-Compatible Endpoint
router.post('/send', authenticateToken, externalApiController.legacySend);

module.exports = router;

