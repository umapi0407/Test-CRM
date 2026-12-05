const express = require('express');
const router = express.Router();
const businessProfileController = require('../controllers/businessProfile.controller');
const { authenticateToken } = require('../middleware/auth.middleware');
const upload = require('../middleware/upload.middleware');

// Fetch business profile details
router.get('/', authenticateToken, businessProfileController.getProfile);

// Update business profile text fields
router.post('/', authenticateToken, businessProfileController.updateProfile);

// Upload and set business profile picture
router.post('/photo', authenticateToken, upload.single('file'), businessProfileController.uploadPhoto);

module.exports = router;
