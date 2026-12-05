const express = require('express');
const router = express.Router();
const partnerController = require('../controllers/partner.controller');
const { authenticatePartner } = require('../middleware/partnerAuth.middleware');

// Partner Server-to-Server Provisioning API
router.post('/provision', authenticatePartner('provision:create'), partnerController.provision);

// Browser Onboarding Flow APIs
router.get('/onboard/info', partnerController.getOnboardInfo);
router.post('/onboard/complete', partnerController.completeOnboard);

module.exports = router;
