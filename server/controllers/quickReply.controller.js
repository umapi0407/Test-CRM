const { QuickReply } = require('../models');

class QuickReplyController {
  /**
   * List all quick replies for user
   * GET /api/quick-replies
   */
  async getQuickReplies(req, res) {
    try {
      const replies = await QuickReply.find({ userId: req.user._id }).sort({ shortcut: 1 });
      res.json(replies);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Create or update a quick reply
   * POST /api/quick-replies
   */
  async createQuickReply(req, res) {
    const { shortcut, message } = req.body;
    if (!shortcut || !message) {
      return res.status(400).json({ error: 'Shortcut and message are required' });
    }

    // Clean shortcut (remove leading slash if present, so we store it clean)
    const cleanShortcut = shortcut.replace(/^\//, '').trim().toLowerCase();

    try {
      let reply = await QuickReply.findOne({ userId: req.user._id, shortcut: cleanShortcut });
      if (reply) {
        reply.message = message;
        await reply.save();
      } else {
        reply = new QuickReply({
          userId: req.user._id,
          shortcut: cleanShortcut,
          message
        });
        await reply.save();
      }
      res.status(201).json(reply);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Delete a quick reply
   * DELETE /api/quick-replies/:id
   */
  async deleteQuickReply(req, res) {
    try {
      const reply = await QuickReply.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
      if (!reply) {
        return res.status(404).json({ error: 'Quick reply not found' });
      }
      res.json({ message: 'Quick reply deleted successfully' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
}

module.exports = new QuickReplyController();
