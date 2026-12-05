const axios = require('axios');
const FormData = require('form-data');
const crypto = require('crypto');
const logger = require('../utils/logger');
const { FlowSetting } = require('../models');

function cleanPrivateKey(key) {
  if (!key) return '';
  let cleaned = key.trim();
  if (cleaned.startsWith('"') && cleaned.endsWith('"')) cleaned = cleaned.slice(1, -1);
  if (cleaned.startsWith("'") && cleaned.endsWith("'")) cleaned = cleaned.slice(1, -1);
  cleaned = cleaned.replace(/\\n/g, '\n').replace(/\r/g, '');
  cleaned = cleaned.replace(/-----BEGIN PRIVATE KEY-----/g, '').replace(/-----END PRIVATE KEY-----/g, '');
  cleaned = cleaned.replace(/-----BEGIN RSA PRIVATE KEY-----/g, '').replace(/-----END RSA PRIVATE KEY-----/g, '');
  const base64Body = cleaned.replace(/\s+/g, '');
  return `-----BEGIN PRIVATE KEY-----\n${base64Body}\n-----END PRIVATE KEY-----`;
}

async function getGoogleAccessToken(clientEmail, privateKey) {
  try {
    if (!clientEmail || !privateKey) throw new Error('Missing clientEmail or privateKey.');
    const base64UrlEncode = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
    const header = { alg: 'RS256', typ: 'JWT' };
    const now = Math.floor(Date.now() / 1000);
    const claim = {
      iss: clientEmail,
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      aud: 'https://oauth2.googleapis.com/token',
      exp: now + 3600,
      iat: now
    };
    const tokenHeader = base64UrlEncode(header);
    const tokenClaim = base64UrlEncode(claim);
    const formattedPrivateKey = cleanPrivateKey(privateKey);
    const sign = crypto.createSign('RSA-SHA256');
    sign.update(tokenHeader + '.' + tokenClaim);
    const signature = sign.sign(formattedPrivateKey, 'base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
    const jwt = `${tokenHeader}.${tokenClaim}.${signature}`;

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: jwt
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error_description || data.error || 'Failed to authenticate Service Account');
    return data.access_token;
  } catch (err) {
    throw new Error('Google auth error: ' + err.message);
  }
}

class MetaFlowService {
  /**
   * Translates flow fields array into Meta Flow JSON (v3.1) format
   */
  buildMetaFlowJson(flow) {
    const screenTitle = flow.title || 'Basic Information';
    const fields = flow.fields || [];

    const children = [];
    const payload = {};

    fields.forEach((field) => {
      const fieldName = (field.fieldId || '').trim();
      if (!fieldName) return;

      payload[fieldName] = `\${form.${fieldName}}`;

      switch (field.type) {
        case 'DATE_PICKER':
          children.push({
            type: 'DatePicker',
            name: fieldName,
            label: field.label || 'Date',
            required: !!field.required
          });
          break;

        case 'NUMBER_INPUT':
          children.push({
            type: 'TextInput',
            name: fieldName,
            label: field.label || 'Number',
            'input-type': 'number',
            required: !!field.required,
            'helper-text': field.helperText || undefined
          });
          break;

        case 'TEXT_AREA':
          children.push({
            type: 'TextArea',
            name: fieldName,
            label: field.label || 'Details',
            required: !!field.required,
            'helper-text': field.helperText || undefined
          });
          break;

        case 'DROPDOWN': {
          const ds = (field.options || []).map((opt, idx) => ({
            id: opt.id || `opt_${idx + 1}`,
            title: opt.title || `Option ${idx + 1}`,
            description: opt.description || undefined
          }));
          children.push({
            type: 'Dropdown',
            name: fieldName,
            label: field.label || 'Select',
            required: !!field.required,
            'data-source': ds.length > 0 ? ds : [{ id: 'opt_1', title: 'Default Option' }]
          });
          break;
        }

        case 'RADIO': {
          const ds = (field.options || []).map((opt, idx) => ({
            id: opt.id || `opt_${idx + 1}`,
            title: opt.title || `Option ${idx + 1}`,
            description: opt.description || undefined
          }));
          children.push({
            type: 'RadioButtonsGroup',
            name: fieldName,
            label: field.label || 'Choose One',
            required: !!field.required,
            'data-source': ds.length > 0 ? ds : [{ id: 'opt_1', title: 'Option 1' }]
          });
          break;
        }

        case 'CHECKBOX': {
          const ds = (field.options || []).map((opt, idx) => ({
            id: opt.id || `opt_${idx + 1}`,
            title: opt.title || `Option ${idx + 1}`
          }));
          children.push({
            type: 'CheckboxGroup',
            name: fieldName,
            label: field.label || 'Select Options',
            required: !!field.required,
            'data-source': ds.length > 0 ? ds : [{ id: 'opt_1', title: 'Option 1' }]
          });
          break;
        }

        case 'TEXT_INPUT':
        default:
          children.push({
            type: 'TextInput',
            name: fieldName,
            label: field.label || 'Text',
            'input-type': 'text',
            required: !!field.required,
            'helper-text': field.helperText || undefined
          });
          break;
      }
    });

    // Add submit footer button
    children.push({
      type: 'Footer',
      label: 'Submit',
      'on-click-action': {
        name: 'complete',
        payload: payload
      }
    });

    return {
      version: '6.0',
      screens: [
        {
          id: 'MAIN_FORM',
          title: screenTitle,
          terminal: true,
          data: {},
          layout: {
            type: 'SingleColumnLayout',
            children: children
          }
        }
      ]
    };
  }

