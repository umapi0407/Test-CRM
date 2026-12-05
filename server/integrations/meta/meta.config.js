const API_VERSION = process.env.WHATSAPP_API_VERSION || 'v25.0';
const BASE_GRAPH_URL = `https://graph.facebook.com/${API_VERSION}`;

module.exports = {
  apiVersion: API_VERSION,
  baseGraphUrl: BASE_GRAPH_URL,
  verifyToken: process.env.WHATSAPP_VERIFY_TOKEN || 'Umang@123'
};
