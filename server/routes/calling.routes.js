const express = require('express');
const router = express.Router();
const callingController = require('../controllers/calling.controller');
const { authenticateToken } = require('../middleware/auth.middleware');

router.use(authenticateToken);

router.get('/settings', callingController.getSettings);
router.post('/settings', callingController.updateSettings);
router.post('/sync', callingController.syncSettings);
router.post('/voicemail-announcement', callingController.uploadVoicemailAnnouncement);
router.get('/calls', callingController.getCalls);
router.get('/analytics', callingController.getAnalytics);
router.post('/permission/request', callingController.requestCallPermission);
router.get('/permission/status', callingController.getCallPermissionStatus);
router.get('/permission/window', callingController.checkCustomerServiceWindow);
router.post('/initiate', callingController.initiateCall);
router.post('/action', callingController.updateCallAction);

module.exports = router;
