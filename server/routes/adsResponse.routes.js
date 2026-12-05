const express = require('express');
const router = express.Router();
const adsResponseController = require('../controllers/adsResponse.controller');
const { authenticateToken } = require('../middleware/auth.middleware');
const requireAdsResponseAccess = require('../middleware/adsResponseAuth.middleware');

// All routes require authenticated user/tenant AND enabled Ads Responses feature flag
router.use(authenticateToken);
router.use(requireAdsResponseAccess);

// Dashboard statistics
router.get('/stats', adsResponseController.getStats);

// Distinct Ads for filters
router.get('/ads', adsResponseController.getDistinctAds);

// Paginated Ads Responses list
router.get('/', adsResponseController.getAdsResponses);

// Single Ads Response details
router.get('/:id', adsResponseController.getAdsResponseById);

// Message history and WhatsApp service window for this response
router.get('/:id/conversation', adsResponseController.getConversation);

// Update response/lead status
router.patch('/:id/status', adsResponseController.updateStatus);

// Assign response to a team member
router.patch('/:id/assign', adsResponseController.assignResponse);

// Mark response as read
router.post('/:id/mark-read', adsResponseController.markAsRead);

module.exports = router;

