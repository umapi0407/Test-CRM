const express = require('express');
const router = express.Router();
const teamChatController = require('../controllers/teamChat.controller');
const { authenticateToken } = require('../middleware/auth.middleware');
const teamUploadMiddleware = require('../middleware/teamUpload.middleware');

// All routes require JWT authentication
router.use(authenticateToken);

// List eligible team members in workspace
router.get('/eligible-members', teamChatController.getEligibleMembers);

// List user's conversations
router.get('/conversations', teamChatController.getConversations);

// Create or get 1-to-1 direct chat
router.post('/conversations/direct', teamChatController.createDirectConversation);

// Create group chat
router.post('/conversations/group', teamChatController.createGroupConversation);

// Get paginated messages for a conversation
router.get('/conversations/:id/messages', teamChatController.getMessages);

// Send message to conversation
router.post('/conversations/:id/messages', teamChatController.sendMessage);

// Mark conversation as read
router.post('/conversations/:id/read', teamChatController.markAsRead);

// Upload attachment (Restricted 5MB & extensions, 403 Forbidden on invalid upload)
router.post('/upload', teamUploadMiddleware, teamChatController.uploadAttachment);

// Secure attachment proxy stream / download
router.get('/attachments/:messageId', teamChatController.streamAttachment);

// Clear messages in conversation
router.post('/conversations/:id/clear', teamChatController.clearConversation);

// Delete conversation
router.delete('/conversations/:id', teamChatController.deleteConversation);

// Group membership management
router.post('/conversations/:id/members', teamChatController.addMembers);
router.delete('/conversations/:id/members/:targetUserId', teamChatController.removeMember);

module.exports = router;
