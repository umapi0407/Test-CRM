const service = require('../services/externalMessage.service');
const logger = require('../utils/logger');

class ExternalMessageController {
  async receiveMessage(req, res, next) {
    try {
      logger.info('Received request on POST /api/external/messages');
      logger.info('Payload:', JSON.stringify(req.body));

      const io = req.app.get('socketio');
      
      const savedMessage = await service.processIncomingExternalMessage(
        req.body,
        req.query,
        req.headers,
        io,
        req,
        req.file
      );

      res.status(201).json({
        status: 'success',
        message: 'Message processed and broadcasted successfully',
        data: savedMessage
      });
    } catch (err) {
      logger.error('Error processing external message:', err.message);
      next(err);
    }
  }
}

module.exports = new ExternalMessageController();
