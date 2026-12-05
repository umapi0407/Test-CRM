const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middleware/auth.middleware');
const teamCallController = require('../controllers/teamCall.controller');

// Middleware to enforce teamManagement feature flag
const checkTeamManagementEnabled = (req, res, next) => {
  if (req.featuresEnabled && req.featuresEnabled.teamManagement === false) {
    return res.status(403).json({ error: 'Team Management feature is disabled for this account.' });
  }
  next();
};

router.use(authenticateToken);
router.use(checkTeamManagementEnabled);

// Team Call Endpoints
router.post('/start', (req, res) => teamCallController.startCall(req, res));
router.post('/:id/accept', (req, res) => teamCallController.acceptCall(req, res));
router.post('/:id/reject', (req, res) => teamCallController.rejectCall(req, res));
router.post('/:id/end', (req, res) => teamCallController.endCall(req, res));
router.post('/signal', (req, res) => teamCallController.relaySignal(req, res));
router.get('/history/:conversationId', (req, res) => teamCallController.getCallHistory(req, res));
router.get('/conversation/:conversationId/active', (req, res) => teamCallController.getActiveCallForConversation(req, res));
router.get('/workspace/active', (req, res) => teamCallController.getWorkspaceActiveCalls(req, res));
router.get('/active', (req, res) => teamCallController.getActiveCall(req, res));
router.post('/leave-all', (req, res) => teamCallController.leaveAllCalls(req, res));

module.exports = router;
