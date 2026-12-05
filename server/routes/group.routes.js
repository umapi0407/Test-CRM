const express = require('express');
const router = express.Router();
const groupController = require('../controllers/group.controller');
const { authenticateToken } = require('../middleware/auth.middleware');
const requireGroupAccess = require('../middleware/groupAuth.middleware');
const upload = require('../middleware/upload.middleware');

// All WhatsApp Groups routes require valid JWT and explicit admin feature flag activation
router.use(authenticateToken, requireGroupAccess);

// Group CRUD & Management
router.post('/', groupController.createGroup.bind(groupController));
router.get('/', groupController.getGroups.bind(groupController));
router.get('/:groupId', groupController.getGroupById.bind(groupController));
router.delete('/:groupId', groupController.deleteGroup.bind(groupController));

// Settings (Subject, Description, Profile Picture)
router.post('/:groupId/settings', upload.single('file'), groupController.updateSettings.bind(groupController));

// Invite Links
router.get('/:groupId/invite-link', groupController.getInviteLink.bind(groupController));
router.post('/:groupId/invite-link/reset', groupController.resetInviteLink.bind(groupController));

// Join Requests
router.get('/:groupId/join-requests', groupController.getJoinRequests.bind(groupController));
router.post('/:groupId/join-requests/approve', groupController.approveJoinRequests.bind(groupController));
router.post('/:groupId/join-requests/reject', groupController.rejectJoinRequests.bind(groupController));

// Participant Management
router.delete('/:groupId/participants', groupController.removeParticipants.bind(groupController));

// Group Messaging
router.post('/:groupId/messages', groupController.sendMessage.bind(groupController));
router.get('/:groupId/messages', groupController.getMessages.bind(groupController));
router.put('/:groupId/messages/read', groupController.markAsRead.bind(groupController));

// Group Invite Templates
router.post('/:groupId/invite-template', groupController.sendInviteTemplate.bind(groupController));

module.exports = router;
