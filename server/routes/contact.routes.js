const express = require('express');
const router = express.Router();
const contactController = require('../controllers/contact.controller');
const { authenticateToken } = require('../middleware/auth.middleware');

router.get('/', authenticateToken, contactController.getContacts);
router.get('/custom-field-keys', authenticateToken, contactController.getCustomFieldKeys);
router.get('/verify-whatsapp', authenticateToken, contactController.verifyWhatsAppNumber);
router.post('/', authenticateToken, contactController.createContact);
router.post('/bulk', authenticateToken, contactController.bulkImport);
router.post('/delete-bulk', authenticateToken, contactController.deleteBulkContacts);
router.put('/:id', authenticateToken, contactController.updateContact);
router.delete('/:id', authenticateToken, contactController.deleteContact);

module.exports = router;
