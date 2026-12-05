const mongoose = require('mongoose');
const dotenv = require('dotenv');
const axios = require('axios');

dotenv.config();

const MONGO_URL = process.env.MONGO_URL || 'mongodb://localhost:27017/whatsapp_crm_new';

// Inline simple schemas for setting/contact lookup
const SettingSchema = new mongoose.Schema({
  userId: mongoose.Schema.Types.ObjectId,
  phoneNumberId: String,
  businessAccountId: String
}, { strict: false });

const ContactSchema = new mongoose.Schema({
  userId: mongoose.Schema.Types.ObjectId,
  phone: String,
  name: String
}, { strict: false });

const Setting = mongoose.models.Setting || mongoose.model('Setting', SettingSchema);
const Contact = mongoose.models.Contact || mongoose.model('Contact', ContactSchema);

async function run() {
  console.log('Connecting to MongoDB to fetch settings...');
  await mongoose.connect(MONGO_URL);
  console.log('Connected!');

  const setting = await Setting.findOne();
  if (!setting) {
    console.error('No WhatsApp settings found in the database. Please configure Meta API credentials first.');
    await mongoose.disconnect();
    return;
  }

  const phoneId = setting.phoneNumberId || '1178079175384793';
  const wabaId = setting.businessAccountId || '1443564547538811';
  console.log(`Using Setting: Phone ID: ${phoneId}, WABA ID: ${wabaId}, User ID: ${setting.userId}`);

  // Fetch first contact if exists, or use default
  const contact = await Contact.findOne({ userId: setting.userId });
  const contactPhone = contact ? contact.phone : '916353580855';
  const contactName = contact ? contact.name : 'Test User';
  console.log(`Simulating message from contact: Name: "${contactName}", Phone: ${contactPhone}`);

  // Mock message payload
  const mockPayload = {
    "object": "whatsapp_business_account",
    "entry": [
      {
        "id": wabaId,
        "changes": [
          {
            "value": {
              "messaging_product": "whatsapp",
              "metadata": {
                "display_phone_number": "15556549046",
                "phone_number_id": phoneId
              },
              "contacts": [
                {
                  "profile": {
                    "name": contactName
                  },
                  "wa_id": contactPhone,
                  "user_id": "IN.1550207146830670"
                }
              ],
              "messages": [
                {
                  "from": contactPhone,
                  "from_user_id": "IN.1550207146830670",
                  "id": "wamid.HBgMOTE2MzUzNTgwODU1FQIAEhggQUMyNUMwNEFFOEQ3ODZDRTE2RDg0REY5OUI5OUNBNTMA" + Date.now(),
                  "timestamp": Math.floor(Date.now() / 1000).toString(),
                  "text": {
                    "body": "Hi, this is a simulated WhatsApp message to test the in-app notification system!"
                  },
                  "type": "text"
                }
              ]
            },
            "field": "messages"
          }
        ]
      }
    ]
  };

  await mongoose.disconnect();
  console.log('Sending mock webhook POST request to http://localhost:5000/api/webhook...');
  
  try {
    const res = await axios.post('http://localhost:5000/api/webhook', mockPayload);
    console.log('Webhook Response:', res.status, res.data);
    console.log('Simulation complete! Please check your CRM client tab for the notification.');
  } catch (err) {
    console.error('Webhook request failed. Make sure your local server is running on port 5000.');
    console.error(err.message);
  }
}

run().catch(console.error);
