const axios = require('axios');
const fs = require('fs');
const path = require('path');
const FormData = require('form-data');
const repository = require('../repositories/externalMessage.repository');
const { Setting } = require('../models');
const logger = require('../utils/logger');
const { getPublicBaseUrl } = require('../utils/urlHelper');

async function uploadMediaToMeta(filePath, mimeType, setting) {
  try {
    const metaUrl = `https://graph.facebook.com/v25.0/${setting.phoneNumberId}/media`;
    const formData = new FormData();
    formData.append('messaging_product', 'whatsapp');
    formData.append('file', fs.createReadStream(filePath));
    formData.append('type', mimeType);

    logger.info(`Uploading file to Meta Media API: ${filePath} (${mimeType})`);
    
    const response = await axios.post(metaUrl, formData, {
      headers: {
        Authorization: `Bearer ${setting.accessToken}`,
        ...formData.getHeaders()
      }
    });

    logger.info(`Successfully uploaded to Meta Media API. Media ID: ${response.data.id}`);
    return response.data.id;
  } catch (err) {
    const errMsg = err.response?.data?.error?.message || err.message;
    logger.warn(`Failed to upload media to Meta API, falling back to public link. Error: ${errMsg}`);
    return null;
  }
}

const normalizePhone = (phone) => {
  if (!phone) return '';
  return phone.replace(/\D/g, '');
};

class ExternalMessageService {
  async processIncomingExternalMessage(payload, queryParams, headers, io, req, fileObj) {
    const { phone, message, header, footer } = payload;

    let orderId = payload.orderId || payload.order_id || payload.orderID || queryParams?.orderId || queryParams?.order_id || queryParams?.orderID;
    if (!orderId && payload.bodyParams && payload.bodyParams[1]) {
      orderId = payload.bodyParams[1];
    }

    // 1. Validation
    if (!phone) {
      throw new Error('Missing "phone" field in payload');
    }
    if (!message && !header && !fileObj) {
      throw new Error('Payload must contain either "message", "header" (attachment) or a "file" upload');
    }

    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) {
      throw new Error('Invalid phone number format');
    }

    // 2. Resolve User ID
    let resolvedUserId = null;

    // A. Check x-api-key, query params or x-user-id headers
    const apiKey = headers?.['x-api-key'] || headers?.['x-apikey'];
    if (apiKey) {
      const { User } = require('../models');
      const apiUser = await User.findOne({ apiKey });
      if (apiUser) {
        resolvedUserId = apiUser._id;
        logger.info(`Resolved user ID: ${resolvedUserId} from x-api-key header (${apiUser.email})`);
      } else {
        logger.warn(`Provided x-api-key did not match any user in system: ${apiKey}`);
      }
    }

    if (!resolvedUserId) {
      if (queryParams?.userId) {
        resolvedUserId = queryParams.userId;
      } else if (headers?.['x-user-id']) {
        resolvedUserId = headers['x-user-id'];
      }
    }

    // B. Check if any contact exists with this phone number across all users
    if (!resolvedUserId) {
      logger.info(`Searching for existing contact with phone: ${normalizedPhone}`);
      const { Contact } = require('../models');
      const existingContact = await Contact.findOne({ phone: normalizedPhone });
      if (existingContact) {
        resolvedUserId = existingContact.userId;
        logger.info(`Resolved user ID: ${resolvedUserId} from existing contact: ${existingContact.name}`);
      }
    }

    // C. Fallback: Find the first user in the system
    if (!resolvedUserId) {
      const firstUser = await repository.findFirstUser();
      if (!firstUser) {
        throw new Error('No users registered in the CRM system to associate message with');
      }
      resolvedUserId = firstUser._id;
      logger.warn(`No user resolved. Falling back to first user: ${firstUser.email} (${firstUser._id})`);
    }

