const express = require('express');
const router = Router = express.Router();
const templateController = require('../controllers/template.controller');
const templateInsightsController = require('../controllers/templateInsights.controller');
const { authenticateToken } = require('../middleware/auth.middleware');

router.get('/predefined', authenticateToken, templateController.getPredefinedTemplates);
router.get('/', authenticateToken, templateController.getTemplates);
router.post('/', authenticateToken, templateController.createTemplate);
router.post('/sync', authenticateToken, templateController.syncTemplates);
router.get('/:id/insights', authenticateToken, templateInsightsController.getInsights);
router.post('/:id/insights/refresh', authenticateToken, templateInsightsController.refreshInsights);
router.put('/:id', authenticateToken, templateController.updateTemplate);
router.delete('/:id', authenticateToken, templateController.deleteTemplate);

module.exports = router;

