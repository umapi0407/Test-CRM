const express = require('express');
const router = express.Router();
const controller = require('../controllers/externalMessage.controller');
const upload = require('../middleware/upload.middleware');

router.post('/messages', upload.single('file'), controller.receiveMessage);

module.exports = router;
