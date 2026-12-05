const { Order, Setting, Message, Product, WebhookEvent, Contact } = require('../models');
const { normalizePhone } = require('../utils/phoneNormalizer');
const cacheService = require('../services/cache.service');

class OrderWebhookService {
  /**
   * Process WhatsApp Order Webhook Event with Idempotency
   */
  async processOrderEvent(entry, changeValue, msgObj, io) {
    const wamid = msgObj.id;
    const customerPhone = normalizePhone(msgObj.from);

    // 1. Idempotency Check: Prevent duplicate order creation
    const eventLockKey = `order_${wamid}`;
    const alreadyProcessed = await WebhookEvent.findOne({ eventId: eventLockKey });
    if (alreadyProcessed) {
      console.log(`[ORDER WEBHOOK] Idempotency Hit: Order event ${wamid} already processed.`);
      return { status: 'IGNORED_DUPLICATE' };
    }

    const orderData = msgObj.order;
    if (!orderData) {
      console.warn(`[ORDER WEBHOOK] Missing order payload object in message ${wamid}`);
      return { status: 'INVALID_PAYLOAD' };
    }

    const catalogId = orderData.catalog_id;
    const rawItems = orderData.product_items || [];

    console.log(`[ORDER WEBHOOK] Processing incoming order from ${customerPhone}, WAMID: ${wamid}, Catalog: ${catalogId}, Items count: ${rawItems.length}`);

    // Find CRM user connected to this WABA / phone number / Catalog
    const phoneNumberId = changeValue?.metadata?.phone_number_id;
    const wabaId = entry?.id;

    const setting = await Setting.findOne({
      $or: [
        ...(phoneNumberId ? [{ phoneNumberId }] : []),
        ...(wabaId ? [{ businessAccountId: wabaId }] : []),
        ...(catalogId ? [{ catalogId }] : [])
      ]
    });

    if (!setting) {
      console.warn(`[ORDER WEBHOOK] No CRM user setting found for phone ${phoneNumberId}, WABA ${wabaId} or Catalog ${catalogId}`);
      return { status: 'NO_SETTING_FOUND' };
    }

    const userId = setting.userId;

    // Fetch product details for items to populate item prices & names if missing
    const skus = rawItems.map(item => item.product_retailer_id);
    const dbProducts = await Product.find({ userId, retailerId: { $in: skus } });
    const productMap = new Map(dbProducts.map(p => [p.retailerId, p]));

    let totalAmount = 0;
    let orderCurrency = 'INR';

    const orderItems = rawItems.map(item => {
      const sku = item.product_retailer_id;
      const matchedProd = productMap.get(sku);

      const qty = parseInt(item.quantity || 1, 10);
      const price = item.item_price ? parseFloat(item.item_price) : (matchedProd ? matchedProd.price : 0);
      const curr = item.currency || (matchedProd ? matchedProd.currency : 'INR');

      orderCurrency = curr;
      totalAmount += (price * qty);

      return {
        productRetailerId: sku,
        productName: matchedProd ? matchedProd.name : `Product (${sku})`,
        quantity: qty,
        itemPrice: price,
        currency: curr
      };
    });

    // 2. Create Order Record in MongoDB
    const orderDoc = new Order({
      userId,
      customerPhone,
      whatsappMessageId: wamid,
      catalogId: catalogId || setting.catalogId || 'N/A',
      items: orderItems,
      totalAmount,
      currency: orderCurrency,
      status: 'NEW',
      notes: orderData.text || ''
    });

    await orderDoc.save();

    // 3. Save Message Record in Chat
    const msgSummaryText = `🛒 *New Order Received!*\nItems (${orderItems.length}):\n` +
      orderItems.map(i => `• ${i.productName} x ${i.quantity} (${i.currency} ${i.itemPrice})`).join('\n') +
      `\n\nTotal Amount: *${orderCurrency} ${totalAmount.toFixed(2)}*`;

    const newMsg = new Message({
      userId,
      contactPhone: customerPhone,
      direction: 'INCOMING',
      type: 'ORDER',
      content: msgSummaryText,
      status: 'DELIVERED',
      metaMessageId: wamid,
      senderName: customerPhone,
      source: 'whatsapp'
    });
    await newMsg.save();

    // Contact last activity & cache invalidation
    const userIdStr = userId.toString();
    const contact = await Contact.findOne({ userId, phone: customerPhone });
    if (contact) {
      contact.lastActivity = new Date();
      await contact.save().catch(() => {});
    }

    cacheService.pushRecentMessage(userIdStr, customerPhone, newMsg).catch(e => { });
    const currentUnread = await cacheService.incrementUnreadCount(userIdStr, customerPhone).catch(() => 1);

    const chatSummary = {
      phone: customerPhone,
      _id: contact ? contact._id : undefined,
      name: contact ? contact.name : customerPhone,
      email: contact?.email || "",
      tags: contact?.tags || [],
      notes: contact?.notes || "",
      about: contact?.about || "Hey there! I am using WhatsApp.",
      lastActivity: new Date(),
      isSaved: !!contact,
      isStarred: contact ? contact.isStarred : false,
      needsAction: contact ? contact.needsAction : false,
      assignedAgentId: contact ? contact.assignedAgentId : null,
      customAttributes: contact && contact.customAttributes ? (contact.customAttributes instanceof Map ? Object.fromEntries(contact.customAttributes) : contact.customAttributes) : {},
      unreadCount: currentUnread,
      lastMessage: {
        content: newMsg.content,
        direction: newMsg.direction,
        createdAt: newMsg.createdAt,
        type: newMsg.type,
        status: newMsg.status
      }
    };
    cacheService.updateChatSummary(userIdStr, customerPhone, chatSummary, Date.now()).catch(e => { });

    // 4. Mark Idempotency Lock
    await WebhookEvent.create({ eventId: eventLockKey, eventType: 'ORDER' });

    // 5. Real-time UI notification via Socket.io
    if (io) {
      io.to(`user_${userIdStr}`).emit('new_order', orderDoc);
      io.to(`user_${userIdStr}`).emit('new_message', newMsg);
      io.to(`user_${userIdStr}`).emit('chat_summary_update', chatSummary);
    }

    console.log(`[ORDER WEBHOOK] Order successfully created. Order ID: ${orderDoc._id}`);
    return { status: 'SUCCESS', order: orderDoc, message: newMsg };
  }
}

module.exports = new OrderWebhookService();
