const orderWebhookService = require('./orderWebhook.service');

class WebhookRouter {
  /**
   * Route incoming Meta Webhook entry/changes to appropriate services
   */
  async routeEvent(body, io) {
    if (!body || body.object !== 'whatsapp_business_account' || !Array.isArray(body.entry)) {
      return { status: 'IGNORED' };
    }

    const results = [];

    for (const entry of body.entry) {
      if (!entry.changes || !Array.isArray(entry.changes)) continue;

      for (const change of entry.changes) {
        const value = change.value;
        if (!value) continue;

        // Route 1: Incoming Customer Messages & Orders
        if (value.messages && Array.isArray(value.messages)) {
          for (const msgObj of value.messages) {
            if (msgObj.type === 'order' || msgObj.order) {
              const res = await orderWebhookService.processOrderEvent(entry, value, msgObj, io);
              results.push({ type: 'ORDER', res });
            } else {
              results.push({ type: 'MESSAGE', wamid: msgObj.id });
            }
          }
        }

        // Route 2: Message Status Updates
        if (value.statuses && Array.isArray(value.statuses)) {
          results.push({ type: 'STATUS_UPDATE', count: value.statuses.length });
        }

        // Route 3: Message Template Status Updates
        if (change.field === 'message_template_status_update' || value.type === 'message_template_status_update') {
          results.push({ type: 'TEMPLATE_STATUS', templateName: value.template_name });
        }
      }
    }

    return results;
  }
}

module.exports = new WebhookRouter();
