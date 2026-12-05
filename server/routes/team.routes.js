const express = require('express');
const router = express.Router();
const teamController = require('../controllers/team.controller');
const { authenticateToken } = require('../middleware/auth.middleware');

router.get('/', authenticateToken, teamController.listTeamMembers);
router.get('/voice-assistant', authenticateToken, (req, res) => teamController.getVoiceAssistantConfig(req, res));
router.put('/voice-assistant', authenticateToken, (req, res) => teamController.updateVoiceAssistantConfig(req, res));
router.post('/', authenticateToken, teamController.addTeamMember);
router.put('/:id', authenticateToken, teamController.updateTeamMember);
router.delete('/:id', authenticateToken, teamController.deleteTeamMember);

module.exports = router;
