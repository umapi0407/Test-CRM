const mongoose = require('mongoose');
const thirdPartyApiService = require('../services/thirdPartyApi.service');
const { resolveUserTemplate } = require('../utils/mongoHelper');
const { Template, User } = require('../models');

/**
 * Format raw template document into a clean, comprehensive external API structure
 * with parameter counts, header document/media requirements, and copy-paste sample payloads.
 */
function formatTemplateForExternal(template) {
  // 1. Extract body parameters
  const bodyText = template.body || '';
  const bodyVarMatches = bodyText.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [];
  const uniqueBodyVars = [];
  bodyVarMatches.forEach(m => {
    const varName = m.replace(/\{\{|\}\}/g, '').trim();
    if (!uniqueBodyVars.includes(varName)) {
      uniqueBodyVars.push(varName);
    }
  });

  // Extract sample values from Meta component examples if present
  let bodySampleValues = [];
  if (Array.isArray(template.components)) {
    const bodyComp = template.components.find(c => c.type === 'BODY');
    if (bodyComp?.example?.body_text?.[0]) {
      bodySampleValues = bodyComp.example.body_text[0];
    }
  }

  // 2. Header format inspection
  const headerObj = template.header || {};
  let headerType = (headerObj.type || template.type || 'NONE').toUpperCase();
  if (headerType === 'NONE' && Array.isArray(template.components)) {
    const headerComp = template.components.find(c => c.type === 'HEADER');
    if (headerComp?.format) {
      headerType = headerComp.format.toUpperCase();
    }
  }

  let requiresHeaderParam = false;
  let headerParamType = null; // 'URL' | 'STRING'
  let headerParamDescription = null;
  let supportedExtensions = null;
  let maxFileSize = null;
  let headerText = headerObj.text || '';
  let headerVariables = [];

  if (headerType === 'DOCUMENT') {
    requiresHeaderParam = true;
    headerParamType = 'URL';
    headerParamDescription = "Public HTTPS direct URL to document file (e.g. PDF, DOCX, XLSX). You can also pass 'headerFileName' to specify the document filename displayed to the customer.";
    supportedExtensions = [".pdf", ".doc", ".docx", ".xls", ".xlsx", ".csv", ".txt", ".ppt", ".pptx"];
    maxFileSize = "100 MB";
  } else if (headerType === 'IMAGE') {
    requiresHeaderParam = true;
    headerParamType = 'URL';
    headerParamDescription = "Public HTTPS direct URL to image file (JPG, JPEG, PNG).";
    supportedExtensions = [".jpg", ".jpeg", ".png"];
    maxFileSize = "5 MB";
  } else if (headerType === 'VIDEO') {
    requiresHeaderParam = true;
    headerParamType = 'URL';
    headerParamDescription = "Public HTTPS direct URL to video file (MP4, 3GP).";
    supportedExtensions = [".mp4", ".3gp"];
    maxFileSize = "16 MB";
  } else if (headerType === 'TEXT') {
    const headerVarMatches = headerText.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [];
    headerVariables = headerVarMatches.map(m => m.replace(/\{\{|\}\}/g, '').trim());
    if (headerVariables.length > 0) {
      requiresHeaderParam = true;
      headerParamType = 'STRING';
      headerParamDescription = "Text value to replace the header placeholder {{1}}.";
    } else {
      requiresHeaderParam = false;
    }
  }

  // 3. Format buttons
  const buttons = (template.buttons || []).map(b => ({
    type: b.type,
    text: b.text,
    url: b.url || null,
    phoneNumber: b.phoneNumber || null,
    couponCode: b.couponCode || null,
    urlExample: b.urlExample || null,
    hasDynamicUrl: b.url ? b.url.includes('{{') : false
  }));

  // 4. Build realistic sample payload for send-template endpoint
  const sampleBodyParams = uniqueBodyVars.map((v, i) => {
    if (bodySampleValues[i]) return String(bodySampleValues[i]);
    return `Sample_${v}`;
  });

  const samplePayload = {
    phone: "919876543210",
    templateId: template.name,
    ...(sampleBodyParams.length > 0 ? { bodyParams: sampleBodyParams } : {}),
    ...(requiresHeaderParam && headerParamType === 'URL' ? {
      headerParam: headerType === 'DOCUMENT'
        ? "https://example.com/sample-invoice.pdf"
        : (headerType === 'IMAGE' ? "https://example.com/sample-image.jpg" : "https://example.com/sample-video.mp4")
    } : {}),
    ...(headerType === 'DOCUMENT' ? { headerFileName: "Sample_Invoice.pdf" } : {}),
    ...(requiresHeaderParam && headerParamType === 'STRING' ? { headerParam: "Sample Header Text" } : {})
  };

  return {
    id: template._id.toString(),
    templateId: template.templateId || template.metaTemplateId || null,
    name: template.name,
    category: template.category || 'MARKETING',
    language: template.language || 'en_US',
    status: template.status || 'APPROVED',
    qualityRating: template.qualityRating || 'UNKNOWN',
    type: headerType !== 'NONE' ? headerType : 'TEXT',
    header: {
      type: headerType,
      text: headerText,
      hasVariable: headerVariables.length > 0,
      headerVariables,
      requiresHeaderParam,
      paramType: headerParamType,
      paramDescription: headerParamDescription,
      supportedExtensions,
      maxFileSize
    },
    body: {
      text: bodyText,
      variables: uniqueBodyVars,
      parametersCount: uniqueBodyVars.length,
      sampleValues: bodySampleValues
    },
    footer: {
      text: template.footer || ''
    },
    buttons,
    samplePayload,
    updatedAt: template.updatedAt,
    createdAt: template.createdAt
  };
}