    // 3. Process/Create Conversation (Contact)
    let contact = await repository.findContactByPhone(resolvedUserId, normalizedPhone);
    if (!contact) {
      logger.info(`Conversation does not exist for phone: ${normalizedPhone}. Creating automatically...`);
      contact = await repository.createContact({
        userId: resolvedUserId,
        name: normalizedPhone, // Name is set to phone initially
        phone: normalizedPhone,
        tags: ['External Lead'],
        lastActivity: new Date()
      });
    } else {
      logger.info(`Existing conversation found. Updating lastActivity for: ${contact.name}`);
      await repository.updateContactLastActivity(contact._id);
    }

    // 4. Process Attachments
    let fileUrl = null;
    let fileName = null;
    let type = 'TEXT';
    let attachmentObj = null;

    if (fileObj) {
      // Direct file upload via Multer
      const ext = path.extname(fileObj.originalname).toLowerCase().substring(1) || 'pdf';
      
      let customName;
      // if (orderId) {
      //   const sanitizedOrderId = orderId.toString().replace(/[^a-zA-Z0-9_()-]/g, '');
      //   customName = `invoice_(${sanitizedOrderId}).${ext}`;
      // } else {
      //   customName = `invoice_${Date.now()}.${ext}`;
      // }

      // Use original filename from third-party if provided, else fallback
      const originalName = fileObj.originalname?.replace(/[^a-zA-Z0-9._()-]/g, '_') || null;
      if (originalName && originalName.includes('.')) {
        customName = originalName;  // ← third party ka naam preserve karo
      } else if (orderId) {
        const sanitizedOrderId = orderId.toString().replace(/[^a-zA-Z0-9_()-]/g, '');
        customName = `Document_(${sanitizedOrderId}).${ext}`;
      } else {
        customName = `Document_${Date.now()}.${ext}`;
      }

      // Rename saved file on disk
      const oldPath = fileObj.path;
      const uploadsDir = path.join(__dirname, '..', 'uploads');
      const newPath = path.join(uploadsDir, customName);

      try {
        if (fs.existsSync(newPath)) {
          fs.unlinkSync(newPath);
        }
        fs.renameSync(oldPath, newPath);
        fileName = customName;
        fileUrl = `/uploads/${customName}`;
        logger.info(`Renamed uploaded file from ${fileObj.filename} to ${customName}`);
      } catch (renameErr) {
        logger.error(`Failed to rename uploaded file: ${renameErr.message}`);
        fileName = fileObj.originalname;
        fileUrl = `/uploads/${fileObj.filename}`;
      }

      const fileExt = path.extname(fileName).toLowerCase();
      if (['.pdf', '.doc', '.docx'].includes(fileExt)) {
        type = 'DOCUMENT';
      } else if (['.png', '.jpg', '.jpeg'].includes(fileExt)) {
        type = 'IMAGE';
      }

      attachmentObj = {
        type: fileExt.substring(1), // e.g. 'pdf', 'doc', 'png', etc.
        url: null,
        filename: fileName
      };
      logger.info(`Processed directly uploaded file: ${fileName} -> ${fileUrl}`);
    } else if (header && header.url) {
      // Remote file via URL (backward compatibility)
      type = header.type?.toUpperCase() === 'PDF' ? 'DOCUMENT' : 'IMAGE'; // Fallback mapping
      fileName = header.filename || 'file.pdf';
      const ext = path.extname(header.url || '').toLowerCase().substring(1) || 'pdf';

      let customName;
      // if (orderId) {
      //   const sanitizedOrderId = orderId.toString().replace(/[^a-zA-Z0-9_()-]/g, '');
      //   customName = `invoice_(${sanitizedOrderId}).${ext}`;
      // } else {
      //   customName = `invoice_${Date.now()}.${ext}`;
      // }
      // Prefer explicitly provided filename from third-party
      if (header.filename && header.filename.includes('.')) {
        customName = header.filename.replace(/[^a-zA-Z0-9._()-]/g, '_');
      } else if (orderId) {
        const sanitizedOrderId = orderId.toString().replace(/[^a-zA-Z0-9_()-]/g, '');
        customName = `Document_(${sanitizedOrderId}).${ext}`;
      } else {
        customName = `Document_${Date.now()}.${ext}`;
      }

      attachmentObj = {
        type: header.type || ext,
        url: header.url,
        filename: customName
      };

      // Try downloading the file and saving it locally
      try {
        logger.info(`Downloading external attachment from: ${header.url}`);
        const response = await axios.get(header.url, { responseType: 'arraybuffer', timeout: 5000 });
        const uploadsDir = path.join(__dirname, '..', 'uploads');
        
        if (!fs.existsSync(uploadsDir)) {
          fs.mkdirSync(uploadsDir);
        }

        fileName = customName;
        const filePath = path.join(uploadsDir, fileName);
        fs.writeFileSync(filePath, Buffer.from(response.data));
        fileUrl = `/uploads/${fileName}`;
        logger.info(`Downloaded and saved external file locally at: ${fileUrl}`);
      } catch (dlError) {
        logger.warn(`Failed to download remote file. Storing original remote URL. Error: ${dlError.message}`);
        fileName = customName;
        fileUrl = header.url; // Fallback to remote URL
      }
    }

