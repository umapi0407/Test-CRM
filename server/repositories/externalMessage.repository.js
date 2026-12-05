const { Contact, Message, User } = require('../models');

class ExternalMessageRepository {
  async findContactByPhone(userId, phone) {
    return await Contact.findOne({ userId, phone });
  }

  async createContact(contactData) {
    const contact = new Contact(contactData);
    return await contact.save();
  }

  async updateContactLastActivity(contactId, lastActivity = new Date()) {
    return await Contact.findByIdAndUpdate(
      contactId,
      { lastActivity },
      { new: true }
    );
  }

  async createMessage(messageData) {
    const message = new Message(messageData);
    return await message.save();
  }

  async findFirstUser() {
    return await User.findOne();
  }
}

module.exports = new ExternalMessageRepository();
