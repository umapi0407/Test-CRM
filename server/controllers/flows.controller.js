const crypto = require('crypto');
const { Workflow, FlowSetting, Setting, AiFlow, WhatsAppFlow, WhatsAppFlowSubmission, Contact, Message } = require('../models');
const metaFlowService = require('../services/metaFlow.service');
const cacheService = require('../services/cache.service');
const logger = require('../utils/logger');

function cleanPrivateKey(key) {
  if (!key) return "";
  let cleaned = key.trim();

  // Strip wrapping quotes
  if (cleaned.startsWith('"') && cleaned.endsWith('"')) {
    cleaned = cleaned.slice(1, -1);
  }
  if (cleaned.startsWith("'") && cleaned.endsWith("'")) {
    cleaned = cleaned.slice(1, -1);
  }

  // Replace literal '\n' strings with actual newlines
  cleaned = cleaned.replace(/\\n/g, "\n");
  cleaned = cleaned.replace(/\r/g, "");

  // Standardize headers
  cleaned = cleaned.replace(/-----BEGIN PRIVATE KEY-----/g, "").replace(/-----END PRIVATE KEY-----/g, "");
  cleaned = cleaned.replace(/-----BEGIN RSA PRIVATE KEY-----/g, "").replace(/-----END RSA PRIVATE KEY-----/g, "");
  
  const base64Body = cleaned.replace(/\s+/g, "");
  return `-----BEGIN PRIVATE KEY-----\n${base64Body}\n-----END PRIVATE KEY-----`;
}

// Helper to authenticate Google Service Account and get an Access Token (OAuth JWT signing)
async function getGoogleAccessToken(clientEmail, privateKey) {
  try {
    if (!clientEmail || !privateKey) {
      throw new Error("Missing clientEmail or privateKey.");
    }

    const header = { alg: "RS256", typ: "JWT" };
    const now = Math.floor(Date.now() / 1000);
    const claim = {
      iss: clientEmail,
      scope: "https://www.googleapis.com/auth/spreadsheets",
      aud: "https://oauth2.googleapis.com/token",
      exp: now + 3600,
      iat: now
    };

    const base64UrlEncode = (obj) => {
      return Buffer.from(JSON.stringify(obj))
        .toString("base64")
        .replace(/=/g, "")
        .replace(/\+/g, "-")
        .replace(/\//g, "_");
    };

    const tokenHeader = base64UrlEncode(header);
    const tokenClaim = base64UrlEncode(claim);
    const formattedPrivateKey = cleanPrivateKey(privateKey);
    const sign = crypto.createSign("RSA-SHA256");
    sign.update(tokenHeader + "." + tokenClaim);
    const signature = sign.sign(formattedPrivateKey, "base64")
      .replace(/=/g, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");

    const jwt = `${tokenHeader}.${tokenClaim}.${signature}`;

    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: jwt
      })
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error_description || data.error || "Failed to authenticate Service Account");
    }
    return data.access_token;
  } catch (err) {
    throw new Error("Google auth error: " + err.message);
  }
}

