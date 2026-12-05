const express = require('express');
const router = express.Router();
const bulkSenderController = require('../controllers/bulkSender.controller');
const { authenticateToken } = require('../middleware/auth.middleware');
const upload = require('../middleware/upload.middleware');

router.post('/upload', authenticateToken, upload.single('file'), bulkSenderController.uploadCampaignMedia);
router.post('/migrate-images', authenticateToken, bulkSenderController.migrateLegacyImages);
router.post('/', authenticateToken, bulkSenderController.createCampaign);
router.get('/', authenticateToken, bulkSenderController.getCampaigns);
router.get('/:id', authenticateToken, bulkSenderController.getCampaignById);
router.get('/:id/logs', authenticateToken, bulkSenderController.getCampaignLogs);
router.post('/:id/retry', authenticateToken, bulkSenderController.retryCampaign);
router.get('/:id/report', authenticateToken, bulkSenderController.downloadReport);
router.delete('/:id', authenticateToken, bulkSenderController.deleteCampaign);

module.exports = router;