    // 5. Send actual WhatsApp message to WhatsApp user via Meta Cloud API
    let metaMessageId = null;
    const setting = await Setting.findOne({ userId: resolvedUserId });
    if (setting && setting.accessToken && setting.phoneNumberId) {
      const metaUrl = `https://graph.facebook.com/v25.0/${setting.phoneNumberId}/messages`;
      
      let metaPayload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: normalizedPhone
      };

      let mimeType = 'application/octet-stream';
      if (fileObj) {
        mimeType = fileObj.mimetype;
      } else {
        const ext = path.extname(fileName || '').toLowerCase();
        if (ext === '.pdf') mimeType = 'application/pdf';
        else if (ext === '.png') mimeType = 'image/png';
        else if (ext === '.jpg' || ext === '.jpeg') mimeType = 'image/jpeg';
        else if (ext === '.doc') mimeType = 'application/msword';
        else if (ext === '.docx') mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      }

      if (type === 'DOCUMENT' && attachmentObj) {
        let documentLink = attachmentObj.url;
        let mediaId = null;

        if (fileUrl && fileUrl.startsWith('/uploads')) {
          const publicBaseUrl = await getPublicBaseUrl(req);
          const fullFilePath = path.join(__dirname, '..', fileUrl);
          
          // Verify file exists on disk
          const fileExistsOnDisk = fs.existsSync(fullFilePath);
          logger.info(`Checking file existence on disk for ${fullFilePath}: ${fileExistsOnDisk}`);
          
          documentLink = `${publicBaseUrl}${fileUrl}`;
          logger.info(`Generated public URL for Meta API: ${documentLink}`);
          
          // Verify public URL is reachable (with skip-warning header)
          try {
            const selfCheck = await axios.get(documentLink, {
              headers: { 'ngrok-skip-browser-warning': 'true' },
              timeout: 3000
            });
            logger.info(`Self-check reachability of public URL: SUCCESS (Status: ${selfCheck.status})`);
          } catch (selfCheckErr) {
            logger.warn(`Self-check reachability of public URL failed: ${selfCheckErr.message}`);
          }

          // Attempt Meta upload to avoid Ngrok warning page blocking Meta API download
          if (fileExistsOnDisk && !fileName.toLowerCase().startsWith('invoice_')) {
            mediaId = await uploadMediaToMeta(fullFilePath, mimeType, setting);
          }
        } else {
          logger.info(`Sending document via original URL: ${documentLink}`);
        }

        metaPayload.type = 'document';
        if (mediaId) {
          metaPayload.document = {
            id: mediaId,
            filename: attachmentObj.filename,
            caption: message || ''
          };
        } else {
          metaPayload.document = {
            link: documentLink,
            filename: attachmentObj.filename,
            caption: message || ''
          };
        }
      } else if (type === 'IMAGE' && attachmentObj) {
        let imageLink = attachmentObj.url;
        let mediaId = null;

        if (fileUrl && fileUrl.startsWith('/uploads')) {
          const publicBaseUrl = await getPublicBaseUrl(req);
          const fullFilePath = path.join(__dirname, '..', fileUrl);
          
          // Verify file exists on disk
          const fileExistsOnDisk = fs.existsSync(fullFilePath);
          logger.info(`Checking file existence on disk for ${fullFilePath}: ${fileExistsOnDisk}`);
          
          imageLink = `${publicBaseUrl}${fileUrl}`;
          logger.info(`Generated public URL for Meta API: ${imageLink}`);
          
          // Verify public URL is reachable (with skip-warning header)
          try {
            const selfCheck = await axios.get(imageLink, {
              headers: { 'ngrok-skip-browser-warning': 'true' },
              timeout: 3000
            });
            logger.info(`Self-check reachability of public URL: SUCCESS (Status: ${selfCheck.status})`);
          } catch (selfCheckErr) {
            logger.warn(`Self-check reachability of public URL failed: ${selfCheckErr.message}`);
          }

          // Attempt Meta upload to avoid Ngrok warning page blocking Meta API download
          if (fileExistsOnDisk && !fileName.toLowerCase().startsWith('invoice_')) {
            mediaId = await uploadMediaToMeta(fullFilePath, mimeType, setting);
          }
        } else {
          logger.info(`Sending image via original URL: ${imageLink}`);
        }

        metaPayload.type = 'image';
        if (mediaId) {
          metaPayload.image = {
            id: mediaId,
            caption: message || ''
          };
        } else {
          metaPayload.image = {
            link: imageLink,
            caption: message || ''
          };
        }
      } else {
        metaPayload.type = 'text';
        metaPayload.text = { body: message };
      }

