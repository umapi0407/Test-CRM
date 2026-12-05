const { Notification } = require('../models');

class NotificationController {
  /**
   * Get user notifications
   * GET /api/notifications
   */
  async getNotifications(req, res) {
    try {
      const notifications = await Notification.find({ userId: req.user._id }).sort({ createdAt: -1 });
      res.json(notifications);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Delete a notification
   * DELETE /api/notifications/:id
   */
  async deleteNotification(req, res) {
    try {
      const notification = await Notification.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
      if (!notification) {
        return res.status(404).json({ error: 'Notification not found' });
      }
      res.json({ message: 'Notification deleted successfully' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Delete multiple selected notifications
   * POST /api/notifications/bulk-delete
   */
  async bulkDeleteNotifications(req, res) {
    try {
      const { ids } = req.body;
      if (!Array.isArray(ids) || ids.length === 0) {
        return res.status(400).json({ error: 'ids array is required' });
      }

      await Notification.deleteMany({ _id: { $in: ids }, userId: req.user._id });
      res.json({ message: `${ids.length} notifications deleted successfully` });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Delete all notifications for current user
   * DELETE /api/notifications/clear-all
   */
  async clearAllNotifications(req, res) {
    try {
      await Notification.deleteMany({ userId: req.user._id });
      res.json({ message: 'All notifications cleared successfully' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Update notification read or starred status
   * PUT /api/notifications/:id
   */
  async updateNotification(req, res) {
    try {
      const { read, starred } = req.body;
      const updateData = {};
      if (read !== undefined) updateData.read = read;
      if (starred !== undefined) updateData.starred = starred;

      const notification = await Notification.findOneAndUpdate(
        { _id: req.params.id, userId: req.user._id },
        { $set: updateData },
        { new: true }
      );

      if (!notification) {
        return res.status(404).json({ error: 'Notification not found' });
      }
      res.json(notification);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
}

module.exports = new NotificationController();
