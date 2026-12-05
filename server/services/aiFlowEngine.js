const axios = require('axios');
const path = require('path');
const fs = require('fs');
const { AiFlow, AiExecutionLog, AiSession, WorkflowSession } = require('../models');
const logger = require('../utils/logger');
const crypto = require('crypto');

const AI_SESSION_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes conversational inactivity window

/**
 * Checks if an AI conversation session is currently active for a contact
 */
exports.isAiSessionActive = async (userId, contactPhone) => {
  try {
    const session = await AiSession.findOne({ userId, contactPhone });
    if (!session) return false;
    const elapsed = Date.now() - new Date(session.lastInteraction).getTime();
    if (elapsed > AI_SESSION_TIMEOUT_MS) {
      await AiSession.deleteOne({ _id: session._id });
      return false;
    }
    return true;
  } catch (err) {
    logger.error(`[AI SESSION ERROR] Error checking session: ${err.message}`);
    return false;
  }
};

/**
 * Clear/delete AI session for a contact
 */
exports.clearAiSession = async (userId, contactPhone) => {
  try {
    await AiSession.deleteMany({ userId, contactPhone });
    logger.info(`[AI SESSION] Cleared AI session for contact: ${contactPhone}`);
  } catch (err) {
    logger.error(`[AI SESSION ERROR] Error clearing session: ${err.message}`);
  }
};

/**
 * Update/upsert AI session for a contact
 */
exports.updateAiSession = async (userId, contactPhone, flowId = null) => {
  try {
    await AiSession.findOneAndUpdate(
      { userId, contactPhone },
      { lastInteraction: new Date(), flowId },
      { upsert: true, new: true }
    );
    logger.info(`[AI SESSION] Active AI session refreshed for contact: ${contactPhone}`);
  } catch (err) {
    logger.error(`[AI SESSION ERROR] Error updating session: ${err.message}`);
  }
};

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

// Helper to authenticate Google Service Account and get an Access Token using RS256 JWT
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
    logger.error("[AI FLOW ENGINE] Google auth error: " + err.message);
    throw new Error("Google auth error: " + err.message);
  }
}

const replaceVariables = (str, ctx) => {
  if (!str) return "";
  return str.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (match, key) => {
    if (ctx && ctx[key] !== undefined && ctx[key] !== null && String(ctx[key]).trim() !== "") {
      return String(ctx[key]);
    }
    // Smart fallbacks if requested key is missing or empty
    if (key === 'ai_response') {
      if (ctx && ctx.transcribed_text) return String(ctx.transcribed_text);
      if (ctx && ctx.message) return String(ctx.message);
      if (ctx && ctx.vision_response) return String(ctx.vision_response);
    }
    if (key === 'transcribed_text') {
      if (ctx && ctx.message) return String(ctx.message);
      if (ctx && ctx.ai_response) return String(ctx.ai_response);
    }
    if (key === 'message') {
      if (ctx && ctx.transcribed_text) return String(ctx.transcribed_text);
      if (ctx && ctx.ai_response) return String(ctx.ai_response);
    }
    if (key === 'image_url') {
      if (ctx && ctx.file_url) return String(ctx.file_url);
    }
    return match;
  });
};

async function executeGoogleSheetsWrite(toolNode, args, context, userId) {
  const data = toolNode.data || {};
  const spreadsheetId = data.googleSheets?.spreadsheetId;
  const sheetName = data.googleSheets?.sheetName || "Sheet1";
  const mappings = data.googleSheets?.mappings || {};

  if (!spreadsheetId) {
    throw new Error("Missing Spreadsheet ID");
  }

  const { FlowSetting } = require('../models');
  const credentials = await FlowSetting.findOne({ userId });

  if (!credentials) {
    throw new Error("Google Sheets credentials not found in CRM settings.");
  }

  let written = false;

  // Method A: Direct Google Sheets API append via Service Account
  if (credentials.googleSheetsServiceAccountEmail && credentials.googleSheetsServiceAccountPrivateKey) {
    try {
      const token = await getGoogleAccessToken(
        credentials.googleSheetsServiceAccountEmail,
        credentials.googleSheetsServiceAccountPrivateKey
      );

      // Get columns list in Row 1
      const sheetNameEncoded = encodeURIComponent(sheetName);
      const getUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${sheetNameEncoded}!A1:Z1`;
      const getRes = await axios.get(getUrl, {
        headers: { "Authorization": `Bearer ${token}` }
      });

      if (getRes.status === 200) {
        const headersList = getRes.data.values?.[0] || [];
        const rowValues = [];

        if (headersList.length > 0) {
          headersList.forEach(headerName => {
            // First use dynamic argument from LLM if provided,
            // otherwise resolve from pre-configured template mapping.
            let val = args[headerName];
            if (val === undefined) {
              const templateVal = mappings[headerName] || "";
              val = replaceVariables(templateVal, context);
            }
            rowValues.push(val);
          });

          // Append row
          const appendUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${sheetNameEncoded}:append?valueInputOption=USER_ENTERED`;
          const appendRes = await axios.post(appendUrl, {
            range: sheetName,
            majorDimension: "ROWS",
            values: [rowValues]
          }, {
            headers: {
              "Authorization": `Bearer ${token}`,
              "Content-Type": "application/json"
            }
          });

          if (appendRes.status === 200) {
            logger.info(`[AI FLOW ENGINE] Google Sheets appended row via Service Account successfully!`);
            written = true;
          }
        }
      }
    } catch (err) {
      const errMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[AI FLOW ENGINE] Direct Google Sheets service account write error: ${errMsg}`);
    }
  }

  // Method B: Webapp Webhook URL fallback
  if (!written && credentials.googleSheetsUrl) {
    try {
      const dataToSend = {};
      if (mappings) {
        Object.keys(mappings).forEach(columnHeader => {
          let val = args[columnHeader];
          if (val === undefined) {
            const templateVal = mappings[columnHeader] || "";
            val = replaceVariables(templateVal, context);
          }
          dataToSend[columnHeader] = val;
        });
      }

      const webhookRes = await axios.post(credentials.googleSheetsUrl, dataToSend, {
        timeout: 10000
      });
      if (webhookRes.status === 200) {
        logger.info(`[AI FLOW ENGINE] Google Sheets webhook POST sent successfully!`);
        written = true;
      }
    } catch (err) {
      logger.error(`[AI FLOW ENGINE] Google Sheets webhook fallback error: ${err.message}`);
    }
  }

  if (!written) {
    throw new Error("Failed to write to Google Sheets using direct API and fallback webhook.");
  }

  return { success: true, rowAppended: true };
}

async function executeGoogleSheetsRead(toolNode, args, userId) {
  const data = toolNode.data || {};
  const spreadsheetId = data.googleSheets?.spreadsheetId;
  const sheetName = data.googleSheets?.sheetName || "Sheet1";

  if (!spreadsheetId) {
    throw new Error("Missing Spreadsheet ID");
  }

  const { FlowSetting } = require('../models');
  const credentials = await FlowSetting.findOne({ userId });

  if (!credentials) {
    throw new Error("Google Sheets credentials not found in CRM settings.");
  }

  const rawQuery = (args?.searchQuery || args?.query || args?.item || args?.keyword || "").toString().trim();
  const cleanQuery = rawQuery.toLowerCase();
  logger.info(`[AI FLOW ENGINE] Reading Google Sheets (${sheetName}) for search query: "${cleanQuery}"`);

  let rawValues = [];

  // Method A: Direct Google Sheets API via Service Account
  if (credentials.googleSheetsServiceAccountEmail && credentials.googleSheetsServiceAccountPrivateKey) {
    try {
      const token = await getGoogleAccessToken(
        credentials.googleSheetsServiceAccountEmail,
        credentials.googleSheetsServiceAccountPrivateKey
      );

      const sheetNameEncoded = encodeURIComponent(sheetName);
      const getUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${sheetNameEncoded}!A1:Z500`;
      const getRes = await axios.get(getUrl, {
        headers: { "Authorization": `Bearer ${token}` }
      });

      if (getRes.status === 200) {
        rawValues = getRes.data.values || [];
      }
    } catch (err) {
      const errMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[AI FLOW ENGINE] Google Sheets direct read error: ${errMsg}`);
    }
  }

  // Method B: Direct via API Key
  if (rawValues.length === 0 && credentials.googleSheetsApiKey) {
    try {
      const sheetNameEncoded = encodeURIComponent(sheetName);
      const getUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${sheetNameEncoded}!A1:Z500?key=${credentials.googleSheetsApiKey}`;
      const getRes = await axios.get(getUrl);
      if (getRes.status === 200) {
        rawValues = getRes.data.values || [];
      }
    } catch (err) {
      logger.error(`[AI FLOW ENGINE] Google Sheets API Key read error: ${err.message}`);
    }
  }

  if (rawValues.length === 0) {
    return {
      found: false,
      message: "No data could be retrieved from the Google Sheet. Ensure sheet has data and service account has access."
    };
  }

  const headers = rawValues[0] || [];
  const allRows = [];

  for (let i = 1; i < rawValues.length; i++) {
    const rowArr = rawValues[i];
    if (!rowArr || rowArr.length === 0 || rowArr.every(cell => !cell || cell.toString().trim() === '')) {
      continue;
    }
    const rowObj = {};
    headers.forEach((h, idx) => {
      rowObj[h] = rowArr[idx] !== undefined ? rowArr[idx].toString().trim() : "";
    });
    allRows.push(rowObj);
  }

  if (allRows.length === 0) {
    return {
      found: false,
      headers,
      message: "The Google Sheet headers were found, but there are no data rows."
    };
  }

  // If searchQuery is empty, 'all', '*', or general catalog keywords, return top rows
  const isBroadQuery = !cleanQuery || ['all', '*', 'list', 'catalog', 'products', 'phones', 'mobiles', 'items', 'show'].includes(cleanQuery);
  if (isBroadQuery) {
    return {
      found: true,
      headers,
      totalRowsFound: allRows.length,
      rows: allRows.slice(0, 30),
      hint: "Here are the records from the spreadsheet. Use this data to answer the user's question with exact prices and details."
    };
  }

  // Enhanced Smart Keyword Matching
  const queryNoSpaces = cleanQuery.replace(/\s+/g, '');
  const tokens = cleanQuery.split(/\s+/).filter(t => t.length > 1); // ignore single chars like "i" in "i phone"

  const scoredRows = [];

  allRows.forEach(row => {
    const rowValues = Object.values(row).map(v => (v || "").toString().toLowerCase());
    const rowString = rowValues.join(" ");
    const rowStringNoSpaces = rowString.replace(/\s+/g, '');

    let score = 0;

    // 1. Exact phrase match in entire row
    if (rowString.includes(cleanQuery)) {
      score += 15;
    }

    // 2. Exact match without spaces (e.g., "i phone" matches "iphone" or "iphone 16")
    if (queryNoSpaces.length >= 3 && rowStringNoSpaces.includes(queryNoSpaces)) {
      score += 12;
    }

    // 3. Match against Brand / Company / Model / Product Name headers specifically
    for (const [key, val] of Object.entries(row)) {
      const k = key.toLowerCase();
      const v = (val || "").toString().toLowerCase();
      const vNoSpaces = v.replace(/\s+/g, '');

      if (k.includes('company') || k.includes('brand') || k.includes('model') || k.includes('product') || k.includes('name') || k.includes('item')) {
        if (v.includes(cleanQuery) || cleanQuery.includes(v)) {
          score += 10;
        }
        if (queryNoSpaces.length >= 3 && (vNoSpaces.includes(queryNoSpaces) || queryNoSpaces.includes(vNoSpaces))) {
          score += 10;
        }
      }
    }

    // 4. Token matches (e.g. "iPhone", "Pro", "256GB")
    tokens.forEach(tok => {
      if (rowString.includes(tok)) {
        score += 4;
      }
    });

    if (score > 0) {
      scoredRows.push({ row, score });
    }
  });

  // Sort by highest match score
  scoredRows.sort((a, b) => b.score - a.score);
  const matchedRows = scoredRows.map(item => item.row);

  return {
    found: false,
    searchQuery: rawQuery,
    headers,
    availableItemsCount: allRows.length,
    sampleAvailableRows: allRows.slice(0, 10),
    message: `No exact row matching '${rawQuery}' was found in the sheet. You can mention what items, models, or brands are available based on the sample rows.`
  };
}