  /**
   * Registers a Flow on Meta Graph API and uploads its Flow JSON asset
   */
  async createAndPublishOnMeta({ setting, flow }) {
    if (!setting?.accessToken || !setting?.businessAccountId) {
      throw new Error('Meta WABA credentials (Access Token or Business Account ID) missing in Settings.');
    }

    const wabaId = setting.businessAccountId;
    const metaGraphVersion = 'v25.0';

    // 1. Create Flow shell on Meta if not already created
    let metaFlowId = flow.metaFlowId;
    if (!metaFlowId) {
      const createUrl = `https://graph.facebook.com/${metaGraphVersion}/${wabaId}/flows`;
      const categories = (flow.categories && flow.categories.length > 0) ? flow.categories : ['LEAD_GENERATION'];

      logger.info(`[META FLOW SERVICE] Creating flow shell "${flow.name}" on Meta WABA ${wabaId}...`);
      const createRes = await axios.post(
        createUrl,
        {
          name: flow.name.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 50),
          categories: categories
        },
        {
          headers: {
            Authorization: `Bearer ${setting.accessToken}`,
            'Content-Type': 'application/json'
          }
        }
      );

      metaFlowId = createRes.data?.id;
      if (!metaFlowId) {
        throw new Error('Meta did not return a valid Flow ID.');
      }
      logger.info(`[META FLOW SERVICE] Created Meta Flow ID: ${metaFlowId}`);
    }

    // 2. Generate Flow JSON Specification
    const flowJsonObj = this.buildMetaFlowJson(flow);
    const flowJsonBuffer = Buffer.from(JSON.stringify(flowJsonObj, null, 2), 'utf-8');

    // 3. Upload Flow JSON Asset to Meta
    const assetUrl = `https://graph.facebook.com/${metaGraphVersion}/${metaFlowId}/assets`;
    const formData = new FormData();
    formData.append('name', 'flow.json');
    formData.append('asset_type', 'FLOW_JSON');
    formData.append('file', flowJsonBuffer, {
      filename: 'flow.json',
      contentType: 'application/json'
    });

    logger.info(`[META FLOW SERVICE] Uploading flow.json asset for Meta Flow ID: ${metaFlowId}...`);
    await axios.post(assetUrl, formData, {
      headers: {
        Authorization: `Bearer ${setting.accessToken}`,
        ...formData.getHeaders()
      }
    });