class ExternalApiController {
  /**
   * Get All WhatsApp Templates for authenticated user/account
   * GET /api/external/templates
   * Protected via x-api-key header or Bearer API Key token
   */
  async getTemplates(req, res) {
    try {
      const userId = req.user._id;

      // Verify template feature is enabled
      const user = await User.findById(userId).select('featuresEnabled').lean();
      if (user && user.featuresEnabled && user.featuresEnabled.templates === false) {
        return res.status(403).json({
          success: false,
          code: 'TEMPLATES_FEATURE_DISABLED',
          error: 'WhatsApp Templates feature is disabled for your account. Please contact administrator.'
        });
      }

      const { status, category, type, search } = req.query;

      // Build query filter
      const query = { userId };

      // Status filter: defaults to APPROVED, but user can pass 'ALL' or specific status
      if (status) {
        if (status.toUpperCase() !== 'ALL') {
          query.status = status.toUpperCase();
        }
      } else {
        // Default to approved templates only
        query.status = 'APPROVED';
      }

      if (category) {
        query.category = category.toUpperCase();
      }

      if (type) {
        query.type = type.toUpperCase();
      }

      if (search) {
        query.$or = [
          { name: { $regex: search, $options: 'i' } },
          { body: { $regex: search, $options: 'i' } }
        ];
      }

      const templateFind = Template.find(query).sort({ createdAt: -1 });
      if (req.query.page !== undefined || req.query.limit !== undefined) {
        const p = Math.max(1, parseInt(req.query.page, 10) || 1);
        const l = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
        templateFind.skip((p - 1) * l).limit(l);
      }
      const templates = await templateFind.lean();

      const formattedTemplates = templates.map(formatTemplateForExternal);

      return res.json({
        success: true,
        count: formattedTemplates.length,
        filter: {
          status: query.status || 'ALL',
          category: query.category || 'ALL',
          type: query.type || 'ALL'
        },
        templates: formattedTemplates
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  /**
   * Get Specific WhatsApp Template by ID, Meta TemplateId, or Name
   * GET /api/external/templates/:templateId
   * Protected via x-api-key header or Bearer API Key token
   */
  async getTemplateById(req, res) {
    try {
      const userId = req.user._id;
      const { templateId } = req.params;

      if (!templateId) {
        return res.status(400).json({ success: false, error: 'Missing templateId parameter.' });
      }

      // Verify template feature is enabled
      const user = await User.findById(userId).select('featuresEnabled').lean();
      if (user && user.featuresEnabled && user.featuresEnabled.templates === false) {
        return res.status(403).json({
          success: false,
          code: 'TEMPLATES_FEATURE_DISABLED',
          error: 'WhatsApp Templates feature is disabled for your account. Please contact administrator.'
        });
      }

      // Resolve template by _id, templateId, metaTemplateId, or name in 1 $or query
      const template = await resolveUserTemplate(Template, userId, templateId, { lean: true });

      if (!template) {
        return res.status(404).json({
          success: false,
          error: `Template "${templateId}" not found for this account.`
        });
      }

      const formattedTemplate = formatTemplateForExternal(template);

      return res.json({
        success: true,
        template: formattedTemplate
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  /**
   * Dedicated Third-Party Template Message Endpoint
   * POST /api/external/send-template
   */
  async sendTemplate(req, res) {
    try {
      const { phone, templateId, bodyParams, headerParam, headerFileName } = req.body;
      if (!phone || !templateId) {
        return res.status(400).json({ error: 'Missing required fields: "phone" and "templateId"' });
      }

      const result = await thirdPartyApiService.sendTemplateMessage({
        userId: req.user._id,
        phone,
        templateId,
        bodyParams,
        headerParam,
        headerFileName: headerFileName || null,
        io: req.app.get('io'),
        req
      });

      return res.json(result);
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  }

  /**
   * Dedicated Third-Party Direct Text/Media Endpoint
   * POST /api/external/send-media
   */
  async sendMedia(req, res) {
    try {
      const { phone, message, mediaUrl, mediaType, fileName } = req.body;
      if (!phone) {
        return res.status(400).json({ error: 'Missing required field "phone"' });
      }

      const result = await thirdPartyApiService.sendMediaOrTextMessage({
        userId: req.user._id,
        phone,
        message,
        mediaUrl,
        mediaType,
        fileName,
        io: req.app.get('io'),
        req
      });

      return res.json(result);
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  }

  /**
   * Backward Compatible Legacy Third-Party Route
   * POST /api/external/send
   */
  async legacySend(req, res) {
    try {
      const { phone, templateId, bodyParams, headerParam, message, fileUrl } = req.body;
      if (templateId) {
        const result = await thirdPartyApiService.sendTemplateMessage({
          userId: req.user._id,
          phone,
          templateId,
          bodyParams,
          headerParam: headerParam || fileUrl,
          io: req.app.get('io'),
          req
        });
        return res.json(result);
      } else {
        const result = await thirdPartyApiService.sendMediaOrTextMessage({
          userId: req.user._id,
          phone,
          message,
          mediaUrl: fileUrl || headerParam,
          io: req.app.get('io'),
          req
        });
        return res.json(result);
      }
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  }
}

module.exports = new ExternalApiController();