const { getPooledMongoDb, evictPooledMongoClient } = require('../utils/externalMongoPool');

async function getMongoDbConnection(mongoDbAtlasConfig) {
  return await getPooledMongoDb(mongoDbAtlasConfig);
}

async function executeMongoDbAtlasRead(toolNode, args, userId) {
  const data = toolNode.data || {};
  const config = data.mongoDbAtlas || {};
  const collectionName = config.collection;

  if (!collectionName) {
    throw new Error("Missing MongoDB Collection Name");
  }

  const rawQuery = (args?.searchQuery || args?.query || args?.search || "").toString().trim();
  const limit = Math.min(parseInt(args?.limit || config.limit || 4, 10), 20);
  const textKey = config.metadataField || 'text';

  logger.info(`[AI FLOW ENGINE] Querying MongoDB Atlas collection "${collectionName}" for search term: "${rawQuery}"`);

  let pooledUri = null;
  try {
    const conn = await getMongoDbConnection(config);
    const db = conn.db;
    pooledUri = conn.uri;

    const collection = db.collection(collectionName);
    let docs = [];

    if (rawQuery && rawQuery !== '*' && rawQuery.toLowerCase() !== 'all') {
      const sanitizedQuery = rawQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(sanitizedQuery, 'i');
      const numericVal = !isNaN(rawQuery) && rawQuery.length > 0 ? Number(rawQuery) : null;

      const searchConditions = [
        { [textKey]: { $regex: regex } },
        { name: { $regex: regex } },
        { title: { $regex: regex } },
        { description: { $regex: regex } },
        { content: { $regex: regex } },
        { phone: { $regex: regex } },
        { whatsapp_id: { $regex: regex } },
        { notes: { $regex: regex } },
        { customer_phone: { $regex: regex } },
        { wa_id: { $regex: regex } },
        { mobile: { $regex: regex } }
      ];

      if (numericVal !== null) {
        searchConditions.push(
          { phone: numericVal },
          { whatsapp_id: numericVal },
          { wa_id: numericVal }
        );
      }

      docs = await collection.find({ $or: searchConditions }).limit(limit).toArray();
    } else {
      docs = await collection.find({}).limit(limit).toArray();
    }

    if (docs.length === 0) {
      return {
        found: false,
        message: `No matching documents found in MongoDB collection '${collectionName}' for query '${rawQuery}'.`
      };
    }

    return {
      found: true,
      count: docs.length,
      collection: collectionName,
      documents: docs.map(d => {
        const { _id, ...rest } = d;
        return { id: _id.toString(), ...rest };
      })
    };
  } catch (err) {
    if (pooledUri && /topology|closed|pool|socket|connection|ECONN/i.test(err.message || '')) {
      await evictPooledMongoClient(pooledUri);
    }
    logger.error(`[AI FLOW ENGINE] MongoDB Atlas Read error: ${err.message}`);
    return {
      found: false,
      error: err.message,
      message: `Failed to query MongoDB collection '${collectionName}': ${err.message}`
    };
  }
}

async function executeMongoDbAtlasWrite(toolNode, args, context, userId) {
  const data = toolNode.data || {};
  const config = data.mongoDbAtlas || {};
  const collectionName = config.collection;

  if (!collectionName) {
    throw new Error("Missing MongoDB Collection Name");
  }

  logger.info(`[AI FLOW ENGINE] Writing to MongoDB Atlas collection "${collectionName}" with args: ${JSON.stringify(args)}`);

  let pooledUri = null;
  try {
    const conn = await getMongoDbConnection(config);
    const db = conn.db;
    pooledUri = conn.uri;

    const collection = db.collection(collectionName);
    const documentToInsert = {
      ...args,
      whatsapp_id: context.wa_id || context.phone || null,
      insertedAt: new Date(),
      source: "WhatsApp AI Workflow"
    };

    const result = await collection.insertOne(documentToInsert);

    return {
      success: true,
      insertedId: result.insertedId.toString(),
      message: `Document successfully inserted into MongoDB collection '${collectionName}'.`
    };
  } catch (err) {
    if (pooledUri && /topology|closed|pool|socket|connection|ECONN/i.test(err.message || '')) {
      await evictPooledMongoClient(pooledUri);
    }
    logger.error(`[AI FLOW ENGINE] MongoDB Atlas Write error: ${err.message}`);
    return {
      success: false,
      error: err.message,
      message: `Failed to insert document into MongoDB collection '${collectionName}': ${err.message}`
    };
  }
}

