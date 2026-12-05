const express = require('express');
const router = express.Router();
const aiController = require('../controllers/ai.controller');
const { authenticateToken } = require('../middleware/auth.middleware');

router.get('/settings', authenticateToken, aiController.getAiSettings);
router.post('/settings', authenticateToken, aiController.saveAiSettings);
router.post('/execute', authenticateToken, aiController.executeAiNode);
router.get('/history', authenticateToken, aiController.getAiHistory);
router.post('/test-send', authenticateToken, aiController.testSendNode);

// Multiple visual AI agents/flows CRUD
router.get('/flows', authenticateToken, aiController.getFlowsList);
router.post('/flows', authenticateToken, aiController.createFlow);
router.get('/flows/:id', authenticateToken, aiController.getFlowDetails);
router.put('/flows/:id', authenticateToken, aiController.updateFlow);
router.delete('/flows/:id', authenticateToken, aiController.deleteFlow);
router.post('/flows/:id/toggle', authenticateToken, aiController.toggleFlowActive);

module.exports = router;