class FlowsController {
  // GET /api/flows/workflows
  async getWorkflows(req, res) {
    try {
      const list = await Workflow.find({ userId: req.userId }).sort({ createdAt: -1 });
      res.json(list);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  // POST /api/flows/workflows
  async createWorkflow(req, res) {
    try {
      const { name, trigger, type } = req.body;
      if (!name || name.trim() === "") {
        return res.status(400).json({ error: "Workflow name required" });
      }

      const flowType = type === 'schedule' ? 'schedule' : 'bot';
      const actualTrigger = flowType === 'schedule' ? 'schedule_outbound' : (trigger || "hi");

      // Validate trigger keywords uniqueness for bot workflows
      if (flowType === 'bot') {
        const inputTriggers = actualTrigger.split(',').map(t => t.trim().toLowerCase()).filter(t => t.length > 0);
        
        // Self duplication check
        const hasSelfDuplicate = inputTriggers.some((item, index) => inputTriggers.indexOf(item) !== index);
        if (hasSelfDuplicate) {
          return res.status(400).json({ error: "Trigger keywords must be unique to support multiple workflows." });
        }

        // Check uniqueness across other workflows of the same user
        const existingWfs = await Workflow.find({ userId: req.userId, type: 'bot' });
        for (const existingWf of existingWfs) {
          const existingTriggers = (existingWf.trigger || '').split(',').map(t => t.trim().toLowerCase()).filter(t => t.length > 0);
          for (const item of inputTriggers) {
            if (existingTriggers.includes(item)) {
              return res.status(400).json({ error: `The trigger keyword "${item}" is already in use by another workflow.` });
            }
          }
        }
      }

      const initialNodes = flowType === 'schedule' ? {
        "schedule_start": {
          id: "schedule_start",
          type: "schedule",
          schedule: {
            frequency: "daily",
            time: "09:00",
            days: [1, 2, 3, 4, 5],
            dates: [1],
            onceDate: new Date().toISOString().split('T')[0],
            timezone: "Asia/Kolkata",
            isExecuted: false,
            status: "SCHEDULED"
          },
          next: ""
        }
      } : {
        "start": {
          id: "start",
          type: "text",
          text: "Welcome to your new workflow! Connect other nodes to this block.",
          edges: {}
        }
      };

      const requestedActive = req.body.isActive === true;
      if (requestedActive && flowType !== 'schedule') {
        const activeAiFlow = await AiFlow.findOne({ userId: req.userId, isActive: true });
        if (activeAiFlow) {
          return res.status(400).json({ 
            error: "If you want to active this flow, you must be inactive all AI Agent flows." 
          });
        }
      }

      const wf = new Workflow({
        userId: req.userId,
        name: name,
        trigger: actualTrigger,
        triggerRules: Array.isArray(req.body.triggerRules) ? req.body.triggerRules : [],
        isActive: requestedActive,
        type: flowType,
        nodes: initialNodes
      });

      await wf.save();
      res.status(201).json(wf);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  // PUT /api/flows/workflows/:id
  async updateWorkflow(req, res) {
    try {
      const { name, trigger, nodes, isActive } = req.body;
      const wf = await Workflow.findOne({ _id: req.params.id, userId: req.userId });
      
      if (!wf) {
        return res.status(404).json({ error: "Workflow not found or unauthorized" });
      }

      if (isActive === true && !wf.isActive && wf.type !== 'schedule') {
        const activeAiFlow = await AiFlow.findOne({ userId: req.userId, isActive: true });
        if (activeAiFlow) {
          return res.status(400).json({ 
            error: "If you want to active this flow, you must be inactive all AI Agent flows." 
          });
        }
        wf.isActive = true;
      } else if (isActive !== undefined) {
        wf.isActive = isActive;
      }

      if (wf.type === 'bot' && trigger !== undefined && trigger !== wf.trigger) {
        const inputTriggers = trigger.split(',').map(t => t.trim().toLowerCase()).filter(t => t.length > 0);
        
        // Self duplication check
        const hasSelfDuplicate = inputTriggers.some((item, index) => inputTriggers.indexOf(item) !== index);
        if (hasSelfDuplicate) {
          return res.status(400).json({ error: "Trigger keywords must be unique to support multiple workflows." });
        }

        // Check uniqueness across other workflows of the same user
        const existingWfs = await Workflow.find({ userId: req.userId, _id: { $ne: wf._id }, type: 'bot' });
        for (const otherWf of existingWfs) {
          const existingTriggers = (otherWf.trigger || '').split(',').map(t => t.trim().toLowerCase()).filter(t => t.length > 0);
          for (const item of inputTriggers) {
            if (existingTriggers.includes(item)) {
              return res.status(400).json({ error: `The trigger keyword "${item}" is already in use by another workflow.` });
            }
          }
        }
      }

      if (name) wf.name = name;
      if (trigger !== undefined) wf.trigger = trigger;
      if (req.body.triggerRules !== undefined && Array.isArray(req.body.triggerRules)) {
        wf.triggerRules = req.body.triggerRules;
        wf.markModified('triggerRules');
      }
      if (nodes) {
        wf.nodes = nodes;
        // If scheduled workflow, ensure timezone and auto-reactivate if once schedule is configured
        if (wf.type === 'schedule') {
          for (const node of Object.values(wf.nodes || {})) {
            if (node.type === 'schedule' && node.schedule) {
              if (!node.schedule.timezone) node.schedule.timezone = 'Asia/Kolkata';
              if (node.schedule.frequency === 'once') {
                if (wf.isActive || req.body.reactivateSchedule) {
                  node.schedule.isExecuted = false;
                  node.schedule.status = 'SCHEDULED';
                }
              }
            }
          }
        }
      }

      wf.markModified('nodes');
      await wf.save();
      res.json(wf);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  // DELETE /api/flows/workflows/:id
  async deleteWorkflow(req, res) {
    try {
      const result = await Workflow.deleteOne({ _id: req.params.id, userId: req.userId });
      if (result.deletedCount === 0) {
        return res.status(404).json({ error: "Workflow not found or unauthorized" });
      }
      res.json({ message: "Workflow deleted successfully" });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  // POST /api/flows/workflows/:id/toggle
  async toggleWorkflowActive(req, res) {
    try {
      const wf = await Workflow.findOne({ _id: req.params.id, userId: req.userId });
      if (!wf) {
        return res.status(404).json({ error: "Workflow not found" });
      }

      const nextActiveState = !wf.isActive;

      if (nextActiveState && wf.type !== 'schedule') {
        const activeAiFlow = await AiFlow.findOne({ userId: req.userId, isActive: true });
        if (activeAiFlow) {
          return res.status(400).json({ 
            error: "If you want to active this flow, you must be inactive all AI Agent flows." 
          });
        }
      }

      wf.isActive = nextActiveState;

      // When activating a scheduled workflow, reset execution state for once-schedules
      if (nextActiveState && wf.type === 'schedule') {
        const nodes = wf.nodes || {};
        for (const [nodeId, node] of Object.entries(nodes)) {
          if (node.type === 'schedule' && node.schedule) {
            if (node.schedule.frequency === 'once') {
              node.schedule.isExecuted = false;
              node.schedule.status = 'SCHEDULED';
            }
          }
        }
        wf.markModified('nodes');
      }

      await wf.save();

      res.json({ message: "Workflow active status toggled", isActive: wf.isActive });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  // GET /api/flows/settings
  async getFlowSettings(req, res) {
    try {
      let settings = await FlowSetting.findOne({ userId: req.userId });
      if (!settings) {
        settings = new FlowSetting({ userId: req.userId });
        await settings.save();
      }
      res.json(settings);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  // POST /api/flows/settings
  async saveFlowSettings(req, res) {
    try {
      const { googleSheetsUrl, googleSheetsApiKey, googleSheetsServiceAccountEmail, googleSheetsServiceAccountPrivateKey } = req.body;
      
      let settings = await FlowSetting.findOne({ userId: req.userId });
      if (!settings) {
        settings = new FlowSetting({ userId: req.userId });
      }

      settings.googleSheetsUrl = googleSheetsUrl || "";
      settings.googleSheetsApiKey = googleSheetsApiKey || "";
      settings.googleSheetsServiceAccountEmail = googleSheetsServiceAccountEmail || "";
      settings.googleSheetsServiceAccountPrivateKey = googleSheetsServiceAccountPrivateKey || "";

      await settings.save();
      res.json(settings);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  // GET /api/flows/sheets/meta/:spreadsheetId
  async getSpreadsheetMeta(req, res) {
    try {
      let spreadsheetId = req.params.spreadsheetId;
      const sheetsMatch = spreadsheetId.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
      if (sheetsMatch && sheetsMatch[1]) {
        spreadsheetId = sheetsMatch[1];
      }

      const flowSetting = await FlowSetting.findOne({ userId: req.userId });
      const saEmail = flowSetting?.googleSheetsServiceAccountEmail || process.env.GOOGLE_SHEETS_SERVICE_ACCOUNT_EMAIL || process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
      const saPrivateKey = flowSetting?.googleSheetsServiceAccountPrivateKey || process.env.GOOGLE_SHEETS_SERVICE_ACCOUNT_PRIVATE_KEY || process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;
      const apiKey = flowSetting?.googleSheetsApiKey || process.env.GOOGLE_SHEETS_API_KEY;

      let url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`;
      let headers = {};

      if (saEmail && saPrivateKey) {
        const token = await getGoogleAccessToken(saEmail, saPrivateKey);
        headers["Authorization"] = `Bearer ${token}`;
      } else if (apiKey) {
        url += `?key=${apiKey}`;
      } else {
        return res.status(400).json({ error: "Google Sheets connection parameters not configured in flows settings." });
      }

      const response = await fetch(url, { headers });
      const data = await response.json();

      if (!response.ok) {
        return res.status(response.status).json({ error: data.error?.message || "Failed to fetch spreadsheet. Verify Spreadsheet ID and API configuration." });
      }

      const sheetNames = (data.sheets || []).map(s => s.properties.title);
      res.json({ sheets: sheetNames });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  // GET /api/flows/sheets/columns/:spreadsheetId/:sheetName
  async getSpreadsheetColumns(req, res) {
    try {
      let spreadsheetId = req.params.spreadsheetId;
      const sheetsMatch = spreadsheetId.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
      if (sheetsMatch && sheetsMatch[1]) {
        spreadsheetId = sheetsMatch[1];
      }

      const flowSetting = await FlowSetting.findOne({ userId: req.userId });
      const saEmail = flowSetting?.googleSheetsServiceAccountEmail || process.env.GOOGLE_SHEETS_SERVICE_ACCOUNT_EMAIL || process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
      const saPrivateKey = flowSetting?.googleSheetsServiceAccountPrivateKey || process.env.GOOGLE_SHEETS_SERVICE_ACCOUNT_PRIVATE_KEY || process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;
      const apiKey = flowSetting?.googleSheetsApiKey || process.env.GOOGLE_SHEETS_API_KEY;

      const sheetNameEncoded = encodeURIComponent(req.params.sheetName);
      let url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${sheetNameEncoded}!A1:Z1`;
      let headers = {};

      if (saEmail && saPrivateKey) {
        const token = await getGoogleAccessToken(saEmail, saPrivateKey);
        headers["Authorization"] = `Bearer ${token}`;
      } else if (apiKey) {
        url += `?key=${apiKey}`;
      } else {
        return res.status(400).json({ error: "Google Sheets connection parameters not configured in flows settings." });
      }

      const response = await fetch(url, { headers });
      const data = await response.json();

      if (!response.ok) {
        return res.status(response.status).json({ error: data.error?.message || "Failed to fetch columns. Ensure sheet contains headers in Row 1." });
      }

      const columns = data.values?.[0] || [];
      res.json({ columns });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  // GET /api/flows/sheets/data/:spreadsheetId/:sheetName
  async getSpreadsheetData(req, res) {
    try {
      const flowSetting = await FlowSetting.findOne({ userId: req.userId });
      const saEmail = flowSetting?.googleSheetsServiceAccountEmail;
      const saPrivateKey = flowSetting?.googleSheetsServiceAccountPrivateKey;
      const apiKey = flowSetting?.googleSheetsApiKey;

      const sheetNameEncoded = encodeURIComponent(req.params.sheetName);
      let url = `https://sheets.googleapis.com/v4/spreadsheets/${req.params.spreadsheetId}/values/${sheetNameEncoded}!A1:Z50`;
      let headers = {};

      if (saEmail && saPrivateKey) {
        const token = await getGoogleAccessToken(saEmail, saPrivateKey);
        headers["Authorization"] = `Bearer ${token}`;
      } else if (apiKey) {
        url += `?key=${apiKey}`;
      } else {
        return res.status(400).json({ error: "Google Sheets connection parameters not configured in flows settings." });
      }

      const response = await fetch(url, { headers });
      const data = await response.json();

      if (!response.ok) {
        return res.status(response.status).json({ error: data.error?.message || "Failed to fetch spreadsheet data." });
      }

      const rawValues = data.values || [];
      const headersList = rawValues[0] || [];
      const rows = [];

      for (let i = 1; i < rawValues.length; i++) {
        const rowObj = {};
        const rowArr = rawValues[i];
        headersList.forEach((h, colIdx) => {
          rowObj[h] = rowArr[colIdx] !== undefined ? rowArr[colIdx] : "";
        });
        rows.push(rowObj);
      }

      res.json({ headers: headersList, rows, totalRows: rows.length });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  // POST /api/flows/http-test
  async testHttpRequest(req, res) {
    try {
      const {
        method = 'GET',
        url,
        authType = 'none',
        authUsername,
        authPassword,
        authToken,
        customHeaderName,
        customHeaderValue,
        sendQueryParams,
        queryParams = [],
        sendHeaders,
        headers = [],
        sendBody,
        contentType = 'JSON',
        specifyBody = 'JSON',
        bodyJson,
        bodyFields = []
      } = req.body;

      if (!url || !url.trim()) {
        return res.status(400).json({ error: 'URL is required for HTTP Request' });
      }

      let requestUrl = url.trim();

      // Query Params
      if (sendQueryParams && queryParams.length > 0) {
        try {
          const urlObj = new URL(requestUrl);
          queryParams.forEach(({ key, value }) => {
            if (key && key.trim()) {
              urlObj.searchParams.append(key.trim(), value || '');
            }
          });
          requestUrl = urlObj.toString();
        } catch (e) {
          // If URL fails native URL constructor, append fallback
          const sep = requestUrl.includes('?') ? '&' : '?';
          const queryStr = queryParams
            .filter(q => q.key && q.key.trim())
            .map(q => `${encodeURIComponent(q.key.trim())}=${encodeURIComponent(q.value || '')}`)
            .join('&');
          if (queryStr) requestUrl += sep + queryStr;
        }
      }

      // Headers
      const reqHeaders = {};
      if (sendHeaders && headers.length > 0) {
        headers.forEach(({ key, value }) => {
          if (key && key.trim()) {
            reqHeaders[key.trim()] = value || '';
          }
        });
      }

      // Auth
      if (authType === 'basic' && authUsername) {
        const credentials = Buffer.from(`${authUsername}:${authPassword || ''}`).toString('base64');
        reqHeaders['Authorization'] = `Basic ${credentials}`;
      } else if (authType === 'bearer' && authToken) {
        reqHeaders['Authorization'] = `Bearer ${authToken}`;
      } else if (authType === 'custom_header' && customHeaderName) {
        reqHeaders[customHeaderName] = customHeaderValue || '';
      }

      // Body
      let bodyData = undefined;
      if (sendBody && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method.toUpperCase())) {
        if (contentType === 'JSON') {
          reqHeaders['Content-Type'] = 'application/json';
          if (specifyBody === 'JSON' && bodyJson) {
            bodyData = bodyJson;
          } else if (specifyBody === 'Fields' && bodyFields.length > 0) {
            const bodyObj = {};
            bodyFields.forEach(({ key, value }) => {
              if (key && key.trim()) bodyObj[key.trim()] = value || '';
            });
            bodyData = JSON.stringify(bodyObj);
          }
        } else if (contentType === 'Form-Urlencoded') {
          reqHeaders['Content-Type'] = 'application/x-www-form-urlencoded';
          const params = new URLSearchParams();
          if (specifyBody === 'Fields' && bodyFields.length > 0) {
            bodyFields.forEach(({ key, value }) => {
              if (key && key.trim()) params.append(key.trim(), value || '');
            });
          } else if (bodyJson) {
            try {
              const parsed = JSON.parse(bodyJson);
              Object.keys(parsed).forEach(k => params.append(k, parsed[k]));
            } catch (e) {
              params.append('body', bodyJson);
            }
          }
          bodyData = params.toString();
        } else {
          bodyData = bodyJson || '';
        }
      }

      const startTime = Date.now();
      const response = await fetch(requestUrl, {
        method: method.toUpperCase(),
        headers: reqHeaders,
        body: bodyData
      });

      const responseTimeMs = Date.now() - startTime;
      const responseStatus = response.status;
      const responseStatusText = response.statusText;

      let responseData;
      const responseText = await response.text();
      try {
        responseData = JSON.parse(responseText);
      } catch (e) {
        responseData = responseText;
      }

      const resHeaders = {};
      response.headers.forEach((val, key) => {
        resHeaders[key] = val;
      });

      return res.json({
        success: response.ok,
        status: responseStatus,
        statusText: responseStatusText,
        responseTimeMs,
        headers: resHeaders,
        data: responseData
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        error: err.message
      });
    }
  }

  // POST /api/flows/mongodb/test-connection
  async testMongoDbConnection(req, res) {
    const { MongoClient } = require('mongoose').mongo;
    const { buildMongoUri } = require('../utils/externalMongoPool');
    const config = req.body || {};
    const uri = buildMongoUri(config);

    let client;
    try {
      client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
      await client.connect();
      const db = client.db(config.database || undefined);
      const pingResult = await db.command({ ping: 1 });
      await client.close();

      return res.json({
        success: true,
        message: "Successfully connected to MongoDB Atlas!",
        pingResult
      });
    } catch (err) {
      if (client) {
        try { await client.close(); } catch (_) {}
      }
      return res.status(400).json({ success: false, error: err.message });
    }
  }

  // GET /api/flows/dialer?phone=+15556549046
  handlePhoneDialerRedirect(req, res) {
    let rawPhone = req.query.phone || "";
    let cleanPhone = rawPhone.replace(/[^\d+]/g, '');

    if (cleanPhone && !cleanPhone.startsWith('+') && cleanPhone.length > 5) {
      cleanPhone = '+' + cleanPhone;
    }

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Connecting Phone Call...</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; text-align: center; padding: 40px 20px; background: #f8fafc; color: #1e293b; }
    .card { background: #ffffff; border-radius: 20px; padding: 36px 24px; max-width: 380px; margin: 40px auto; box-shadow: 0 10px 30px rgba(0,0,0,0.08); border: 1px solid rgba(0,0,0,0.06); }
    .icon { font-size: 48px; margin-bottom: 12px; }
    h2 { margin: 0 0 8px 0; font-size: 20px; color: #0f172a; }
    p { margin: 0 0 20px 0; font-size: 14px; color: #64748b; }
    .phone-number { display: block; font-size: 18px; font-weight: 700; color: #2563eb; margin: 12px 0 24px 0; letter-spacing: 0.5px; }
    .btn { display: block; background: #2563eb; color: #ffffff; padding: 14px 24px; border-radius: 12px; text-decoration: none; font-weight: 700; font-size: 15px; box-shadow: 0 4px 14px rgba(37,99,235,0.3); }
  </style>
</head>
<body>
  <div class="card">
    <div class="icon">📞</div>
    <h2>Opening Phone Dialer</h2>
    <p>Connecting call to:</p>
    <span class="phone-number">${cleanPhone || 'Support Number'}</span>
    <a href="tel:${cleanPhone}" class="btn">Tap to Call Now</a>
  </div>
  <script>
    if ("${cleanPhone}") {
      window.location.href = "tel:${cleanPhone}";
    }
  </script>
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html');
    return res.status(200).send(html);
  }

  /**
   * Upload media file (Image, Document, Video, Audio) for Workflow nodes (e.g. Send Template header).
   * Permanently saves file in server/uploads directory so it can be reused across all flow executions.
   */
  async uploadWorkflowMedia(req, res) {
    try {
      if (!req.file) {
        return res.status(400).json({ success: false, message: 'No file uploaded' });
      }

      const { getPublicBaseUrl } = require('../utils/urlHelper');
      const publicBaseUrl = await getPublicBaseUrl(req);
      const relativeUrl = `/uploads/${req.file.filename}`;
      const absoluteUrl = `${publicBaseUrl}${relativeUrl}`;

      logger.info(`[WORKFLOW MEDIA] File uploaded successfully: ${req.file.originalname} -> ${req.file.filename}`);

      return res.status(200).json({
        success: true,
        fileUrl: absoluteUrl,
        relativeUrl: relativeUrl,
        fileName: req.file.originalname,
        storedFileName: req.file.filename,
        fileSize: req.file.size,
        mimeType: req.file.mimetype
      });
    } catch (err) {
      logger.error(`[WORKFLOW MEDIA UPLOAD ERROR] ${err.message}`);
      return res.status(500).json({ success: false, message: err.message || 'File upload failed' });
    }
  }

  /**
   * Import remote media URL, save it permanently on server in /uploads, and return persistent local file URL.
   */
  async importWorkflowMediaUrl(req, res) {
    try {
      const { url, fileName: customFileName } = req.body;
      if (!url || !url.startsWith('http')) {
        return res.status(400).json({ success: false, message: 'Valid HTTP/HTTPS media URL is required' });
      }

      const axios = require('axios');
      const path = require('path');
      const fs = require('fs');
      const { getPublicBaseUrl } = require('../utils/urlHelper');

      logger.info(`[WORKFLOW MEDIA IMPORT] Downloading remote media: ${url}`);
      const downloadRes = await axios.get(url, { responseType: 'arraybuffer', timeout: 25000 });
      const contentType = downloadRes.headers['content-type'] || 'application/octet-stream';

      const urlBaseName = decodeURIComponent(url.split('/').pop().split('?')[0]) || 'media_file';
      const cleanName = (customFileName || urlBaseName).replace(/[^a-zA-Z0-9.-]/g, '_');
      const uniqueFilename = `${Date.now()}_${cleanName}`;
      const uploadsDir = path.join(__dirname, '..', 'uploads');
      if (!fs.existsSync(uploadsDir)) {
        fs.mkdirSync(uploadsDir, { recursive: true });
      }

      const targetPath = path.join(uploadsDir, uniqueFilename);
      fs.writeFileSync(targetPath, Buffer.from(downloadRes.data));

      const publicBaseUrl = await getPublicBaseUrl(req);
      const relativeUrl = `/uploads/${uniqueFilename}`;
      const absoluteUrl = `${publicBaseUrl}${relativeUrl}`;

      return res.status(200).json({
        success: true,
        fileUrl: absoluteUrl,
        relativeUrl: relativeUrl,
        fileName: cleanName,
        storedFileName: uniqueFilename,
        mimeType: contentType
      });
    } catch (err) {
      logger.error(`[WORKFLOW MEDIA IMPORT ERROR] ${err.message}`);
      return res.status(500).json({ success: false, message: err.message || 'Failed to download and store media' });
    }
  }

  // ==========================================
  // WHATSAPP FLOWS (NATIVE INTERACTIVE FORMS)
  // ==========================================

  // GET /api/flows/native
  async getWhatsAppFlows(req, res) {
    try {
      const flows = await WhatsAppFlow.find({ userId: req.userId }).sort({ updatedAt: -1 });
      res.json({ success: true, flows });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  // GET /api/flows/native/:id
  async getWhatsAppFlowById(req, res) {
    try {
      const flow = await WhatsAppFlow.findOne({ _id: req.params.id, userId: req.userId });
      if (!flow) return res.status(404).json({ success: false, error: 'Flow not found' });
      res.json({ success: true, flow });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  // POST /api/flows/native
  async createWhatsAppFlow(req, res) {
    try {
      const {
        name,
        title,
        description,
        ctaText,
        headerText,
        bodyText,
        footerText,
        categories,
        fields,
        googleSheets
      } = req.body;

      if (!name || !name.trim()) {
        return res.status(400).json({ success: false, error: 'Flow name is required' });
      }

      const cleanName = name.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 50);

      const existing = await WhatsAppFlow.findOne({ userId: req.userId, name: cleanName });
      if (existing) {
        return res.status(400).json({ success: false, error: 'A flow with this identifier name already exists' });
      }

      const flow = new WhatsAppFlow({
        userId: req.userId,
        name: cleanName,
        title: title || 'Basic Information',
        description: description || '',
        ctaText: ctaText || 'Open Form',
        headerText: headerText || title || 'Basic Information',
        bodyText: bodyText || 'Please tap below to provide your details.',
        footerText: footerText || '',
        categories: categories || ['LEAD_GENERATION'],
        fields: fields || [],
        googleSheets: googleSheets || { enabled: false }
      });

      await flow.save();
      res.status(201).json({ success: true, flow });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  // PUT /api/flows/native/:id
  async updateWhatsAppFlow(req, res) {
    try {
      const flow = await WhatsAppFlow.findOne({ _id: req.params.id, userId: req.userId });
      if (!flow) return res.status(404).json({ success: false, error: 'Flow not found' });

      const {
        title,
        description,
        ctaText,
        headerText,
        bodyText,
        footerText,
        categories,
        fields,
        googleSheets
      } = req.body;

      if (title !== undefined) flow.title = title;
      if (description !== undefined) flow.description = description;
      if (ctaText !== undefined) flow.ctaText = ctaText;
      if (headerText !== undefined) flow.headerText = headerText;
      if (bodyText !== undefined) flow.bodyText = bodyText;
      if (footerText !== undefined) flow.footerText = footerText;
      if (categories !== undefined) flow.categories = categories;
      if (fields !== undefined) flow.fields = fields;
      if (googleSheets !== undefined) flow.googleSheets = googleSheets;

      await flow.save();
      res.json({ success: true, flow });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  // DELETE /api/flows/native/:id
  async deleteWhatsAppFlow(req, res) {
    try {
      const result = await WhatsAppFlow.deleteOne({ _id: req.params.id, userId: req.userId });
      if (result.deletedCount === 0) {
        return res.status(404).json({ success: false, error: 'Flow not found' });
      }
      res.json({ success: true, message: 'Flow deleted successfully' });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  // POST /api/flows/native/:id/publish
  async publishWhatsAppFlow(req, res) {
    try {
      const flow = await WhatsAppFlow.findOne({ _id: req.params.id, userId: req.userId });
      if (!flow) return res.status(404).json({ success: false, error: 'Flow not found' });

      const setting = await Setting.findOne({ userId: req.userId });
      if (!setting || !setting.accessToken || !setting.businessAccountId) {
        return res.status(400).json({ success: false, error: 'Meta Business Account credentials not found in Settings' });
      }

      const { metaFlowId, flowJson } = await metaFlowService.createAndPublishOnMeta({ setting, flow });

      flow.metaFlowId = metaFlowId;
      flow.metaFlowJson = flowJson;
      flow.status = 'PUBLISHED';
      await flow.save();

      res.json({
        success: true,
        message: 'Flow successfully published to Meta WhatsApp!',
        flow
      });
    } catch (err) {
      logger.error(`[FLOW CONTROLLER] Error publishing flow: ${err.message}`);
      res.status(500).json({ success: false, error: err.message });
    }
  }

  // POST /api/flows/native/:id/unpublish
  async unpublishWhatsAppFlow(req, res) {
    try {
      const flow = await WhatsAppFlow.findOne({ _id: req.params.id, userId: req.userId });
      if (!flow) return res.status(404).json({ success: false, error: 'Flow not found' });

      const setting = await Setting.findOne({ userId: req.userId });
      if (setting && setting.accessToken && flow.metaFlowId) {
        await metaFlowService.deprecateFlowOnMeta({ setting, metaFlowId: flow.metaFlowId });
      }

      flow.status = 'DRAFT';
      await flow.save();

      res.json({
        success: true,
        message: 'Flow successfully unpublished and set to Draft/Inactive',
        flow
      });
    } catch (err) {
      logger.error(`[FLOW CONTROLLER] Error unpublishing flow: ${err.message}`);
      res.status(500).json({ success: false, error: err.message });
    }
  }

  // POST /api/flows/native/:id/toggle-status
  async toggleWhatsAppFlowStatus(req, res) {
    try {
      const flow = await WhatsAppFlow.findOne({ _id: req.params.id, userId: req.userId });
      if (!flow) return res.status(404).json({ success: false, error: 'Flow not found' });

      if (flow.status === 'PUBLISHED') {
        const setting = await Setting.findOne({ userId: req.userId });
        if (setting && setting.accessToken && flow.metaFlowId) {
          await metaFlowService.deprecateFlowOnMeta({ setting, metaFlowId: flow.metaFlowId });
        }
        flow.status = 'DRAFT';
      } else {
        const setting = await Setting.findOne({ userId: req.userId });
        if (!setting || !setting.accessToken || !setting.businessAccountId) {
          return res.status(400).json({ success: false, error: 'Meta Business Account credentials not found in Settings' });
        }
        const { metaFlowId, flowJson } = await metaFlowService.createAndPublishOnMeta({ setting, flow });
        flow.metaFlowId = metaFlowId;
        flow.metaFlowJson = flowJson;
        flow.status = 'PUBLISHED';
      }

      await flow.save();
      res.json({
        success: true,
        message: `Flow status changed to ${flow.status}`,
        flow
      });
    } catch (err) {
      logger.error(`[FLOW CONTROLLER] Error toggling flow status: ${err.message}`);
      res.status(500).json({ success: false, error: err.message });
    }
  }

  // POST /api/flows/native/:id/send
  async sendWhatsAppFlowToContact(req, res) {
    try {
      const flow = await WhatsAppFlow.findOne({ _id: req.params.id, userId: req.userId });
      if (!flow) return res.status(404).json({ success: false, error: 'Flow not found' });

      if (flow.status !== 'PUBLISHED' || !flow.metaFlowId) {
        return res.status(400).json({ success: false, error: 'Please publish this Flow to Meta WhatsApp before sending it.' });
      }

      const { phone, customHeader, customBody, customCta } = req.body;
      if (!phone) return res.status(400).json({ success: false, error: 'Target phone number is required' });

      const setting = await Setting.findOne({ userId: req.userId });
      if (!setting || !setting.accessToken || !setting.phoneNumberId) {
        return res.status(400).json({ success: false, error: 'Meta Phone settings not configured' });
      }

      const cleanPhone = phone.toString().replace(/\D/g, '');
      const flowToken = `flow_tok_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;

      const { metaMessageId } = await metaFlowService.sendFlowMessage({
        setting,
        phone: cleanPhone,
        flow,
        flowToken,
        customHeader,
        customBody,
        customCta
      });

      // Save as outgoing message in CRM
      const headerText = customHeader || flow.headerText || flow.title;
      const bodyText = customBody || flow.bodyText || 'Please tap below to provide your details.';
      const cta = customCta || flow.ctaText || 'Open Form';

      const outgoingContent = `[FORM: ${headerText}]\n${bodyText}\n🔘 [Button: ${cta}]`;

      const msg = new Message({
        userId: req.userId,
        contactPhone: cleanPhone,
        direction: 'OUTGOING',
        type: 'TEXT',
        content: outgoingContent,
        metaMessageId: metaMessageId || null,
        status: 'SENT',
        createdAt: new Date()
      });
      await msg.save();

      const flowContact = await Contact.findOne({ userId: req.userId, phone: cleanPhone }).lean();
      await cacheService.syncMessageToChatCache({
        userId: req.userId,
        phone: cleanPhone,
        contact: flowContact,
        message: msg,
        unreadCount: 0
      });

      // Emit socket event if io is available
      const io = req.app?.get('io');
      if (io) {
        io.to(`user_${req.userId}`).emit('message', msg);
        io.to(`user_${req.userId}`).emit('new_message', msg);
      }

      res.json({
        success: true,
        message: 'Flow sent successfully to contact!',
        metaMessageId,
        flowToken,
        messageRecord: msg
      });
    } catch (err) {
      logger.error(`[FLOW CONTROLLER] Error sending flow: ${err.message}`);
      res.status(500).json({ success: false, error: err.message });
    }
  }

  // GET /api/flows/native/:id/submissions
  async getWhatsAppFlowSubmissions(req, res) {
    try {
      const flow = await WhatsAppFlow.findOne({ _id: req.params.id, userId: req.userId });
      if (!flow) return res.status(404).json({ success: false, error: 'Flow not found' });

      const submissions = await WhatsAppFlowSubmission.find({
        userId: req.userId,
        $or: [
          { flowId: flow._id },
          { metaFlowId: flow.metaFlowId }
        ]
      }).sort({ submittedAt: -1 }).limit(100);

      res.json({ success: true, submissions });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }
}

module.exports = new FlowsController();