/**
 * Executes the AI flow for a user on an incoming message.
 * @param {string} userId - The user ID.
 * @param {object} msg - The WhatsApp message webhook object.
 * @param {string} normalizedPhone - The sender's phone number.
 * @param {string} contactName - The sender's contact name.
 * @param {object} setting - The user's WhatsApp API credentials.
 * @param {object} io - The Socket.io instance to emit updates to client.
 */
exports.executeAiFlow = async (userId, msg, normalizedPhone, contactName, setting, io) => {
  const startTime = Date.now();
  let status = 'success';
  let generatedResponse = '';
  let errorMsg = '';
  let flowNodes = [];
  let flowEdges = [];

  try {
    // 1. Fetch user's active AI flow
    const flow = await AiFlow.findOne({ userId, isActive: true });
    if (!flow) {
      return; // AI flow is not active
    }

    flowNodes = flow.nodes || [];
    flowEdges = flow.edges || [];

    if (flowNodes.length === 0) {
      logger.warn(`[AI FLOW ENGINE] Active flow found for user ${userId} but it has no nodes.`);
      status = 'failed';
      errorMsg = 'Visual canvas has no nodes';
      await saveLog();
      return;
    }

    // 2. Identify the WhatsApp Trigger Node
    const triggerNode = flowNodes.find(n => n.type === 'whatsapp_trigger');
    if (!triggerNode) {
      logger.warn(`[AI FLOW ENGINE] Active flow found for user ${userId} but no whatsapp_trigger node was defined.`);
      status = 'failed';
      errorMsg = 'Missing WhatsApp Trigger starting node';
      await saveLog();
      return;
    }

    logger.info(`[AI FLOW ENGINE] Executing AI Flow for user ${userId} on incoming message from ${normalizedPhone}`);

    // 3. Initialize variables context (matching n8n node outputs)
    const fileUrl = msg.fileUrl || (msg.image ? msg.image.url : null) || null;
    const mediaType = msg.type || 'text';
    const context = {
      wa_id: normalizedPhone,
      name: contactName,
      message: msg.text?.body || msg.button?.text || msg.button?.payload || msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title || msg.image?.caption || msg.video?.caption || msg.document?.caption || "",
      file_url: fileUrl || "",
      media_type: mediaType,
      image_url: (mediaType === 'image' && fileUrl) ? fileUrl : ""
    };

    // Auto-transcribe incoming audio/voice messages so downstream AI LLM and condition nodes receive spoken text automatically
    if (['audio', 'voice'].includes(mediaType) && !context.message) {
      try {
        const apiKey = process.env.OPENAI_API_KEY;
        const mediaId = msg.mediaId || msg.audio?.id || msg.voice?.id;
        let audioBuffer = null;

        if (mediaId && setting && setting.accessToken) {
          const metaRes = await axios.get(`https://graph.facebook.com/v25.0/${mediaId}`, {
            headers: { Authorization: `Bearer ${setting.accessToken}` },
            timeout: 10000
          });
          const downloadUrl = metaRes.data?.url;
          if (downloadUrl) {
            const audioRes = await axios.get(downloadUrl, {
              headers: { Authorization: `Bearer ${setting.accessToken}` },
              responseType: 'arraybuffer',
              timeout: 20000
            });
            audioBuffer = Buffer.from(audioRes.data);
          }
        } else if (fileUrl) {
          const cleanPath = fileUrl.startsWith('/') ? fileUrl.slice(1) : fileUrl;
          const localPath = path.join(__dirname, '..', cleanPath);
          if (fs.existsSync(localPath)) {
            audioBuffer = fs.readFileSync(localPath);
          }
        }

        if (audioBuffer && audioBuffer.length > 0 && apiKey) {
          const uploadsDir = path.join(__dirname, '..', 'uploads');
          if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
          const tempPath = path.join(uploadsDir, `temp_auto_stt_${Date.now()}.ogg`);
          fs.writeFileSync(tempPath, audioBuffer);

          const FormData = require('form-data');
          const formData = new FormData();
          formData.append('file', fs.createReadStream(tempPath));
          formData.append('model', 'whisper-1');

          const whisperRes = await axios.post('https://api.openai.com/v1/audio/transcriptions', formData, {
            headers: {
              Authorization: `Bearer ${apiKey}`,
              ...formData.getHeaders()
            },
            timeout: 30000
          });

          if (tempPath && fs.existsSync(tempPath)) {
            try { fs.unlinkSync(tempPath); } catch (e) {}
          }

          const autoTranscribed = whisperRes.data?.text || '';
          if (autoTranscribed) {
            context.message = autoTranscribed;
            context['transcribed_text'] = autoTranscribed;
            logger.info(`[AI FLOW ENGINE] Auto-transcribed incoming audio for AI Flow: "${autoTranscribed}"`);
          }
        }
      } catch (autoSttErr) {
        logger.warn(`[AI FLOW ENGINE] Auto STT transcription failed: ${autoSttErr.message}`);
      }
    }


    // 4. Follow connections starting from the trigger node
    let currentEdge = flowEdges.find(e => e.source === triggerNode.id);
    let currentNode = currentEdge ? flowNodes.find(n => n.id === currentEdge.target) : null;

    if (!currentNode) {
      status = 'failed';
      errorMsg = 'Trigger node is not connected to any target';
    }

    // Loop through the graph sequentially following single-output edges
    while (currentNode) {
      logger.info(`[AI FLOW ENGINE] Executing node: ${currentNode.id} (${currentNode.type})`);

      if (currentNode.type === 'ai_llm') {
        const data = currentNode.data || {};
        const provider = data.provider || 'gemini';
        const model = data.model || 'gemini-1.5-flash';
        const apiKey = data.apiKey;
        const systemPromptTemplate = data.systemPrompt || "";
        const userPromptTemplate = data.userPrompt || "";
        const outputKey = data.outputKey || "ai_response";

        if (!apiKey) {
          logger.warn(`[AI FLOW ENGINE] Missing API key for node: ${currentNode.id}. Skipping.`);
          status = 'failed';
          errorMsg = `Missing API key in AI node ${currentNode.id}`;
          break;
        }

        let systemPrompt = replaceVariables(systemPromptTemplate, context);
        let userPrompt = replaceVariables(userPromptTemplate, context);

        if (!userPrompt.trim() || /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/.test(userPrompt)) {
          const fallbackInput = context.transcribed_text || context.message || context.vision_response || "";
          if (fallbackInput) {
            userPrompt = userPrompt.trim() ? userPrompt.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, fallbackInput) : fallbackInput;
          }
        }

        // Fetch Simple Memory conversation history if connected
        let chatHistory = [];
        const memoryEdge = flowEdges.find(e => e.target === currentNode.id && e.targetHandle === 'memory');
        const memoryNode = memoryEdge ? flowNodes.find(n => n.id === memoryEdge.source && n.type === 'simple_memory') : null;

        if (memoryNode) {
          const limit = parseInt(memoryNode.data?.contextWindowLength) || 5;
          try {
            const { Message } = require('../models');
            const historyMessages = await Message.find({
              userId,
              contactPhone: normalizedPhone
            })
            .sort({ createdAt: -1 })
            .limit(limit);

            // Chronological order: oldest first
            historyMessages.reverse();

            chatHistory = historyMessages.map(m => ({
              direction: m.direction, // 'INCOMING' or 'OUTGOING'
              content: m.content
            }));
            logger.info(`[AI FLOW ENGINE] Loaded ${chatHistory.length} history messages from Simple Memory for contact ${normalizedPhone}`);
          } catch (dbErr) {
            logger.error(`[AI FLOW ENGINE ERROR] Failed loading memory history: ${dbErr.message}`);
          }
        }

        // Find tool nodes connected to the AI node
        const toolEdges = flowEdges.filter(e => e.target === currentNode.id && e.targetHandle === 'tool');
        const toolNodes = toolEdges.map(e => flowNodes.find(n => n.id === e.source)).filter(Boolean);
        const googleSheetsNode = toolNodes.find(n => n.type === 'google_sheets');
        const mongoDbNode = toolNodes.find(n => n.type === 'mongodb_atlas');

        let hasTools = false;
        let openAiTools = [];
        let geminiTools = [];

        if (mongoDbNode) {
          const mongoData = mongoDbNode.data?.mongoDbAtlas || {};
          const operation = mongoData.operation || 'read';
          const collection = mongoData.collection || 'default_collection';
          const description = mongoData.description || `Collection '${collection}' in MongoDB Atlas.`;
          const aiFields = mongoData.aiFields || {};

          const canRead = operation === 'read' || operation === 'both';
          const canWrite = operation === 'write' || operation === 'both';

          if (canRead) {
            hasTools = true;
            const toolDesc = `Searches and retrieves documents from MongoDB Atlas collection (${description}). Call this tool whenever the customer asks for information, records, catalog items, or details stored in MongoDB.`;
            const paramDesc = `Search query, keyword, or filter term to query MongoDB Atlas documents.`;

            openAiTools.push({
              type: "function",
              function: {
                name: "read_from_mongodb_atlas",
                description: toolDesc,
                parameters: {
                  type: "object",
                  properties: {
                    searchQuery: { type: "string", description: paramDesc }
                  },
                  required: ["searchQuery"]
                }
              }
            });

            geminiTools.push({
              functionDeclarations: [
                {
                  name: "read_from_mongodb_atlas",
                  description: toolDesc,
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      searchQuery: { type: "STRING", description: paramDesc }
                    },
                    required: ["searchQuery"]
                  }
                }
              ]
            });

            systemPrompt += `\n[Knowledge Source: Connected to MongoDB Atlas collection '${collection}'. When the customer asks about catalog items, records, documents, or data stored in MongoDB, you MUST invoke 'read_from_mongodb_atlas' to retrieve context before answering.]`;
          }

          if (canWrite) {
            hasTools = true;
            const properties = {};
            const required = [];

            Object.entries(aiFields).forEach(([field, desc]) => {
              properties[field] = {
                type: "string",
                description: desc || `Extract ${field} from conversation`
              };
              required.push(field);
            });

            if (Object.keys(properties).length === 0) {
              properties['name'] = { type: 'string', description: 'Customer name' };
              properties['phone'] = { type: 'string', description: 'Customer phone' };
              properties['notes'] = { type: 'string', description: 'Customer inquiry/notes' };
            }

            openAiTools.push({
              type: "function",
              function: {
                name: "write_to_mongodb_atlas",
                description: "Saves/inserts extracted customer details into MongoDB Atlas collection.",
                parameters: {
                  type: "object",
                  properties,
                  required: required.length > 0 ? required : undefined
                }
              }
            });

            const geminiWriteDecl = {
              name: "write_to_mongodb_atlas",
              description: "Saves/inserts extracted customer details into MongoDB Atlas collection.",
              parameters: {
                type: "OBJECT",
                properties: Object.entries(properties).reduce((acc, [k, v]) => {
                  acc[k] = { type: "STRING", description: v.description };
                  return acc;
                }, {}),
                required: required.length > 0 ? required : undefined
              }
            };

            if (geminiTools.length > 0) {
              geminiTools[0].functionDeclarations.push(geminiWriteDecl);
            } else {
              geminiTools.push({
                functionDeclarations: [geminiWriteDecl]
              });
            }
          }
        }

        if (googleSheetsNode) {
          const gsData = googleSheetsNode.data?.googleSheets || {};
          const operation = gsData.operation || 'both'; // 'read' | 'write' | 'both'
          const sheetDescription = gsData.description || "Contains product catalog, pricing, stock, services, and inventory details.";
          const aiFields = gsData.aiFields || {};

          const canRead = operation === 'read' || operation === 'both';
          const canWrite = operation === 'write' || operation === 'both';

          // 1. Tool for READING / SEARCHING from Google Sheet
          if (canRead) {
            hasTools = true;
            const toolDesc = `Searches and reads live data from the connected Google Sheet (${sheetDescription}). Call this tool whenever the customer asks about products, models, prices, items, variants, stock, specifications, availability, or any sheet data.`;
            const paramDesc = `Keyword, brand, model, or term to search in the spreadsheet (e.g. 'Apple', 'iPhone 16', 'Vivo', 'Realme', 'price', 'all').`;

            openAiTools.push({
              type: "function",
              function: {
                name: "read_from_google_sheets",
                description: toolDesc,
                parameters: {
                  type: "object",
                  properties: {
                    searchQuery: {
                      type: "string",
                      description: paramDesc
                    }
                  },
                  required: ["searchQuery"]
                }
              }
            });

            geminiTools.push({
              functionDeclarations: [
                {
                  name: "read_from_google_sheets",
                  description: toolDesc,
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      searchQuery: {
                        type: "STRING",
                        description: paramDesc
                      }
                    },
                    required: ["searchQuery"]
                  }
                }
              ]
            });

            // Append strong guideline to system prompt
            systemPrompt += `\n[Knowledge Source: You are connected to a live Google Sheet containing: "${sheetDescription}". When the customer asks about products, models, pricing, availability, specifications, or catalog information, you MUST invoke 'read_from_google_sheets' with their search term to fetch accurate, real-time data before answering.]`;
          }

          // 2. Tool for WRITING / APPENDING to Google Sheet
          if (canWrite) {
            hasTools = true;
            const properties = {};
            const required = [];

            Object.entries(aiFields).forEach(([field, desc]) => {
              properties[field] = {
                type: "string",
                description: desc || `Extract ${field} from the conversation`
              };
              required.push(field);
            });

            openAiTools.push({
              type: "function",
              function: {
                name: "write_to_google_sheets",
                description: "Saves/writes the extracted customer details (such as name, phone, date, time, concern, etc.) to the Google Sheet. Call this tool only when the user confirms/agrees to book or save the appointment, and all required details are collected.",
                parameters: {
                  type: "object",
                  properties,
                  required
                }
              }
            });

            const geminiWriteDecl = {
              name: "write_to_google_sheets",
              description: "Saves/writes the extracted customer details (such as name, phone, date, time, concern, etc.) to the Google Sheet. Call this tool only when the user confirms/agrees to book or save the appointment, and all required details are collected.",
              parameters: {
                type: "OBJECT",
                properties: Object.entries(properties).reduce((acc, [k, v]) => {
                  acc[k] = {
                    type: "STRING",
                    description: v.description
                  };
                  return acc;
                }, {}),
                required
              }
            };

            if (geminiTools.length > 0) {
              geminiTools[0].functionDeclarations.push(geminiWriteDecl);
            } else {
              geminiTools.push({
                functionDeclarations: [geminiWriteDecl]
              });
            }
          }
        }

        let aiOutput = "";

        try {
          if (provider === 'openai') {
            const url = 'https://api.openai.com/v1/chat/completions';
            const messages = [];
            if (systemPrompt) {
              messages.push({ role: 'system', content: systemPrompt });
            }
            
            // Prepend history
            if (chatHistory.length > 0) {
              chatHistory.forEach(h => {
                messages.push({
                  role: h.direction === 'INCOMING' ? 'user' : 'assistant',
                  content: h.content
                });
              });
            }
            
            messages.push({ role: 'user', content: userPrompt });

            const payload = {
              model: model || 'gpt-4o-mini',
              messages
            };
            if (hasTools && openAiTools.length > 0) {
              payload.tools = openAiTools;
            }

            const res = await axios.post(url, payload, {
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
              },
              timeout: 25000
            });
            
            const choice = res.data?.choices?.[0];
            const message = choice?.message;
            aiOutput = message?.content || "";

            if (message?.tool_calls && message.tool_calls.length > 0) {
              const secondMessages = [...messages, message];

              for (const toolCall of message.tool_calls) {
                const toolName = toolCall.function.name;
                const rawArgs = toolCall.function.arguments || "{}";
                let parsedArgs = {};
                try {
                  parsedArgs = JSON.parse(rawArgs);
                } catch (_) {}

                if (toolName === 'read_from_google_sheets') {
                  logger.info(`[AI FLOW ENGINE] OpenAI called read_from_google_sheets tool with args: ${rawArgs}`);
                  const readRes = await executeGoogleSheetsRead(googleSheetsNode, parsedArgs, userId);
                  secondMessages.push({
                    role: "tool",
                    tool_call_id: toolCall.id,
                    name: "read_from_google_sheets",
                    content: JSON.stringify(readRes)
                  });
                } else if (toolName === 'write_to_google_sheets') {
                  logger.info(`[AI FLOW ENGINE] OpenAI called write_to_google_sheets tool with args: ${rawArgs}`);
                  const writeRes = await executeGoogleSheetsWrite(googleSheetsNode, parsedArgs, context, userId);
                  secondMessages.push({
                    role: "tool",
                    tool_call_id: toolCall.id,
                    name: "write_to_google_sheets",
                    content: JSON.stringify(writeRes)
                  });
                } else if (toolName === 'read_from_mongodb_atlas') {
                  logger.info(`[AI FLOW ENGINE] OpenAI called read_from_mongodb_atlas tool with args: ${rawArgs}`);
                  const readRes = await executeMongoDbAtlasRead(mongoDbNode, parsedArgs, userId);
                  secondMessages.push({
                    role: "tool",
                    tool_call_id: toolCall.id,
                    name: "read_from_mongodb_atlas",
                    content: JSON.stringify(readRes)
                  });
                } else if (toolName === 'write_to_mongodb_atlas') {
                  logger.info(`[AI FLOW ENGINE] OpenAI called write_to_mongodb_atlas tool with args: ${rawArgs}`);
                  const writeRes = await executeMongoDbAtlasWrite(mongoDbNode, parsedArgs, context, userId);
                  secondMessages.push({
                    role: "tool",
                    tool_call_id: toolCall.id,
                    name: "write_to_mongodb_atlas",
                    content: JSON.stringify(writeRes)
                  });
                }
              }

              const secondRes = await axios.post(url, {
                model: model || 'gpt-4o-mini',
                messages: secondMessages
              }, {
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${apiKey}`
                },
                timeout: 25000
              });

              aiOutput = secondRes.data?.choices?.[0]?.message?.content || "";
            }
          } else if (provider === 'gemini') {
            const selectedModel = model || 'gemini-1.5-flash';
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${selectedModel}:generateContent?key=${apiKey}`;

            const contents = [];
            
            // Prepend history
            if (chatHistory.length > 0) {
              chatHistory.forEach(h => {
                contents.push({
                  role: h.direction === 'INCOMING' ? 'user' : 'model',
                  parts: [{ text: h.content }]
                });
              });
            }

            // Current prompt
            contents.push({
              role: 'user',
              parts: [{ text: userPrompt }]
            });

            // Merge consecutive messages with the same role to prevent Gemini API errors
            const alternatingContents = [];
            for (const item of contents) {
              if (alternatingContents.length > 0 && alternatingContents[alternatingContents.length - 1].role === item.role) {
                alternatingContents[alternatingContents.length - 1].parts[0].text += "\n" + item.parts[0].text;
              } else {
                alternatingContents.push(item);
              }
            }

            const payload = {
              contents: alternatingContents
            };

            if (systemPrompt) {
              payload.systemInstruction = {
                parts: [{ text: systemPrompt }]
              };
            }

            if (hasTools && geminiTools.length > 0) {
              payload.tools = geminiTools;
            }

            const res = await axios.post(url, payload, {
              headers: { 'Content-Type': 'application/json' },
              timeout: 25000
            });

            const candidate = res.data?.candidates?.[0];
            const content = candidate?.content;
            const part = content?.parts?.[0];
            aiOutput = part?.text || "";

            if (part?.functionCall) {
              const functionCall = part.functionCall;
              const functionName = functionCall.name;
              const args = functionCall.args || {};

              let toolResult = null;
              if (functionName === 'read_from_google_sheets') {
                logger.info(`[AI FLOW ENGINE] Gemini called read_from_google_sheets tool with args: ${JSON.stringify(args)}`);
                toolResult = await executeGoogleSheetsRead(googleSheetsNode, args, userId);
              } else if (functionName === 'write_to_google_sheets') {
                logger.info(`[AI FLOW ENGINE] Gemini called write_to_google_sheets tool with args: ${JSON.stringify(args)}`);
                toolResult = await executeGoogleSheetsWrite(googleSheetsNode, args, context, userId);
              } else if (functionName === 'read_from_mongodb_atlas') {
                logger.info(`[AI FLOW ENGINE] Gemini called read_from_mongodb_atlas tool with args: ${JSON.stringify(args)}`);
                toolResult = await executeMongoDbAtlasRead(mongoDbNode, args, userId);
              } else if (functionName === 'write_to_mongodb_atlas') {
                logger.info(`[AI FLOW ENGINE] Gemini called write_to_mongodb_atlas tool with args: ${JSON.stringify(args)}`);
                toolResult = await executeMongoDbAtlasWrite(mongoDbNode, args, context, userId);
              }

              if (toolResult) {
                // Call Gemini again with the function response
                const secondContents = [...alternatingContents];
                secondContents.push(content); // model functionCall message
                secondContents.push({
                  role: "user",
                  parts: [{
                    functionResponse: {
                      name: functionName,
                      response: toolResult
                    }
                  }]
                });

                const secondPayload = {
                  contents: secondContents,
                  tools: geminiTools
                };
                if (systemPrompt) {
                  secondPayload.systemInstruction = {
                    parts: [{ text: systemPrompt }]
                  };
                }

                const secondRes = await axios.post(url, secondPayload, {
                  headers: { 'Content-Type': 'application/json' },
                  timeout: 25000
                });

                aiOutput = secondRes.data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
              }
            }
          } else {
            logger.warn(`[AI FLOW ENGINE] Unsupported provider "${provider}" for node: ${currentNode.id}.`);
            status = 'failed';
            errorMsg = `Unsupported AI provider "${provider}"`;
            break;
          }

          // Add AI output response to context
          generatedResponse = aiOutput.trim();
          context[outputKey] = generatedResponse;
          context['ai_response'] = generatedResponse;
          logger.info(`[AI FLOW ENGINE] Node ${currentNode.id} executed successfully. Response length: ${aiOutput.length}`);

        } catch (err) {
          const errMsg = err.response?.data?.error?.message || err.message;
          logger.error(`[AI FLOW ENGINE ERROR] Failed calling AI Provider API: ${errMsg}`);
          status = 'failed';
          errorMsg = `AI completion failed: ${errMsg}`;
          break; // Stop flow execution on API failure
        }

      } else if (currentNode.type === 'whatsapp_send') {
        const data = currentNode.data || {};
        const phoneTemplate = data.phone || "{{wa_id}}";
        const bodyTemplate = data.body || "{{ai_response}}";

        let targetPhone = replaceVariables(phoneTemplate, context);
        let targetBody = replaceVariables(bodyTemplate, context);

        // Fallback: If targetBody is empty or still contains unreplaced {{...}} tags
        if (!targetBody.trim() || /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/.test(targetBody)) {
          const fallbackText = context.ai_response || context.transcribed_text || context.message || context.vision_response || "";
          if (fallbackText) {
            targetBody = targetBody.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, fallbackText);
            if (!targetBody.trim()) {
              targetBody = fallbackText;
            }
          }
        }

        if (!targetPhone || !targetBody.trim()) {
          logger.warn(`[AI FLOW ENGINE] Empty phone or body in node: ${currentNode.id}. Skipping.`);
          status = 'failed';
          errorMsg = `Empty phone or body template in send node ${currentNode.id}`;
          break;
        }

        try {
          const GRAPH_API_VERSION = "v25.0";
          const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${setting.phoneNumberId}/messages`;
          const payload = {
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to: targetPhone,
            type: "text",
            text: { body: targetBody, preview_url: false }
          };

          const { Message, Contact } = require('../models');
          const newMsg = new Message({
            userId,
            contactPhone: targetPhone,
            direction: 'OUTGOING',
            type: 'TEXT',
            content: targetBody,
            status: 'PENDING',
            metaMessageId: null,
            createdAt: new Date(),
            senderType: 'user',
            senderName: 'AI Agent',
            source: 'crm'
          });
          await newMsg.save();

          const updatedAiContact = await Contact.findOneAndUpdate(
            { userId, phone: targetPhone },
            { lastActivity: new Date() },
            { new: true }
          ).lean();

          const cacheService = require('./cache.service');
          await cacheService.syncMessageToChatCache({
            userId,
            phone: targetPhone,
            contact: updatedAiContact,
            message: newMsg,
            unreadCount: 0
          });

          if (io) {
            io.to(`user_${userId}`).emit('new_message', newMsg);
          }

          const res = await axios.post(url, payload, {
            headers: {
              'Authorization': `Bearer ${setting.accessToken}`,
              'Content-Type': 'application/json'
            },
            timeout: 15000
          });

          const metaMessageId = res.data?.messages?.[0]?.id || "";
          newMsg.status = 'SENT';
          newMsg.metaMessageId = metaMessageId;
          await newMsg.save();

          await cacheService.syncMessageToChatCache({
            userId,
            phone: targetPhone,
            contact: updatedAiContact,
            message: newMsg,
            unreadCount: 0
          });

          if (io) {
            io.to(`user_${userId}`).emit('message_status_update', newMsg);
          }

          logger.info(`[AI FLOW ENGINE] Outbound WhatsApp sent to ${targetPhone} via node: ${currentNode.id}. Message ID: ${metaMessageId}`);

        } catch (err) {
          const errMsg = err.response?.data?.error?.message || err.message;
          logger.error(`[AI FLOW ENGINE ERROR] Failed sending outbound WhatsApp: ${errMsg}`);
          status = 'failed';
          errorMsg = `WhatsApp outbound send failed: ${errMsg}`;
          break;
        }

      } else if (currentNode.type === 'google_sheets') {
        const data = currentNode.data || {};
        const spreadsheetId = data.googleSheets?.spreadsheetId;
        const sheetName = data.googleSheets?.sheetName || "Sheet1";
        const mappings = data.googleSheets?.mappings || {};
        const aiFields = data.googleSheets?.aiFields || {};

        if (!spreadsheetId) {
          logger.warn(`[AI FLOW ENGINE] Missing Spreadsheet ID for node: ${currentNode.id}. Skipping.`);
          status = 'failed';
          errorMsg = `Missing Spreadsheet ID in node ${currentNode.id}`;
          break;
        }

        // Perform AI extraction if there are any AI-defined fields
        let extractedValues = {};
        const hasAiFields = Object.keys(aiFields).length > 0;

        if (hasAiFields) {
          try {
            const aiNode = flowNodes.find(n => n.type === 'ai_llm');
            const provider = aiNode?.data?.provider || 'gemini';
            const model = aiNode?.data?.model || (provider === 'openai' ? 'gpt-4o-mini' : 'gemini-1.5-flash');
            const apiKey = aiNode?.data?.apiKey || (provider === 'openai' ? process.env.OPENAI_API_KEY : process.env.GEMINI_API_KEY);

            if (apiKey) {
              const { Message } = require('../models');
              const historyMessages = await Message.find({
                userId,
                contactPhone: normalizedPhone
              })
              .sort({ createdAt: -1 })
              .limit(10);
              historyMessages.reverse();

              const historyText = historyMessages.map(m => {
                const sender = m.direction === 'INCOMING' ? 'User' : 'AI Agent';
                return `${sender}: ${m.content}`;
              }).join('\n');

              const incomingMsgText = msg.text?.body || "";
              const fullContextText = `Incoming Message from ${contactName}: "${incomingMsgText}"\n\nRecent chat history:\n${historyText}`;

              const systemPrompt = `You are an AI assistant extracting structured data from a chat conversation to populate a Google Sheet row.
For each field requested, extract the value from the conversation history and the incoming message.
Your response MUST be a valid JSON object only. Do not wrap the JSON in markdown code blocks. Do not include any explanation. Just return the raw JSON.

Here are the fields to extract with their descriptions:
${Object.entries(aiFields).map(([col, desc]) => `- ${col}: ${desc}`).join('\n')}

Example Response Format:
{
  "Timestamp": "2026-08-29 17:00:00",
  "Lecture time": "5:00 PM",
  "Subject": "Mathematics"
}`;

              const userPrompt = `Conversation:\n${fullContextText}\n\nExtract the requested fields as JSON.`;
              let text = "";

              if (provider === 'openai') {
                const res = await axios.post('https://api.openai.com/v1/chat/completions', {
                  model: model || 'gpt-4o-mini',
                  messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: userPrompt }
                  ],
                  response_format: { type: "json_object" }
                }, {
                  headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`
                  },
                  timeout: 20000
                });
                text = res.data?.choices?.[0]?.message?.content || "{}";
              } else if (provider === 'gemini') {
                const selectedModel = model || 'gemini-1.5-flash';
                const url = `https://generativelanguage.googleapis.com/v1beta/models/${selectedModel}:generateContent?key=${apiKey}`;
                const payload = {
                  contents: [
                    {
                      role: 'user',
                      parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }]
                    }
                  ],
                  generationConfig: {
                    responseMimeType: "application/json"
                  }
                };
                const res = await axios.post(url, payload, {
                  headers: { 'Content-Type': 'application/json' },
                  timeout: 20000
                });
                text = res.data?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
              }

              let cleanText = text.trim();
              if (cleanText.startsWith('```')) {
                cleanText = cleanText.replace(/^```json\s*/, '').replace(/```$/, '').trim();
              }
              extractedValues = JSON.parse(cleanText);
              logger.info(`[AI FLOW ENGINE] Successfully extracted ${Object.keys(extractedValues).length} fields from AI for Google Sheets.`);
            } else {
              logger.warn(`[AI FLOW ENGINE] Missing API key for AI fields extraction. Skipping AI extraction.`);
            }
          } catch (aiErr) {
            logger.error(`[AI FLOW ENGINE ERROR] AI extraction for Google Sheets failed: ${aiErr.message}`);
          }
        }

        try {
          const { FlowSetting } = require('../models');
          const credentials = await FlowSetting.findOne({ userId });

          if (!credentials) {
            throw new Error("Google Sheets integration credentials not configured in Meta Settings.");
          }

          let written = false;

          // Method A: Direct Google Sheets API append via Service Account
          if (credentials.googleSheetsServiceAccountEmail && credentials.googleSheetsServiceAccountPrivateKey) {
            try {
              const token = await getGoogleAccessToken(
                credentials.googleSheetsServiceAccountEmail,
                credentials.googleSheetsServiceAccountPrivateKey
              );

              // Get columns list in Row 1
              const sheetNameEncoded = encodeURIComponent(sheetName);
              const getUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${sheetNameEncoded}!A1:Z1`;
              const getRes = await axios.get(getUrl, {
                headers: { "Authorization": `Bearer ${token}` }
              });

              if (getRes.status === 200) {
                const headersList = getRes.data.values?.[0] || [];
                const rowValues = [];

                if (headersList.length > 0) {
                  headersList.forEach(headerName => {
                    let val = "";
                    if (aiFields[headerName] !== undefined) {
                      val = extractedValues[headerName] !== undefined ? extractedValues[headerName] : "";
                    } else {
                      const templateVal = mappings?.[headerName] || "";
                      val = replaceVariables(templateVal, context);
                    }
                    rowValues.push(val);
                  });

                  // Append row
                  const appendUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${sheetNameEncoded}:append?valueInputOption=USER_ENTERED`;
                  const appendRes = await axios.post(appendUrl, {
                    range: sheetName,
                    majorDimension: "ROWS",
                    values: [rowValues]
                  }, {
                    headers: {
                      "Authorization": `Bearer ${token}`,
                      "Content-Type": "application/json"
                    }
                  });

                  if (appendRes.status === 200) {
                    logger.info(`[AI FLOW ENGINE] Google Sheets appended row via Service Account successfully!`);
                    written = true;
                  } else {
                    logger.error(`[AI FLOW ENGINE] Google Sheets API append error status: ${appendRes.status}`);
                  }
                }
              }
            } catch (err) {
              const errMsg = err.response?.data?.error?.message || err.message;
              logger.error(`[AI FLOW ENGINE] Direct Google Sheets service account write error: ${errMsg}`);
            }
          }

          // Method B: Webapp Webhook URL fallback
          if (!written && credentials.googleSheetsUrl) {
            try {
              const dataToSend = {};
              const headersList = Object.keys(mappings).concat(Object.keys(aiFields));
              const uniqueHeaders = [...new Set(headersList)];

              uniqueHeaders.forEach(columnHeader => {
                let val = "";
                if (aiFields[columnHeader] !== undefined) {
                  val = extractedValues[columnHeader] !== undefined ? extractedValues[columnHeader] : "";
                } else {
                  const templateVal = mappings[columnHeader] || "";
                  val = replaceVariables(templateVal, context);
                }
                dataToSend[columnHeader] = val;
              });

              const webhookRes = await axios.post(credentials.googleSheetsUrl, dataToSend, {
                timeout: 10000
              });
              if (webhookRes.status === 200) {
                logger.info(`[AI FLOW ENGINE] Google Sheets webhook POST sent successfully!`);
                written = true;
              } else {
                logger.error(`[AI FLOW ENGINE] Google Sheets webhook response status: ${webhookRes.status}`);
              }
            } catch (err) {
              logger.error(`[AI FLOW ENGINE] Google Sheets webhook fallback error: ${err.message}`);
            }
          }

          if (!written) {
            throw new Error("Failed to write to Google Sheets using direct API and fallback webhook.");
          }

        } catch (gsErr) {
          logger.error(`[AI FLOW ENGINE ERROR] Google Sheets node execution failed: ${gsErr.message}`);
          status = 'failed';
          errorMsg = `Google Sheets execution failed: ${gsErr.message}`;
          break;
        }

      } else if (currentNode.type === 'openai_vision') {
        const data = currentNode.data || {};
        const model = data.model || 'gpt-4o-mini';
        const apiKey = data.apiKey || process.env.OPENAI_API_KEY;
        const promptTemplate = data.prompt || "Analyze this image and describe what you see in detail.";
        const outputKey = data.outputKey || "vision_response";

        const isAudioMsg = ['audio', 'voice'].includes(context.media_type) || ['audio', 'voice'].includes(msg.type);

        if (isAudioMsg) {
          logger.info(`[AI FLOW ENGINE] Incoming message is audio for OpenAI Vision node (${currentNode.id}). Gracefully ignoring vision step and proceeding.`);
        } else {
          if (!apiKey) {
            logger.warn(`[AI FLOW ENGINE] Missing OpenAI API Key for node: ${currentNode.id}.`);
            status = 'failed';
            errorMsg = `Missing OpenAI API key in OpenAI Vision node ${currentNode.id}`;
            break;
          }

          // Detect image from context or message
          const targetImage = data.imageUrlSource === 'custom_url' && data.customImageUrl
            ? replaceVariables(data.customImageUrl, context)
            : (context.image_url || context.file_url || msg.fileUrl);

          if (!targetImage) {
            logger.warn(`[AI FLOW ENGINE] No incoming image detected in WhatsApp message for OpenAI Vision node: ${currentNode.id}.`);
            status = 'failed';
            errorMsg = `No incoming image detected in WhatsApp message for OpenAI Vision node (${currentNode.id}). Please send an image message.`;
            break;
          }

          const resolvedPrompt = replaceVariables(promptTemplate, context);
          logger.info(`[AI FLOW ENGINE] Processing OpenAI Vision for node ${currentNode.id} with model ${model}`);

          try {
            let base64Image = '';
            if (targetImage.startsWith('data:image')) {
              base64Image = targetImage;
            } else if (targetImage.startsWith('http://') || targetImage.startsWith('https://')) {
              // Remote image URL -> fetch arraybuffer
              const imgRes = await axios.get(targetImage, { responseType: 'arraybuffer' });
              const contentType = imgRes.headers['content-type'] || 'image/jpeg';
              const b64 = Buffer.from(imgRes.data).toString('base64');
              base64Image = `data:${contentType};base64,${b64}`;
            } else {
              // Local file in server/uploads folder
              const cleanPath = targetImage.startsWith('/') ? targetImage.slice(1) : targetImage;
              const localFilePath = path.join(__dirname, '..', cleanPath);
              if (fs.existsSync(localFilePath)) {
                const fileData = fs.readFileSync(localFilePath);
                const ext = path.extname(localFilePath).replace('.', '') || 'jpeg';
                const mimeType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
                base64Image = `data:${mimeType};base64,${fileData.toString('base64')}`;
              } else {
                throw new Error(`Local image file not found on disk at: ${localFilePath}`);
              }
            }

            const openAiUrl = 'https://api.openai.com/v1/chat/completions';
            const visionPayload = {
              model,
              messages: [
                {
                  role: 'user',
                  content: [
                    { type: 'text', text: resolvedPrompt },
                    {
                      type: 'image_url',
                      image_url: { url: base64Image }
                    }
                  ]
                }
              ],
              max_tokens: 1000
            };

            const res = await axios.post(openAiUrl, visionPayload, {
              headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
              },
              timeout: 45000
            });

            const visionResult = res.data?.choices?.[0]?.message?.content || '';
            if (!visionResult) {
              throw new Error('OpenAI Vision returned an empty completion response.');
            }

            context[outputKey] = visionResult;
            context['vision_response'] = visionResult;
            context['ai_response'] = visionResult;
            generatedResponse = visionResult;
            logger.info(`[AI FLOW ENGINE] OpenAI Vision node ${currentNode.id} completed successfully. Output (${outputKey}): ${visionResult.slice(0, 80)}...`);

          } catch (visionErr) {
            const errorDetails = visionErr.response?.data?.error?.message || visionErr.message;
            logger.error(`[AI FLOW ENGINE ERROR] OpenAI Vision node ${currentNode.id} failed:`, errorDetails);
            status = 'failed';
            errorMsg = `OpenAI Vision Error: ${errorDetails}`;
            break;
          }
        }

      } else if (currentNode.type === 'if_else') {
        const data = currentNode.data || {};
        const variableTemplate = data.variable || '{{message}}';
        const conditionType = data.conditionType || 'contains';
        const expectedValueTemplate = data.value || '';

        const actualValue = (replaceVariables(variableTemplate, context) || '').trim();
        const expectedValue = replaceVariables(expectedValueTemplate, context).trim();

        let isTrue = false;
        const actualLower = actualValue.toLowerCase();
        const expectedLower = expectedValue.toLowerCase();

        switch (conditionType) {
          case 'equals':
          case 'isEqual':
          case 'equal':
            isTrue = actualLower === expectedLower;
            break;
          case 'not_equals':
          case 'isNotEqual':
          case 'not_equal':
            isTrue = actualLower !== expectedLower;
            break;
          case 'contains':
          case 'Contains':
            isTrue = actualLower.includes(expectedLower);
            break;
          case 'not_contains':
          case 'doesNotContain':
            isTrue = !actualLower.includes(expectedLower);
            break;
          case 'starts_with':
          case 'startsWith':
            isTrue = actualLower.startsWith(expectedLower);
            break;
          case 'ends_with':
          case 'endsWith':
            isTrue = actualLower.endsWith(expectedLower);
            break;
          case 'is_empty':
          case 'isEmpty':
            isTrue = actualValue === '';
            break;
          case 'is_not_empty':
          case 'isNotEmpty':
            isTrue = actualValue !== '';
            break;
          case 'greater_than':
            isTrue = parseFloat(actualValue) > parseFloat(expectedValue);
            break;
          case 'less_than':
            isTrue = parseFloat(actualValue) < parseFloat(expectedValue);
            break;
          default:
            isTrue = actualLower.includes(expectedLower);
        }

        logger.info(`[AI FLOW ENGINE] If/Else node ${currentNode.id} evaluated '${actualValue}' ${conditionType} '${expectedValue}' => Result: ${isTrue}`);

        const targetHandleId = isTrue ? 'true' : 'false';
        currentEdge = flowEdges.find(e => e.source === currentNode.id && (e.sourceHandle === targetHandleId || e.sourceHandle === null));
        currentNode = currentEdge ? flowNodes.find(n => n.id === currentEdge.target) : null;
        continue;

      } else if (currentNode.type === 'voice_stt') {
        const data = currentNode.data || {};
        const model = data.model || 'whisper-1';
        const apiKey = data.apiKey || process.env.OPENAI_API_KEY;
        const language = data.language || '';
        const prompt = data.prompt || '';
        const outputKey = data.outputKey || 'transcribed_text';

        if (!apiKey) {
          logger.warn(`[AI FLOW ENGINE] Missing OpenAI API Key for Voice STT node: ${currentNode.id}.`);
          status = 'failed';
          errorMsg = `Missing OpenAI API key in Voice STT node ${currentNode.id}`;
          break;
        }

        logger.info(`[AI FLOW ENGINE] Processing Voice STT node ${currentNode.id} with model ${model}`);

        let transcribedText = '';
        let tempAudioPath = null;

        try {
          // Check if message or context has audio file / mediaId
          const mediaId = msg.mediaId || msg.audio?.id || msg.voice?.id;
          let audioBuffer = null;

          if (mediaId && setting && setting.accessToken) {
            logger.info(`[AI FLOW ENGINE STT] Fetching media info from Meta for Media ID: ${mediaId}`);
            const metaRes = await axios.get(`https://graph.facebook.com/v25.0/${mediaId}`, {
              headers: { Authorization: `Bearer ${setting.accessToken}` },
              timeout: 10000
            });
            const downloadUrl = metaRes.data?.url;
            if (downloadUrl) {
              const audioRes = await axios.get(downloadUrl, {
                headers: { Authorization: `Bearer ${setting.accessToken}` },
                responseType: 'arraybuffer',
                timeout: 20000
              });
              audioBuffer = Buffer.from(audioRes.data);
            }
          } else if (msg.fileUrl || context.file_url) {
            const fileTarget = msg.fileUrl || context.file_url;
            if (fileTarget.startsWith('http://') || fileTarget.startsWith('https://')) {
              const fileRes = await axios.get(fileTarget, { responseType: 'arraybuffer', timeout: 20000 });
              audioBuffer = Buffer.from(fileRes.data);
            } else {
              const cleanPath = fileTarget.startsWith('/') ? fileTarget.slice(1) : fileTarget;
              const localPath = path.join(__dirname, '..', cleanPath);
              if (fs.existsSync(localPath)) {
                audioBuffer = fs.readFileSync(localPath);
              }
            }
          }

          if (audioBuffer && audioBuffer.length > 0) {
            const uploadsDir = path.join(__dirname, '..', 'uploads');
            if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
            tempAudioPath = path.join(uploadsDir, `temp_stt_${Date.now()}_${Math.random().toString(36).substring(7)}.ogg`);
            fs.writeFileSync(tempAudioPath, audioBuffer);

            const FormData = require('form-data');
            const formData = new FormData();
            formData.append('file', fs.createReadStream(tempAudioPath));
            formData.append('model', model);
            if (language) formData.append('language', language);
            if (prompt) formData.append('prompt', prompt);

            const whisperRes = await axios.post('https://api.openai.com/v1/audio/transcriptions', formData, {
              headers: {
                Authorization: `Bearer ${apiKey}`,
                ...formData.getHeaders()
              },
              timeout: 45000
            });

            transcribedText = whisperRes.data?.text || '';
          } else {
            transcribedText = context.message || '';
            logger.info(`[AI FLOW ENGINE STT] No incoming voice audio found, using text fallback: "${transcribedText}"`);
          }

          if (tempAudioPath && fs.existsSync(tempAudioPath)) {
            try { fs.unlinkSync(tempAudioPath); } catch (e) {}
          }

          context[outputKey] = transcribedText;
          context['transcribed_text'] = transcribedText;
          context['message'] = transcribedText;
          generatedResponse = transcribedText;
          logger.info(`[AI FLOW ENGINE] Voice STT node ${currentNode.id} completed. Transcribed: "${transcribedText}"`);

        } catch (sttErr) {
          if (tempAudioPath && fs.existsSync(tempAudioPath)) {
            try { fs.unlinkSync(tempAudioPath); } catch (e) {}
          }
          const errorDetails = sttErr.response?.data?.error?.message || sttErr.message;
          logger.error(`[AI FLOW ENGINE ERROR] Voice STT node ${currentNode.id} failed:`, errorDetails);
          status = 'failed';
          errorMsg = `Voice STT Error: ${errorDetails}`;
          break;
        }

      } else if (currentNode.type === 'voice_tts') {
        const data = currentNode.data || {};
        const model = data.model || 'tts-1';
        const voice = data.voice || 'alloy';
        const speed = parseFloat(data.speed) || 1.0;
        const apiKey = data.apiKey || process.env.OPENAI_API_KEY;
        const sourceTextTemplate = data.sourceText || "{{ai_response}}";

        if (!apiKey) {
          logger.warn(`[AI FLOW ENGINE] Missing OpenAI API Key for Text-to-Speech node: ${currentNode.id}.`);
          status = 'failed';
          errorMsg = `Missing OpenAI API key in Text-to-Speech node ${currentNode.id}`;
          break;
        }

        const textToSpeech = replaceVariables(sourceTextTemplate, context) || context['ai_response'] || context['message'] || '';
        if (!textToSpeech.trim()) {
          logger.warn(`[AI FLOW ENGINE] Empty text for Text-to-Speech node: ${currentNode.id}.`);
          status = 'failed';
          errorMsg = `Empty text prompt in Text-to-Speech node ${currentNode.id}`;
          break;
        }

        logger.info(`[AI FLOW ENGINE] Processing Text-to-Speech node ${currentNode.id} (${model}, voice: ${voice}) for text length ${textToSpeech.length}`);

        let tempTtsPath = null;
        try {
          const ttsRes = await axios.post(
            'https://api.openai.com/v1/audio/speech',
            {
              model,
              input: textToSpeech,
              voice,
              speed,
              response_format: 'opus'
            },
            {
              headers: {
                Authorization: `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
              },
              responseType: 'arraybuffer',
              timeout: 45000
            }
          );

          const audioBuffer = Buffer.from(ttsRes.data);
          const uploadsDir = path.join(__dirname, '..', 'uploads');
          if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
          tempTtsPath = path.join(uploadsDir, `temp_tts_${Date.now()}_${Math.random().toString(36).substring(7)}.opus`);
          fs.writeFileSync(tempTtsPath, audioBuffer);

          const metaWhatsAppService = require('./metaWhatsApp.service');
          let mediaId = await metaWhatsAppService.uploadMediaToMeta(tempTtsPath, 'audio/ogg; codecs=opus', setting);

          if (!mediaId) {
            mediaId = await metaWhatsAppService.uploadMediaToMeta(tempTtsPath, 'audio/mpeg', setting);
          }

          if (!mediaId) {
            throw new Error('Failed to upload synthesized speech audio to Meta WhatsApp Media API.');
          }

          const phoneTemplate = data.phone || "{{wa_id}}";
          const targetPhone = replaceVariables(phoneTemplate, context);

          await metaWhatsAppService.sendDirectMessage({
            setting,
            phone: targetPhone,
            type: 'audio',
            mediaId,
            caption: '',
            userId,
            io
          });

          if (tempTtsPath && fs.existsSync(tempTtsPath)) {
            try { fs.unlinkSync(tempTtsPath); } catch (e) {}
          }

          context['tts_media_id'] = mediaId;
          generatedResponse = textToSpeech;
          logger.info(`[AI FLOW ENGINE] Text-to-Speech node ${currentNode.id} completed. Media ID: ${mediaId}`);

        } catch (ttsErr) {
          if (tempTtsPath && fs.existsSync(tempTtsPath)) {
            try { fs.unlinkSync(tempTtsPath); } catch (e) {}
          }
          const errorDetails = ttsErr.response?.data?.error?.message || ttsErr.message;
          logger.error(`[AI FLOW ENGINE ERROR] Text-to-Speech node ${currentNode.id} failed:`, errorDetails);
          status = 'failed';
          errorMsg = `Text-to-Speech Error: ${errorDetails}`;
          break;
        }

      } else {
        logger.warn(`[AI FLOW ENGINE] Unknown node type: ${currentNode.type}. Stopping flow.`);
        status = 'failed';
        errorMsg = `Unknown node type "${currentNode.type}"`;
        break;
      }

      // Step to next node by following edges
      currentEdge = flowEdges.find(e => e.source === currentNode.id);
      currentNode = currentEdge ? flowNodes.find(n => n.id === currentEdge.target) : null;
    }

    await saveLog();

    if (status === 'success') {
      await exports.updateAiSession(userId, normalizedPhone, flow._id);
      // Clean up any stale WorkflowSession to maintain mutual exclusion
      await WorkflowSession.deleteMany({ userId, contactPhone: normalizedPhone });
    }

  } catch (err) {
    logger.error(`[AI FLOW ENGINE CRITICAL] Error executing AI Flow: ` + err.message, err.stack);
    status = 'failed';
    errorMsg = `Critical engine error: ${err.message}`;
    await saveLog();
  }

  // Inner helper to log in database
  async function saveLog() {
    try {
      const duration = Date.now() - startTime;
      await AiExecutionLog.create({
        userId,
        incomingMessage: msg.text?.body || "",
        contactPhone: normalizedPhone,
        contactName,
        status,
        executionTimeMs: duration,
        response: generatedResponse,
        error: errorMsg,
        nodes: flowNodes,
        edges: flowEdges
      });
      logger.info(`[AI FLOW ENGINE] Created execution log for user ${userId} status: ${status}`);
    } catch (logErr) {
      logger.error(`[AI FLOW ENGINE] Failed to save execution log: ${logErr.message}`);
    }
  }
};

exports.executeGoogleSheetsRead = executeGoogleSheetsRead;
exports.executeGoogleSheetsWrite = executeGoogleSheetsWrite;
exports.executeMongoDbAtlasRead = executeMongoDbAtlasRead;
exports.executeMongoDbAtlasWrite = executeMongoDbAtlasWrite;
