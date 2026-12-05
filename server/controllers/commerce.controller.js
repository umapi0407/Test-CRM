const catalogMessageService = require('../services/catalogMessage.service');
const spmService = require('../services/spm.service');
const mpmService = require('../services/mpm.service');
const carouselService = require('../services/carousel.service');
const orderService = require('../services/order.service');

class CommerceController {
  // Feature 1: Send Catalog Message
  async sendCatalogMessage(req, res) {
    try {
      const io = req.app.get('io');
      const result = await catalogMessageService.sendCatalogMessage(req.user._id, req.body, io);
      res.json(result);
    } catch (err) {
      const status = err.status || 400;
      res.status(status).json({ error: err.message, code: err.code || 'CATALOG_MSG_ERROR' });
    }
  }

  // Feature 2: Send Single Product Message (SPM)
  async sendSingleProduct(req, res) {
    try {
      const io = req.app.get('io');
      const result = await spmService.sendSingleProduct(req.user._id, req.body, io);
      res.json(result);
    } catch (err) {
      const status = err.status || 400;
      res.status(status).json({ error: err.message, code: err.code || 'SPM_ERROR' });
    }
  }

  // Feature 3: Send Multi Product Message (MPM)
  async sendMultiProduct(req, res) {
    try {
      const io = req.app.get('io');
      const result = await mpmService.sendMultiProduct(req.user._id, req.body, io);
      res.json(result);
    } catch (err) {
      const status = err.status || 400;
      res.status(status).json({ error: err.message, code: err.code || 'MPM_ERROR' });
    }
  }

  // Feature 4: Send Interactive Product Carousel
  async sendProductCarousel(req, res) {
    try {
      const io = req.app.get('io');
      const result = await carouselService.sendProductCarousel(req.user._id, req.body, io);
      res.json(result);
    } catch (err) {
      const status = err.status || 400;
      res.status(status).json({ error: err.message, code: err.code || 'CAROUSEL_ERROR' });
    }
  }

  // Orders Management
  async getOrders(req, res) {
    try {
      const result = await orderService.getOrders(req.user._id, req.query);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  async getOrderById(req, res) {
    try {
      const order = await orderService.getOrderById(req.user._id, req.params.id);
      res.json(order);
    } catch (err) {
      res.status(err.status || 400).json({ error: err.message });
    }
  }

  async updateOrderStatus(req, res) {
    try {
      const updated = await orderService.updateOrderStatus(req.user._id, req.params.id, req.body);
      res.json(updated);
    } catch (err) {
      res.status(err.status || 400).json({ error: err.message });
    }
  }
}

module.exports = new CommerceController();