      try {
        logger.info(`Sending message via Meta API to WhatsApp user ${normalizedPhone}`);
        const response = await axios.post(metaUrl, metaPayload, {
          headers: {
            Authorization: `Bearer ${setting.accessToken}`,
            'Content-Type': 'application/json'
          }
        });
        metaMessageId = response.data?.messages?.[0]?.id;
        logger.info(`Meta API success. Message ID: ${metaMessageId}`);
      } catch (metaErr) {
        const errorMsg = metaErr.response?.data?.error?.message || metaErr.message;
        logger.error(`Meta API failed: ${errorMsg}`);
        throw new Error(`Meta API Error: ${errorMsg}`);
      }
    } else {
      logger.warn(`WhatsApp credentials not configured for userId: ${resolvedUserId}. Saving message to DB but skipping Meta API sending.`);
    }

    const publicBaseUrl = await getPublicBaseUrl(req);
    const publicFileUrl = fileUrl && fileUrl.startsWith('/uploads') ? `${publicBaseUrl}${fileUrl}` : fileUrl;

    // 6. Construct and Save Message to CRM Database as OUTGOING
    const messageData = {
      userId: resolvedUserId,
      contactPhone: normalizedPhone,
      direction: 'OUTGOING',
      type,
      content: message || fileName || 'Media Attachment',
      fileUrl: publicFileUrl,
      fileName,
      status: 'SENT',
      metaMessageId: metaMessageId || undefined,
      senderType: 'external',
      source: 'external_tool',
      senderId: null,
      senderName: 'API',
      footer: footer || undefined,
      attachment: attachmentObj || undefined,
      createdAt: new Date()
    };

    const savedMessage = await repository.createMessage(messageData);
    logger.info(`External message saved to DB with ID: ${savedMessage._id}`);

    // 7. Emit Socket.IO Event to update CRM UI in real-time
    if (io) {
      const room = `user_${resolvedUserId}`;
      logger.info(`Emitting new_message event to room: ${room}`);
      io.to(room).emit('new_message', savedMessage);
    } else {
      logger.warn('Socket.IO instance was not provided to service, skipping real-time emission');
    }

    return savedMessage;
  }
}

module.exports = new ExternalMessageService();
