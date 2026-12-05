const { SystemMessage } = require('../models');
const logger = require('../utils/logger');

// GET /api/system-messages (Super Admin - get all system messages)
exports.getSystemMessages = async (req, res) => {
  try {
    const { category } = req.query;
    const filter = {};
    if (category) {
      filter.category = category;
    }
    const messages = await SystemMessage.find(filter).sort({ createdAt: -1 });
    res.json({ success: true, messages });
  } catch (error) {
    logger.error('Error fetching system messages:', error);
    res.status(500).json({ error: 'Failed to fetch system messages' });
  }
};

// GET /api/system-messages/active (Public / Authenticated Users - get active system messages)
exports.getActiveSystemMessages = async (req, res) => {
  try {
    const activeMessages = await SystemMessage.find({ isActive: true }).sort({ createdAt: -1 });
    
    const expiryWarning = activeMessages.find(m => m.category === 'expiry_warning');
    const accessExpired = activeMessages.find(m => m.category === 'access_expired');
    const whatsappPrefills = activeMessages.filter(m => m.category === 'whatsapp_prefill');

    res.json({
      success: true,
      activeMessages: {
        expiry_warning: expiryWarning ? { title: expiryWarning.title, content: expiryWarning.content, phone: expiryWarning.phone || "" } : null,
        access_expired: accessExpired ? { title: accessExpired.title, content: accessExpired.content, phone: accessExpired.phone || "" } : null,
        whatsapp_prefills: whatsappPrefills.map(m => ({ _id: m._id, title: m.title, content: m.content, phone: m.phone || "" }))
      }
    });
  } catch (error) {
    logger.error('Error fetching active system messages:', error);
    res.status(500).json({ error: 'Failed to fetch active system messages' });
  }
};

// POST /api/system-messages (Super Admin - create new system message)
exports.createSystemMessage = async (req, res) => {
  try {
    const { category, title, content, phone, isActive } = req.body;

    if (!category || !title || !content) {
      return res.status(400).json({ error: 'Category, Title, and Content are required.' });
    }

    if (!['expiry_warning', 'access_expired', 'whatsapp_prefill'].includes(category)) {
      return res.status(400).json({ error: 'Invalid category specified.' });
    }

    // If setting as active and category is single-active type (expiry_warning or access_expired), deactivate others
    if (isActive && (category === 'expiry_warning' || category === 'access_expired')) {
      await SystemMessage.updateMany({ category }, { isActive: false });
    }

    const newMessage = new SystemMessage({
      category,
      title,
      content,
      phone: phone || "",
      isActive: !!isActive
    });

    await newMessage.save();
    res.status(201).json({ success: true, message: newMessage });
  } catch (error) {
    logger.error('Error creating system message:', error);
    res.status(500).json({ error: 'Failed to create system message' });
  }
};

// PUT /api/system-messages/:id (Super Admin - edit system message)
exports.updateSystemMessage = async (req, res) => {
  try {
    const { id } = req.params;
    const { category, title, content, phone, isActive } = req.body;

    const message = await SystemMessage.findById(id);
    if (!message) {
      return res.status(404).json({ error: 'System message not found' });
    }

    const targetCategory = category || message.category;
    if (!['expiry_warning', 'access_expired', 'whatsapp_prefill'].includes(targetCategory)) {
      return res.status(400).json({ error: 'Invalid category specified.' });
    }

    // If activating single-active category, deactivate others
    if (isActive && (targetCategory === 'expiry_warning' || targetCategory === 'access_expired')) {
      await SystemMessage.updateMany({ category: targetCategory, _id: { $ne: id } }, { isActive: false });
    }

    if (category !== undefined) message.category = category;
    if (title !== undefined) message.title = title;
    if (content !== undefined) message.content = content;
    if (phone !== undefined) message.phone = phone;
    if (isActive !== undefined) message.isActive = !!isActive;

    await message.save();
    res.json({ success: true, message });
  } catch (error) {
    logger.error('Error updating system message:', error);
    res.status(500).json({ error: 'Failed to update system message' });
  }
};

// PATCH /api/system-messages/:id/toggle (Super Admin - toggle active state)
exports.toggleActiveSystemMessage = async (req, res) => {
  try {
    const { id } = req.params;
    const message = await SystemMessage.findById(id);
    if (!message) {
      return res.status(404).json({ error: 'System message not found' });
    }

    const nextIsActive = !message.isActive;

    // If activating single-active category, deactivate others
    if (nextIsActive && (message.category === 'expiry_warning' || message.category === 'access_expired')) {
      await SystemMessage.updateMany({ category: message.category, _id: { $ne: id } }, { isActive: false });
    }

    message.isActive = nextIsActive;
    await message.save();

    res.json({ success: true, message });
  } catch (error) {
    logger.error('Error toggling system message active status:', error);
    res.status(500).json({ error: 'Failed to toggle active status' });
  }
};

// DELETE /api/system-messages/:id (Super Admin - delete system message)
exports.deleteSystemMessage = async (req, res) => {
  try {
    const { id } = req.params;
    const deleted = await SystemMessage.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ error: 'System message not found' });
    }
    res.json({ success: true, message: 'System message deleted successfully' });
  } catch (error) {
    logger.error('Error deleting system message:', error);
    res.status(500).json({ error: 'Failed to delete system message' });
  }
};
