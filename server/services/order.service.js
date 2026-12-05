const { Order } = require('../models');
const { ValidationError } = require('../integrations/meta/meta.errors');

class OrderService {
  /**
   * Get list of orders for CRM user
   */
  async getOrders(userId, { status, phone, page = 1, limit = 50 }) {
    const query = { userId };
    if (status) query.status = status;
    if (phone) query.customerPhone = { $regex: phone, $options: 'i' };

    const skip = (Math.max(1, page) - 1) * limit;

    const [orders, total] = await Promise.all([
      Order.find(query).sort({ createdAt: -1 }).skip(skip).limit(Number(limit)),
      Order.countDocuments(query)
    ]);

    return {
      orders,
      total,
      page: Number(page),
      totalPages: Math.ceil(total / limit)
    };
  }

  /**
   * Get single order by ID
   */
  async getOrderById(userId, orderId) {
    const order = await Order.findOne({ _id: orderId, userId });
    if (!order) {
      throw new ValidationError('Order not found.', 'orderId');
    }
    return order;
  }

  /**
   * Update CRM order status
   */
  async updateOrderStatus(userId, orderId, { status, notes }) {
    const validStatuses = ['NEW', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'];
    if (!status || !validStatuses.includes(status)) {
      throw new ValidationError(`Invalid order status. Allowed: ${validStatuses.join(', ')}`, 'status');
    }

    const order = await Order.findOne({ _id: orderId, userId });
    if (!order) {
      throw new ValidationError('Order not found.', 'orderId');
    }

    order.status = status;
    if (notes !== undefined) {
      order.notes = notes;
    }
    await order.save();

    return order;
  }
}

module.exports = new OrderService();