    // 4. Publish Flow so it becomes usable
    const publishUrl = `https://graph.facebook.com/${metaGraphVersion}/${metaFlowId}/publish`;
    logger.info(`[META FLOW SERVICE] Publishing Meta Flow ID: ${metaFlowId}...`);
    try {
      await axios.post(publishUrl, {}, {
        headers: {
          Authorization: `Bearer ${setting.accessToken}`,
          'Content-Type': 'application/json'
        }
      });
      logger.info(`[META FLOW SERVICE] Successfully published Meta Flow ID: ${metaFlowId}`);
    } catch (pubErr) {
      const pubErrMsg = pubErr.response?.data?.error?.message || pubErr.message;
      logger.warn(`[META FLOW SERVICE] Publish warning: ${pubErrMsg}`);
      // Some accounts allow drafting without immediately blocking, but we log the warning
    }

    return {
      metaFlowId,
      flowJson: flowJsonObj
    };
  }

  /**
   * Deprecate a flow on Meta so it becomes inactive
   */
  async deprecateFlowOnMeta({ setting, metaFlowId }) {
    if (!setting?.accessToken || !metaFlowId) return;
    try {
      const deprecateUrl = `https://graph.facebook.com/v25.0/${metaFlowId}/deprecate`;
      logger.info(`[META FLOW SERVICE] Deprecating Meta Flow ID: ${metaFlowId}...`);
      await axios.post(deprecateUrl, {}, {
        headers: {
          Authorization: `Bearer ${setting.accessToken}`,
          'Content-Type': 'application/json'
        }
      });
      logger.info(`[META FLOW SERVICE] Successfully deprecated Meta Flow ID: ${metaFlowId}`);
    } catch (err) {
      logger.warn(`[META FLOW SERVICE] Warning deprecating flow on Meta: ${err.response?.data?.error?.message || err.message}`);
    }
  }

  /**
   * Send an interactive Flow message to a WhatsApp customer
   */
  async sendFlowMessage({ setting, phone, flow, flowToken, customHeader, customBody, customCta }) {
    if (!setting?.accessToken || !setting?.phoneNumberId) {
      throw new Error('Meta Phone credentials missing in Settings.');
    }

    const metaFlowId = flow.metaFlowId;
    if (!metaFlowId) {
      throw new Error('This Flow has not been published to Meta yet.');
    }

    const cleanPhone = phone.toString().replace(/\D/g, '');
    const metaUrl = `https://graph.facebook.com/v25.0/${setting.phoneNumberId}/messages`;

    const token = flowToken || `flow_tok_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
    const headerText = (customHeader || flow.headerText || flow.title || 'Basic Information').trim();
    const bodyText = (customBody || flow.bodyText || 'Please tap below to provide your details.').trim();
    const ctaText = (customCta || flow.ctaText || 'Open Form').trim().slice(0, 20);

    const interactiveAction = {
      name: 'flow',
      parameters: {
        flow_message_version: '3',
        flow_token: token,
        flow_id: metaFlowId,
        flow_cta: ctaText,
        flow_action: 'navigate',
        flow_action_payload: {
          screen: 'MAIN_FORM'
        }
      }
    };

    const interactivePayload = {
      type: 'flow',
      header: { type: 'text', text: headerText },
      body: { text: bodyText },
      action: interactiveAction
    };

    if (flow.footerText && flow.footerText.trim()) {
      interactivePayload.footer = { text: flow.footerText.trim().slice(0, 60) };
    }

    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: cleanPhone,
      type: 'interactive',
      interactive: interactivePayload
    };

    logger.info(`[META FLOW SERVICE] Sending flow message to ${cleanPhone}. MetaFlowId: ${metaFlowId}`);
    const res = await axios.post(metaUrl, payload, {
      headers: {
        Authorization: `Bearer ${setting.accessToken}`,
        'Content-Type': 'application/json'
      }
    });

    const metaMessageId = res.data?.messages?.[0]?.id;
    return {
      metaMessageId,
      flowToken: token
    };
  }

  /**
   * Appends submitted Flow answers to the configured Google Sheet
   */
  async appendSubmissionToGoogleSheet({ userId, flow, submission, contactPhone, contactName }) {
    try {
      const gsConfig = flow.googleSheets;
      if (!gsConfig || !gsConfig.enabled || !gsConfig.spreadsheetId) {
        return { success: false, message: 'Google Sheets integration not enabled for this flow.' };
      }

      const flowSetting = await FlowSetting.findOne({ userId });
      const saEmail = flowSetting?.googleSheetsServiceAccountEmail;
      const saPrivateKey = flowSetting?.googleSheetsServiceAccountPrivateKey;
      const fallbackUrl = flowSetting?.googleSheetsUrl;

      const spreadsheetId = gsConfig.spreadsheetId;
      const sheetName = gsConfig.sheetName || 'Sheet1';
      const sheetNameEncoded = encodeURIComponent(sheetName);

      // Prepare row values
      const answers = submission.answers || {};

      if (saEmail && saPrivateKey) {
        const token = await getGoogleAccessToken(saEmail, saPrivateKey);

        // Fetch sheet headers from Row 1
        let headers = [];
        try {
          const getRes = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${sheetNameEncoded}!A1:Z1`, {
            headers: { Authorization: `Bearer ${token}` }
          });
          const getData = await getRes.json();
          headers = getData.values?.[0] || [];
        } catch (_) {}

        // If sheet is empty, create standard headers based on flow fields
        if (headers.length === 0) {
          headers = ['Submitted At', 'Phone', 'Name', ...flow.fields.map(f => f.label || f.fieldId)];
          await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${sheetNameEncoded}!A1?valueInputOption=USER_ENTERED`, {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ values: [headers] })
          });
        }

        // Map values according to headers
        const row = headers.map((colName) => {
          // Check custom mapping first
          if (gsConfig.columnMapping && gsConfig.columnMapping[colName] !== undefined) {
            const mappedVal = gsConfig.columnMapping[colName];
            if (!mappedVal) return '';
            if (mappedVal === '__submitted_at') {
              return new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
            }
            if (mappedVal === '__contact_phone') {
              return contactPhone || '';
            }
            if (mappedVal === '__contact_name') {
              return contactName || '';
            }
            if (mappedVal === '__submission_id') {
              return submission?._id ? submission._id.toString() : '';
            }
            return answers[mappedVal] !== undefined ? answers[mappedVal] : '';
          }

          const colClean = colName.trim().toLowerCase();
          if (colClean.includes('submitted') || colClean.includes('timestamp') || colClean.includes('date & time')) {
            return new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
          }
          if (colClean === 'phone' || colClean.includes('phone') || colClean.includes('mobile')) {
            return contactPhone || '';
          }
          if (colClean === 'name' || colClean.includes('contact name') || colClean.includes('customer name')) {
            return contactName || '';
          }

          // Match by field label or fieldId
          const matchedField = flow.fields.find(
            f => (f.label && f.label.trim().toLowerCase() === colClean) ||
                 (f.fieldId && f.fieldId.trim().toLowerCase() === colClean)
          );

          if (matchedField && answers[matchedField.fieldId] !== undefined) {
            return answers[matchedField.fieldId];
          }

          return answers[colName] !== undefined ? answers[colName] : '';
        });

        // Append Row
        const appendUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${sheetNameEncoded}:append?valueInputOption=USER_ENTERED`;
        const appendRes = await fetch(appendUrl, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ values: [row] })
        });

        if (!appendRes.ok) {
          const errData = await appendRes.json();
          throw new Error(errData.error?.message || 'Google Sheets API error');
        }

        logger.info(`[META FLOW SERVICE] Successfully appended flow submission row to Google Sheet: ${spreadsheetId}`);
        return { success: true };
      }

      // Fallback: Webhook URL
      if (fallbackUrl) {
        await axios.post(fallbackUrl, {
          submittedAt: new Date().toISOString(),
          contactPhone,
          contactName,
          flowTitle: flow.title,
          ...answers
        });
        return { success: true };
      }

      return { success: false, message: 'No Google Service Account credentials or Webhook URL configured in Settings.' };
    } catch (err) {
      logger.error(`[META FLOW SERVICE] Failed to append submission to Google Sheet: ${err.message}`);
      return { success: false, error: err.message };
    }
  }
}

module.exports = new MetaFlowService();
