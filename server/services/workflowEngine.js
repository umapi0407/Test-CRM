const axios = require('axios');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const { Workflow, WorkflowSession, FlowSetting, Setting, Message, Contact, AiSession, WhatsAppFlow, WhatsAppFlowSubmission } = require('../models');
const { normalizePhone } = require('../utils/phoneNormalizer');
const logger = require('../utils/logger');
const { getPublicBaseUrl } = require('../utils/urlHelper');
const cacheService = require('./cache.service');
const { matchWorkflowTrigger, evaluateWorkflowTriggers } = require('../utils/triggerMatcher');

const GRAPH_API_VERSION = "v25.0";

function getMessageSnapshot(msg) {
  const interactive = msg?.interactive;
  const button = msg?.button;
  const text = msg?.type === "text" ? (msg.text?.body || "") :
    msg?.type === "button" ? (button?.text || button?.payload || "") :
      interactive?.type === "button_reply" ? (interactive.button_reply?.title || "") :
        interactive?.type === "list_reply" ? (interactive.list_reply?.title || "") :
          "";

  return {
    direction: "incoming",
    type: msg?.type || "unknown",
    text,
    value: text,
    timestamp: new Date()
  };
}

function validateCapturedInput(value, node) {
  const input = String(value || "").trim();
  if (!input && node.required !== false) return "Please provide a response so we can continue.";

  if (!input) return null;
  if (node.inputType === "email" && !/^\S+@\S+\.\S+$/.test(input)) {
    return "Please enter a valid email address.";
  }
  if (node.inputType === "number" && Number.isNaN(Number(input))) {
    return "Please enter a valid number.";
  }
  if (node.inputType === "phone" && !/^\+?[0-9\s()-]{7,20}$/.test(input)) {
    return "Please enter a valid phone number.";
  }
  if (node.validationPattern) {
    try {
      if (!new RegExp(node.validationPattern).test(input)) {
        return node.validationMessage || "The response format is not valid. Please try again.";
      }
    } catch (err) {
      logger.warn(`[FLOWS ENGINE] Invalid capture validation pattern on node ${node.id}: ${err.message}`);
    }
  }
  return null;
}

function resolveContextValue(mapping, session, sessionVars, activeWorkflow) {
  const key = String(mapping || "").replace(/[{}]/g, "").trim();
  const history = session?.conversationHistory || [];
  const lastIncoming = [...history].reverse().find(item => item.direction === "incoming");

  if (key === "all_variables") return JSON.stringify(sessionVars || {});
  if (key === "conversation_transcript") {
    return history.map(item => `${item.direction === "incoming" ? "Customer" : "Bot"}: ${item.text || ""}`).join("\n");
  }
  if (key === "last_user_message") return lastIncoming?.text || "";
  if (key === "run_id") return session?.runId || "";
  if (key === "workflow_name") return activeWorkflow?.name || "";
  if (key === "flow_started_at") return session?.startedAt?.toISOString?.() || "";
  if (key === "flow_completed_at") return session?.completedAt?.toISOString?.() || new Date().toISOString();

  const val = sessionVars?.[key];
  if (val === undefined || val === null) return "";
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

function resolveSheetValue(headerName, mappings, session, sessionVars, activeWorkflow) {
  const normalizedHeader = String(headerName || "").trim();
  const configuredMapping = mappings?.[headerName] ?? mappings?.[normalizedHeader];
  return resolveContextValue(configuredMapping || normalizedHeader, session, sessionVars, activeWorkflow);
}

function formatDirectMediaUrl(urlStr, mediaType = 'image', hostUrl = '') {
  if (!urlStr || typeof urlStr !== 'string') return '';
  let url = urlStr.trim();

  // 1. Check if user pasted a Google Search/Imgres URL
  if (url.includes('google.com/imgres') || (url.includes('google.') && url.includes('imgurl='))) {
    try {
      const parsed = new URL(url);
      const imgUrlParam = parsed.searchParams.get('imgurl');
      if (imgUrlParam) {
        url = decodeURIComponent(imgUrlParam);
      }
    } catch (e) {
      const match = url.match(/[?&]imgurl=([^&]+)/);
      if (match && match[1]) {
        url = decodeURIComponent(match[1]);
      }
    }
  }

  // 2. Handle Google Drive view/open links
  if (url.includes('drive.google.com/file/d/')) {
    const match = url.match(/\/file\/d\/([^\/]+)/);
    if (match && match[1]) {
      url = `https://drive.google.com/uc?export=download&id=${match[1]}`;
    }
  }

  // 3. Handle relative local paths
  if (url.startsWith('/')) {
    const base = (hostUrl || process.env.PUBLIC_URL || 'http://localhost:5000').replace(/\/$/, '');
    url = `${base}${url}`;
  }

  return url;
}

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
    logger.error("[FLOWS SERVICE] Google auth error: " + err.message);
    throw new Error("Google auth error: " + err.message);
  }
}

// Helper to format Google Drive / Sheets / relative URLs into direct public/download endpoints
function formatDirectMediaUrl(url, mediaType = "image", hostUrl = "http://localhost:5000") {
  if (!url) return "";
  let cleanUrl = url.trim();

  // 0. Relative local upload URL (/uploads/...) -> Full public URL
  if (cleanUrl.startsWith("/uploads/") || cleanUrl.startsWith("uploads/")) {
    const relPath = cleanUrl.startsWith("/") ? cleanUrl : `/${cleanUrl}`;
    const fullUrl = `${hostUrl.replace(/\/$/, "")}${relPath}`;
    logger.info(`[FLOWS SERVICE] Resolved relative path "${cleanUrl}" to public URL: "${fullUrl}"`);
    return fullUrl;
  }

  // 1. Google Spreadsheets link (convert /edit... to /export?format=pdf)
  const sheetsMatch = cleanUrl.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (sheetsMatch && sheetsMatch[1]) {
    const sheetId = sheetsMatch[1];
    return `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=pdf`;
  }

  // 2. Google Docs link (convert /edit... to /export?format=pdf)
  const docMatch = cleanUrl.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/);
  if (docMatch && docMatch[1]) {
    const docId = docMatch[1];
    return `https://docs.google.com/document/d/${docId}/export?format=pdf`;
  }

  // 3. Google Drive / Google Video links (convert view/share link to direct media stream)
  const gdriveMatch = cleanUrl.match(/(?:drive\.google\.com\/(?:file\/d\/|open\?id=)|docs\.google\.com\/(?:videos|file)\/d\/)([a-zA-Z0-9_-]+)/);
  if (gdriveMatch && gdriveMatch[1]) {
    const fileId = gdriveMatch[1];
    if (mediaType === "image" || mediaType === "video") {
      return `https://lh3.googleusercontent.com/d/${fileId}`;
    }
    return `https://drive.google.com/uc?export=download&id=${fileId}&confirm=t`;
  }

  return cleanUrl;
}

/**
 * Robustly find a contact for a user matching various phone number formats
 * (+countryCode, without +, 10-digit local, normalized)
 */
async function findContactByPhone(userId, rawPhone) {
  if (!userId || !rawPhone) return null;
  const rawStr = rawPhone.toString().trim();
  const cleanDigits = rawStr.replace(/\D/g, '');
  const normalized = normalizePhone(rawStr);

  const phoneCandidates = Array.from(new Set([
    rawStr,
    cleanDigits,
    `+${cleanDigits}`,
    normalized,
    `+${normalized}`
  ])).filter(Boolean);

  let contact = await Contact.findOne({
    userId,
    phone: { $in: phoneCandidates }
  });

  if (!contact && cleanDigits.length >= 10) {
    const last10 = cleanDigits.slice(-10);
    contact = await Contact.findOne({
      userId,
      phone: new RegExp(last10 + '$')
    });
  }

  return contact;
}

class WorkflowEngine {
  /**
   * Sync outgoing workflow message to Redis chat summary and Sorted Set
   * to ensure CRM chat list immediately displays the latest message snippet and moves to the top
   */
  async syncMessageToChatCache({ userId, to, message }) {
    try {
      if (!userId || !to || !message) return;
      const userIdStr = userId.toString();
      const cleanPhone = (to || '').replace(/\D/g, '');
      const contact = await findContactByPhone(userId, to);
      const existingSummary = await cacheService.getChatSummary(userIdStr, to);

      const chatSummary = {
        _id: contact ? contact._id : (existingSummary?._id || undefined),
        phone: to,
        name: contact ? (contact.name || to) : (existingSummary?.name || to),
        email: contact?.email || existingSummary?.email || '',
        tags: contact?.tags || existingSummary?.tags || ['New Lead'],
        notes: contact?.notes || existingSummary?.notes || '',
        about: contact?.about || existingSummary?.about || 'Hey there! I am using WhatsApp.',
        lastActivity: new Date(message.createdAt || Date.now()),
        isSaved: !!contact || !!existingSummary?.isSaved,
        isStarred: contact ? !!contact.isStarred : !!existingSummary?.isStarred,
        needsAction: contact ? !!contact.needsAction : !!existingSummary?.needsAction,
        assignedAgentId: contact ? contact.assignedAgentId : (existingSummary?.assignedAgentId || null),
        customAttributes: contact && contact.customAttributes ? (contact.customAttributes instanceof Map ? Object.fromEntries(contact.customAttributes) : contact.customAttributes) : (existingSummary?.customAttributes || {}),
        unreadCount: 0,
        lastMessage: {
          _id: message._id,
          metaMessageId: message.metaMessageId,
          content: message.content,
          direction: message.direction,
          createdAt: message.createdAt || new Date(),
          type: message.type,
          status: message.status
        }
      };

      const timestamp = new Date(message.createdAt || Date.now()).getTime();
      await cacheService.updateChatSummary(userIdStr, to, chatSummary, timestamp);
      if (cleanPhone && cleanPhone !== to) {
        await cacheService.updateChatSummary(userIdStr, cleanPhone, chatSummary, timestamp);
      }
      await cacheService.pushRecentMessage(userIdStr, to, message);
      if (cleanPhone && cleanPhone !== to) {
        await cacheService.pushRecentMessage(userIdStr, cleanPhone, message);
      }
      logger.info(`[FLOWS ENGINE CACHE] Synced chat cache for ${to} in Redis with score ${timestamp}`);
    } catch (err) {
      logger.warn(`[FLOWS ENGINE CACHE SYNC WARNING] Failed to sync chat cache for ${to}: ${err.message}`);
    }
  }

  /**
   * Main entrypoint for processing incoming messages in real-time
   */
  async handleIncomingMessage(userId, msg, normalizedPhone, contactName, setting, io) {
    try {
      // Check for active session in MongoDB first
      let session = await WorkflowSession.findOne({ userId, contactPhone: normalizedPhone });
      let activeWorkflow = null;

      if (session) {
        const THREE_HOURS_MS = 6 * 60 * 60 * 1000;
        const lastTime = new Date(session.lastInteraction || session.updatedAt || session.startedAt).getTime();
        if (Date.now() - lastTime > THREE_HOURS_MS) {
          logger.info(`[FLOWS ENGINE] Session for customer ${normalizedPhone} expired after 6 hours of inactivity. Clearing session.`);
          await WorkflowSession.deleteOne({ _id: session._id });
          session = null;
        } else {
          session.lastInteraction = new Date();
          await session.save();
        }
      }

      if (session) {
        activeWorkflow = await Workflow.findOne({ _id: session.workflowId, userId, isActive: true });
        if (!activeWorkflow) {
          logger.info(`[FLOWS ENGINE] Session workflow ${session.workflowId} not found or inactive. Clearing session.`);
          await WorkflowSession.deleteOne({ _id: session._id });
          session = null;
        }
      }

      const rawUserText = msg.type === "text"
        ? (msg.text?.body?.trim() || "")
        : msg.type === "button"
        ? (msg.button?.text?.trim() || msg.button?.payload?.trim() || "")
        : msg.type === "interactive"
        ? (msg.interactive?.button_reply?.title?.trim() || msg.interactive?.list_reply?.title?.trim() || "")
        : "";
      const userText = rawUserText.toLowerCase();

      let matchedVariables = {};

      if (!session) {
        // Find all active bot workflows for this user
        const activeWorkflows = await Workflow.find({ userId, isActive: true, type: 'bot' });
        if (!activeWorkflows || activeWorkflows.length === 0) {
          return false; // No active workflows, let typical inbox handling happen
        }

        // A. Match trigger rules / patterns / keywords
        if (rawUserText !== "") {
          const matchResult = matchWorkflowTrigger(activeWorkflows, rawUserText);
          if (matchResult) {
            activeWorkflow = matchResult.matchedWorkflow;
            matchedVariables = matchResult.extractedVariables || {};
          }
        }

        // B. Match button clicks/list replies (if session was lost/expired but buttons are clicked)
        if (!activeWorkflow && (msg.type === "interactive" || msg.type === "button")) {
          if (msg.type === "interactive" && msg.interactive?.type === "button_reply") {
            const clickedBtnId = msg.interactive.button_reply.id;
            for (const wf of activeWorkflows) {
              if (wf.nodes) {
                const nodeMatch = Object.values(wf.nodes).some(node => node.type === "button" && node.edges && node.edges[clickedBtnId]);
                if (nodeMatch) {
                  activeWorkflow = wf;
                  break;
                }
              }
            }
          } else if (msg.type === "interactive" && msg.interactive?.type === "list_reply") {
            const selectedRowId = msg.interactive.list_reply.id;
            for (const wf of activeWorkflows) {
              if (wf.nodes) {
                const nodeMatch = Object.values(wf.nodes).some(node => node.type === "list" && node.edges && node.edges[selectedRowId]);
                if (nodeMatch) {
                  activeWorkflow = wf;
                  break;
                }
              }
            }
          }
        }

        // C. Match text/button text to button (fallback)
        if (!activeWorkflow && userText !== "") {
          for (const wf of activeWorkflows) {
            if (wf.nodes) {
              const hasTextBtnMatch = Object.values(wf.nodes).some(node => {
                if (node.type === "button" && node.buttons) {
                  const matchedBtn = node.buttons.find(btn => btn.title.trim().toLowerCase() === userText);
                  return matchedBtn && node.edges?.[matchedBtn.id];
                }
                return false;
              });
              if (hasTextBtnMatch) {
                activeWorkflow = wf;
                break;
              }
            }
          }
        }
      }

      if (!activeWorkflow) {
        return false; // No active workflows matching trigger, let typical inbox handling happen
      }

      logger.info(`[FLOWS ENGINE] Evaluating incoming message for user: ${userId}, contact: ${normalizedPhone} on active workflow: "${activeWorkflow.name}"`);

      // Fetch flow credentials (user setting + Google Sheets Settings)
      const flowSetting = await FlowSetting.findOne({ userId });
      const credentials = {
        phoneNumberId: setting.phoneNumberId,
        whatsappToken: setting.accessToken,
        googleSheetsUrl: flowSetting?.googleSheetsUrl || "",
        googleSheetsApiKey: flowSetting?.googleSheetsApiKey || "",
        googleSheetsServiceAccountEmail: flowSetting?.googleSheetsServiceAccountEmail || "",
        googleSheetsServiceAccountPrivateKey: flowSetting?.googleSheetsServiceAccountPrivateKey || ""
      };

      if (!credentials.phoneNumberId || !credentials.whatsappToken) {
        logger.warn(`[FLOWS ENGINE] Credentials missing for user ${userId}. Skipping flow processing.`);
        return false;
      }

      // Evaluate triggers and dynamic variables
      let isTriggerWord = false;
      if (rawUserText !== "") {
        const triggerEval = evaluateWorkflowTriggers(activeWorkflow, rawUserText);
        if (triggerEval.matched) {
          isTriggerWord = true;
          if (triggerEval.variables && Object.keys(triggerEval.variables).length > 0) {
            matchedVariables = { ...matchedVariables, ...triggerEval.variables };
          }
        }
      }

      if (!isTriggerWord && session) {
        session.conversationHistory = session.conversationHistory || [];
        session.conversationHistory.push(getMessageSnapshot(msg));
        session.lastInteraction = new Date();
        await session.save();
      }

      // A. TRIGGER MATCH - Start a fresh flow session
      if (isTriggerWord) {
        logger.info(`[FLOWS ENGINE] Trigger rule matched for ${normalizedPhone} on flow: "${activeWorkflow.name}". Resetting session with variables: ${JSON.stringify(matchedVariables)}`);
        // Clean up any stale AI session to prevent interference
        await AiSession.deleteMany({ userId, contactPhone: normalizedPhone });

        const initialVars = {
          wa_name: contactName || "Valued Customer",
          whatsapp_name: contactName || "Valued Customer",
          sender_name: contactName || "Valued Customer",
          name: contactName || "Valued Customer",
          wa_phone: normalizedPhone,
          whatsapp_phone: normalizedPhone,
          sender_phone: normalizedPhone,
          phone: normalizedPhone,
          ...matchedVariables
        };

        // Dynamically determine initial node ID
        let initialNodeId = "start";
        if (!activeWorkflow.nodes?.["start"]) {
          const subTriggerId = Object.keys(activeWorkflow.nodes || {}).find(
            nk => activeWorkflow.nodes[nk]?.type === "subflow_trigger"
          );
          initialNodeId = subTriggerId || Object.keys(activeWorkflow.nodes || {})[0] || "start";
        }

        if (!session) {
          session = new WorkflowSession({
            userId,
            contactPhone: normalizedPhone,
            currentNodeId: initialNodeId,
            workflowId: activeWorkflow._id,
            variables: initialVars,
            conversationHistory: [getMessageSnapshot(msg)],
            capturedInputs: [],
            lastInteraction: new Date()
          });
        } else {
          session.currentNodeId = initialNodeId;
          session.workflowId = activeWorkflow._id;
          session.variables = initialVars;
          session.conversationHistory = [getMessageSnapshot(msg)];
          session.capturedInputs = [];
          session.runId = new (require('mongoose').Types.ObjectId)().toString();
          session.startedAt = new Date();
          session.completedAt = null;
          session.sheetWriteStatus = 'not_started';
          session.lastInteraction = new Date();
        }
        await session.save();

        const startNode = activeWorkflow.nodes?.[initialNodeId];
        if (startNode) {
          await this.executeWorkflowNode({ to: normalizedPhone, node: startNode, credentials, session, activeWorkflow, io });
        } else {
          logger.error(`[FLOWS ENGINE] Starting node missing in workflow config: ${activeWorkflow._id}`);
        }
        return true;
      }

      // WHATSAPP NATIVE FORM SUBMISSION (nfm_reply)
      if (msg.type === "interactive" && msg.interactive?.type === "nfm_reply") {
        const nfmReply = msg.interactive.nfm_reply;
        let answers = {};
        try {
          answers = JSON.parse(nfmReply.response_json || "{}");
        } catch (e) {
          logger.error(`[FLOWS ENGINE] Error parsing nfm_reply response_json: ${e.message}`);
        }

        logger.info(`[FLOWS ENGINE] Native Flow form submitted by ${normalizedPhone}:`, answers);

        if (!session) {
          const activeWorkflows = await Workflow.find({ userId, isActive: true });
          for (const wf of activeWorkflows) {
            if (wf.nodes) {
              const hasNativeFlow = Object.values(wf.nodes).some(n => n.type === 'native_flow');
              if (hasNativeFlow) {
                activeWorkflow = wf;
                break;
              }
            }
          }
          if (activeWorkflow) {
            session = new WorkflowSession({
              userId,
              contactPhone: normalizedPhone,
              workflowId: activeWorkflow._id,
              currentNodeId: 'start',
              variables: {},
              lastInteraction: new Date()
            });
          }
        }

        if (session) {
          if (!session.variables) {
            session.variables = new Map();
          }
          Object.entries(answers).forEach(([ansKey, ansVal]) => {
            session.variables.set(ansKey, ansVal);
            session.variables.set(`flow.${ansKey}`, ansVal);
          });
          session.variables.set('last_flow_response', JSON.stringify(answers));
          session.lastInteraction = new Date();
          await session.save();

          const currentNode = activeWorkflow?.nodes?.[session.currentNodeId];
          const nextTargetId = currentNode?.next;

          if (nextTargetId) {
            const targets = Array.isArray(nextTargetId) ? nextTargetId : [nextTargetId];
            const validTargets = targets.filter(id => activeWorkflow.nodes?.[id]);
            if (validTargets.length > 0) {
              session.currentNodeId = validTargets[0];
              await session.save();
              for (const tid of validTargets) {
                const tNode = activeWorkflow.nodes[tid];
                await this.executeWorkflowNode({ to: normalizedPhone, node: tNode, credentials, session, activeWorkflow, io });
              }
              return true;
            }
          }
          return true;
        }
      }

      // B. BUTTON CLICK - Handle option buttons routing
      if (msg.type === "interactive" && msg.interactive?.type === "button_reply") {
        const clickedBtnId = msg.interactive.button_reply.id;
        const clickedBtnTitle = msg.interactive.button_reply.title;
        logger.info(`[FLOWS ENGINE] Button selected: ${clickedBtnId} ("${clickedBtnTitle}") by ${normalizedPhone}`);

        // Find which node has this button ID configured in its edges
        let targetNodeId = null;
        let owningNode = null;

        if (activeWorkflow.nodes) {
          for (const nodeKey of Object.keys(activeWorkflow.nodes)) {
            const node = activeWorkflow.nodes[nodeKey];
            if (node.type === "button" && node.edges && node.edges[clickedBtnId]) {
              targetNodeId = node.edges[clickedBtnId];
              owningNode = node;
              break;
            }
          }
        }

        const targets = Array.isArray(targetNodeId) ? targetNodeId : [targetNodeId];
        const firstValidTarget = targets.find(id => activeWorkflow.nodes?.[id]);

        if (firstValidTarget) {
          let variables = session ? Object.fromEntries(session.variables) : {};
          if (owningNode && owningNode.saveToVariable) {
            variables[owningNode.saveToVariable] = clickedBtnTitle;
            logger.info(`[FLOWS ENGINE] Variable saved: {${owningNode.saveToVariable}} = "${clickedBtnTitle}"`);
          }

          if (!session) {
            session = new WorkflowSession({
              userId,
              contactPhone: normalizedPhone,
              currentNodeId: firstValidTarget,
              workflowId: activeWorkflow._id,
              variables: {
                ...variables,
                phone: normalizedPhone,
                name: contactName || "Valued Customer"
              },
              lastInteraction: new Date()
            });
          } else {
            session.currentNodeId = firstValidTarget;
            session.variables = variables;
            session.lastInteraction = new Date();
          }
          await session.save();

          // Execute targets
          for (const tid of targets) {
            const tNode = activeWorkflow.nodes[tid];
            if (!tNode) continue;
            await this.executeWorkflowNode({ to: normalizedPhone, node: tNode, credentials, session, activeWorkflow, io });
          }
          return true;
        } else {
          logger.info(`[FLOWS ENGINE] Clicked button "${clickedBtnId}" has no visual output branch. Ending flow.`);
          if (session) {
            await WorkflowSession.deleteOne({ _id: session._id });
          }
          return true;
        }
      }

      // B2. LIST REPLY - Handle list menu row selection routing
      if (msg.type === "interactive" && msg.interactive?.type === "list_reply") {
        const selectedRowId = msg.interactive.list_reply.id;
        const selectedRowTitle = msg.interactive.list_reply.title;
        logger.info(`[FLOWS ENGINE] List row selected: ${selectedRowId} ("${selectedRowTitle}") by ${normalizedPhone}`);

        let targetNodeId = null;
        let owningNode = null;

        if (activeWorkflow.nodes) {
          for (const nodeKey of Object.keys(activeWorkflow.nodes)) {
            const node = activeWorkflow.nodes[nodeKey];
            if (node.type === "list" && node.edges && node.edges[selectedRowId]) {
              targetNodeId = node.edges[selectedRowId];
              owningNode = node;
              break;
            }
          }
        }

        const listTargets = Array.isArray(targetNodeId) ? targetNodeId : [targetNodeId];
        const firstListTarget = listTargets.find(id => activeWorkflow.nodes?.[id]);

        if (firstListTarget) {
          let variables = session ? Object.fromEntries(session.variables) : {};
          if (owningNode && owningNode.saveToVariable) {
            variables[owningNode.saveToVariable] = selectedRowTitle;
            logger.info(`[FLOWS ENGINE] Variable saved: {${owningNode.saveToVariable}} = "${selectedRowTitle}"`);
          }

          if (!session) {
            session = new WorkflowSession({
              userId,
              contactPhone: normalizedPhone,
              currentNodeId: firstListTarget,
              workflowId: activeWorkflow._id,
              variables: { ...variables, phone: normalizedPhone, name: contactName || "Valued Customer" },
              lastInteraction: new Date()
            });
          } else {
            session.currentNodeId = firstListTarget;
            session.variables = variables;
            session.lastInteraction = new Date();
          }
          await session.save();

          for (const tid of listTargets) {
            const tNode = activeWorkflow.nodes[tid];
            if (!tNode) continue;
            await this.executeWorkflowNode({ to: normalizedPhone, node: tNode, credentials, session, activeWorkflow, io });
          }
          return true;
        } else {
          logger.info(`[FLOWS ENGINE] Selected list row "${selectedRowId}" has no output branch. Ending flow.`);
          if (session) await WorkflowSession.deleteOne({ _id: session._id });
          return true;
        }
      }

      // C. TEXT / BUTTON TO BUTTON MATCHING (Fallback for users typing option title or clicking template quick reply)
      if ((msg.type === "text" || msg.type === "button") && userText !== "") {
        let matchedButtonNodeId = null;
        let matchedButtonOwningNode = null;
        let matchedButtonTitle = "";

        if (activeWorkflow.nodes) {
          for (const nodeKey of Object.keys(activeWorkflow.nodes)) {
            const node = activeWorkflow.nodes[nodeKey];
            if (node.type === "button" && node.buttons) {
              const matchedBtn = node.buttons.find(btn => btn.title.trim().toLowerCase() === userText);
              if (matchedBtn && node.edges?.[matchedBtn.id]) {
                matchedButtonNodeId = node.edges[matchedBtn.id];
                matchedButtonOwningNode = node;
                matchedButtonTitle = matchedBtn.title;
                break;
              }
            }
          }
        }

        const matchedTargets = Array.isArray(matchedButtonNodeId) ? matchedButtonNodeId : [matchedButtonNodeId];
        const firstValid = matchedTargets.find(id => activeWorkflow.nodes?.[id]);

        if (firstValid) {
          let variables = session ? Object.fromEntries(session.variables) : {};
          if (matchedButtonOwningNode && matchedButtonOwningNode.saveToVariable) {
            variables[matchedButtonOwningNode.saveToVariable] = matchedButtonTitle;
          }

          if (!session) {
            session = new WorkflowSession({
              userId,
              contactPhone: normalizedPhone,
              currentNodeId: firstValid,
              workflowId: activeWorkflow._id,
              variables: {
                ...variables,
                phone: normalizedPhone,
                name: contactName || "Valued Customer"
              },
              lastInteraction: new Date()
            });
          } else {
            session.currentNodeId = firstValid;
            session.variables = variables;
            session.lastInteraction = new Date();
          }
          await session.save();

          for (const tid of matchedTargets) {
            const tNode = activeWorkflow.nodes[tid];
            if (!tNode) continue;
            await this.executeWorkflowNode({ to: normalizedPhone, node: tNode, credentials, session, activeWorkflow, io });
          }
          return true;
        }
      }

      // If no session exists and it did not match trigger keyword/buttons, ignore it
      if (!session) {
        return false;
      }

      // D. SESSION EXISTS - Advance conversation at current state node
      const currentNode = activeWorkflow.nodes?.[session.currentNodeId];
      if (!currentNode) {
        logger.warn(`[FLOWS ENGINE] Session node "${session.currentNodeId}" not found in workflow. Resetting.`);
        session.currentNodeId = "start";
        session.lastInteraction = new Date();
        await session.save();

        const startNode = activeWorkflow.nodes?.["start"];
        if (startNode) {
          await this.executeWorkflowNode({ to: normalizedPhone, node: startNode, credentials, session, activeWorkflow, io });
        }
        return true;
      }

      // Retry a failed Sheets node when the customer sends another message.
      if (currentNode.type === "sheets") {
        await this.executeWorkflowNode({ to: normalizedPhone, node: currentNode, credentials, session, activeWorkflow, io });
        return true;
      }

      // CAPTURE INPUT NODE - validate and store the next customer response
      if (currentNode.type === "capture") {
        if (msg.type !== "text") {
          return true;
        }

        const inputValue = msg.text?.body || "";
        const validationError = validateCapturedInput(inputValue, currentNode);
        if (validationError) {
          await this.sendTextMessage(normalizedPhone, validationError, credentials);
          session.lastInteraction = new Date();
          await session.save();
          return true;
        }

        const variables = Object.fromEntries(session.variables || []);
        const variableName = (currentNode.inputVariable || "user_input").trim();
        variables[variableName] = inputValue.trim();
        session.variables = variables;
        session.capturedInputs = session.capturedInputs || [];
        session.capturedInputs.push({
          variable: variableName,
          value: inputValue.trim(),
          nodeId: currentNode.id,
          timestamp: new Date()
        });

        const nextTargets = currentNode.next;
        const targets = Array.isArray(nextTargets) ? nextTargets : [nextTargets];
        const validTargets = targets.filter(id => id && activeWorkflow.nodes?.[id]);
        if (validTargets.length > 0) {
          session.currentNodeId = validTargets[0];
          session.lastInteraction = new Date();
          await session.save();
          for (const tid of validTargets) {
            await this.executeWorkflowNode({ to: normalizedPhone, node: activeWorkflow.nodes[tid], credentials, session, activeWorkflow, io });
          }
        } else {
          session.completedAt = new Date();
          await session.save();
          await WorkflowSession.deleteOne({ _id: session._id });
        }
        return true;
      }

      // If waiting for button or list selection, retain active flow state and ignore plain text answers
      if (currentNode.type === "button" || currentNode.type === "list") {
        logger.info(`[FLOWS ENGINE] Contact ${normalizedPhone} answered text but flow is waiting for option selection. Keeping session active.`);
        return true;
      }

      // If text node, transition automatically on any input reply
      if (currentNode.type === "text") {
        const nextTargets = currentNode.next;
        let variables = Object.fromEntries(session.variables);

        if (currentNode.saveToVariable && msg.type === "text") {
          variables[currentNode.saveToVariable] = msg.text.body;
          logger.info(`[FLOWS ENGINE] Saved Text Variable: {${currentNode.saveToVariable}} = "${msg.text.body}"`);
        }

        if (nextTargets) {
          const targets = Array.isArray(nextTargets) ? nextTargets : [nextTargets];
          const validTargets = targets.filter(id => activeWorkflow.nodes?.[id]);

          if (validTargets.length > 0) {
            session.currentNodeId = validTargets[0];
            session.variables = variables;
            session.lastInteraction = new Date();
            await session.save();

            for (const tid of validTargets) {
              const tNode = activeWorkflow.nodes[tid];
              await this.executeWorkflowNode({ to: normalizedPhone, node: tNode, credentials, session, activeWorkflow, io });
            }
            return true;
          } else {
            logger.info(`[FLOWS ENGINE] Terminal text node reached. Clearing session for ${normalizedPhone}`);
            await WorkflowSession.deleteOne({ _id: session._id });
            return true;
          }
        } else {
          logger.info(`[FLOWS ENGINE] Terminal text node reached. Clearing session for ${normalizedPhone}`);
          await WorkflowSession.deleteOne({ _id: session._id });
          return true;
        }
      }

      return false;
    } catch (err) {
      logger.error("[FLOWS ENGINE ERROR] Exception handling incoming message: " + err.message, err.stack);
      return false;
    }
  }

  /**
   * Evaluates logic, triggers service integrations, and sends reply messages
   */
  async executeWorkflowNode({ to, node, credentials, session, activeWorkflow, io }) {
    try {
      const sessionVars = session ? Object.fromEntries(session.variables) : {};

      // AI / LLM NODE EXECUTION
      if (node.type === "ai_llm") {
        logger.info(`[FLOWS ENGINE] AI/LLM Node (${node.id}) triggered for customer ${to}...`);
        let generatedReply = "";

        try {
          const modelName = node.model || 'gpt-4o-mini';
          const sysPrompt = node.systemPrompt || 'You are an intelligent customer support assistant.';
          let userPrompt = node.userPrompt || 'Customer question: {{last_message}}';

          // Substitute session variables in user prompt
          if (sessionVars) {
            Object.keys(sessionVars).forEach(vKey => {
              userPrompt = userPrompt.replace(new RegExp(`\\{\\{${vKey}\\}\\}`, 'g'), sessionVars[vKey]);
            });
          }

          if (process.env.OPENAI_API_KEY && (modelName.startsWith('gpt') || modelName.startsWith('deepseek'))) {
            const OpenAI = require('openai');
            const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
            const response = await openai.chat.completions.create({
              model: modelName.startsWith('gpt') ? modelName : 'gpt-4o-mini',
              messages: [
                { role: 'system', content: sysPrompt },
                { role: 'user', content: userPrompt }
              ],
              temperature: node.temperature ?? 0.7,
              max_tokens: node.maxTokens ?? 500
            });
            generatedReply = response.choices?.[0]?.message?.content?.trim() || "";
          } else if (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) {
            const { GoogleGenerativeAI } = require('@google/generative-ai');
            const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
            const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
            const result = await model.generateContent(`${sysPrompt}\n\n${userPrompt}`);
            generatedReply = result.response.text().trim();
          } else {
            generatedReply = `[AI Assistant]: Thank you for reaching out! Regarding your inquiry: "${userPrompt.slice(0, 60)}...", our automated assistant has processed your request.`;
          }
        } catch (aiErr) {
          logger.error(`[FLOWS ENGINE ERROR] AI Node execution failed: ${aiErr.message}`);
          generatedReply = "I am processing your request. Please hold on or reply to connect with support.";
        }

        // Save AI response to session variable
        const varName = node.saveToVariable || 'ai_response';
        if (session) {
          session.variables = { ...sessionVars, [varName]: generatedReply };
          await session.save();
        }

        // Send AI message to customer on WhatsApp
        try {
          const whatsappService = require('./whatsapp.service');
          if (whatsappService.sendMessage) {
            await whatsappService.sendMessage({
              to,
              type: 'text',
              text: { body: generatedReply },
              userId: activeWorkflow.userId,
              io
            });
          }
        } catch (sendErr) {
          logger.error(`[FLOWS ENGINE] Error sending AI reply message: ${sendErr.message}`);
        }

        // Transition to next target node if connected
        const nextTargetId = node.next;
        if (nextTargetId && session) {
          const tNode = activeWorkflow.nodes?.[nextTargetId];
          if (tNode) {
            session.currentNodeId = nextTargetId;
            session.lastInteraction = new Date();
            await session.save();
            await this.executeWorkflowNode({ to, node: tNode, credentials, session, activeWorkflow, io });
            return;
          }
        }
        return;
      }

      // Delay / Wait Node background execution
      if (node.type === "delay") {
        let duration = parseInt(node.duration, 10);
        if (isNaN(duration) || duration < 1 || duration > 30) {
          duration = 3;
        }

        logger.info(`[FLOWS ENGINE] Delay Node (${node.id}) triggered. Pausing for ${duration}s for customer ${to}...`);

        // Perform non-blocking pause
        await new Promise(r => setTimeout(r, duration * 1000));

        const nextTargetId = node.next;
        if (nextTargetId && session) {
          const tNode = activeWorkflow.nodes?.[nextTargetId];
          if (tNode) {
            session.currentNodeId = nextTargetId;
            session.lastInteraction = new Date();
            await session.save();

            logger.info(`[FLOWS ENGINE] Delay Node complete. Transitioning customer ${to} to next node: ${nextTargetId}`);
            await this.executeWorkflowNode({ to, node: tNode, credentials, session, activeWorkflow, io });
            return;
          }
        }

        if (session) {
          logger.info(`[FLOWS ENGINE] Delay Node terminal reached. Deleting session.`);
          await WorkflowSession.deleteOne({ _id: session._id });
        }
        return;
      }

      // Template Node execution
      if (node.type === "template") {
        logger.info(`[FLOWS ENGINE] Template Node (${node.id}) triggered for customer ${to}...`);

        // 1. Resolve body parameters from templateParams record in the exact order of appearance in template body
        let bodyParams = [];
        try {
          const { Template } = require('../models');
          const matchedTemplate = await Template.findById(node.templateId);
          if (matchedTemplate) {
            const bodyText = matchedTemplate.body || '';
            const rawMatches = bodyText.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [];
            const placeholders = Array.from(new Set(rawMatches.map(m => m.replace(/[{}]/g, '').trim())));

            const mappings = node.templateParams || {};
            bodyParams = placeholders.map(keyName => {
              const mappedVar = mappings[keyName] || '';
              const cleanedVar = mappedVar.replace(/[{}]/g, '').trim();
              return sessionVars[cleanedVar] || "";
            });
          }
        } catch (templateFetchErr) {
          logger.error(`[FLOWS ENGINE ERROR] Failed to fetch template layout: ${templateFetchErr.message}`);
        }

        // 2. Invoke sendTemplateMessageHelper
        try {
          const templateMessageService = require('./templateMessage.service');
          await templateMessageService.sendTemplateMessageHelper({
            userId: activeWorkflow.userId,
            phone: to,
            templateId: node.templateId,
            bodyParams,
            headerParam: node.headerParam || node.mediaUrl || null,
            headerFileName: node.headerFileName || node.mediaFileName || null,
            authType: 'SYSTEM',
            io
          });
          logger.info(`[FLOWS ENGINE] Template sent successfully to customer ${to}.`);
        } catch (sendErr) {
          logger.error(`[FLOWS ENGINE ERROR] Failed to send template in flow to customer ${to}: ${sendErr.message}`);
        }

        // 3. Transition to next node if any
        const nextTargetId = node.next;
        if (nextTargetId && session) {
          const tNode = activeWorkflow.nodes?.[nextTargetId];
          if (tNode) {
            session.currentNodeId = nextTargetId;
            session.lastInteraction = new Date();
            await session.save();

            logger.info(`[FLOWS ENGINE] Transitioning customer ${to} to next node: ${nextTargetId}`);
            await this.executeWorkflowNode({ to, node: tNode, credentials, session, activeWorkflow, io });
            return;
          }
        }

        if (session) {
          logger.info(`[FLOWS ENGINE] Template Node terminal reached. Deleting session.`);
          await WorkflowSession.deleteOne({ _id: session._id });
        }
        return;
      }

      // Catalog Node execution
      if (node.type === "catalog") {
        logger.info(`[FLOWS ENGINE] Catalog Node (${node.id}) triggered for customer ${to}...`);
        const catalogType = node.catalogType || "SINGLE";

        try {
          if (catalogType === "SINGLE" && node.catalogProduct) {
            const spmService = require('./spm.service');
            const { Product } = require('../models');
            const prod = node.catalogProduct;
            let cleanSku = typeof prod === 'string' ? prod : (prod.retailerId || prod.retailer_id || prod.id);

            // Fallback: If cleanSku is a 24-char ObjectId string, resolve real retailerId SKU from DB
            if (cleanSku && /^[0-9a-fA-F]{24}$/.test(cleanSku)) {
              const dbProd = await Product.findOne({ userId: activeWorkflow.userId, _id: cleanSku });
              if (dbProd && dbProd.retailerId) {
                cleanSku = dbProd.retailerId;
              }
            }

            if (cleanSku) {
              await spmService.sendSingleProduct(
                activeWorkflow.userId,
                {
                  phone: to,
                  productRetailerId: cleanSku,
                  bodyText: node.text || node.headerText || 'Check out our featured product!',
                  footerText: node.footerText || ''
                },
                io
              );
            }
          } else if (catalogType === "MULTI" && node.catalogProducts && node.catalogProducts.length > 0) {
            const mpmService = require('./mpm.service');
            const { Product } = require('../models');

            const items = [];
            for (const p of node.catalogProducts) {
              let sku = typeof p === 'string' ? p : (p.retailerId || p.retailer_id || p.id);
              if (sku && /^[0-9a-fA-F]{24}$/.test(sku)) {
                const dbP = await Product.findOne({ userId: activeWorkflow.userId, _id: sku });
                if (dbP && dbP.retailerId) sku = dbP.retailerId;
              }
              if (sku) items.push({ product_retailer_id: sku });
            }

            if (items.length > 0) {
              await mpmService.sendMultiProduct(
                activeWorkflow.userId,
                {
                  phone: to,
                  headerText: (node.headerText || 'Our Catalog').slice(0, 60),
                  bodyText: node.text || 'Explore items from our store below:',
                  footerText: (node.footerText || '').slice(0, 60),
                  sections: [
                    {
                      title: (node.catalogSectionTitle || 'Featured Items').slice(0, 24),
                      product_items: items
                    }
                  ]
                },
                io
              );
            }
          } else if (catalogType === "CAROUSEL" && node.catalogProducts && node.catalogProducts.length > 0) {
            const carouselService = require('./carousel.service');
            const { Product } = require('../models');

            const cards = [];
            for (const [idx, p] of node.catalogProducts.entries()) {
              let sku = typeof p === 'string' ? p : (p.retailerId || p.retailer_id || p.id);
              if (sku && /^[0-9a-fA-F]{24}$/.test(sku)) {
                const dbP = await Product.findOne({ userId: activeWorkflow.userId, _id: sku });
                if (dbP && dbP.retailerId) sku = dbP.retailerId;
              }
              if (sku) cards.push({ card_index: idx, product_retailer_id: sku });
            }

            if (cards.length > 0) {
              await carouselService.sendProductCarousel(
                activeWorkflow.userId,
                {
                  phone: to,
                  bodyText: node.text || 'Swipe through our product collection:',
                  cards
                },
                io
              );
            }
          }
          logger.info(`[FLOWS ENGINE] Catalog message (${catalogType}) sent successfully to ${to}.`);
        } catch (catErr) {
          logger.error(`[FLOWS ENGINE ERROR] Failed to send catalog message in flow to ${to}: ${catErr.message}`, catErr.stack);
        }

        // Transition to next node if any
        const nextTargetId = node.next;
        if (nextTargetId && session) {
          const tNode = activeWorkflow.nodes?.[nextTargetId];
          if (tNode) {
            session.currentNodeId = nextTargetId;
            session.lastInteraction = new Date();
            await session.save();
            await this.executeWorkflowNode({ to, node: tNode, credentials, session, activeWorkflow, io });
            return;
          }
        }

        if (session) {
          await WorkflowSession.deleteOne({ _id: session._id });
        }
        return;
      }

      // Product Set Node execution
      if (node.type === "product_set") {
        logger.info(`[FLOWS ENGINE] Product Set Node (${node.id}) triggered for customer ${to}...`);
        const productSetId = node.productSetId;

        try {
          if (productSetId) {
            const productSetResolverService = require('./productSetResolver.service');
            const mpmService = require('./mpm.service');

            const resolvedProducts = await productSetResolverService.resolveProductSetToProducts(
              productSetId,
              activeWorkflow.userId
            );

            if (resolvedProducts && resolvedProducts.length > 0) {
              const productItems = resolvedProducts.map(p => ({
                product_retailer_id: p.retailerId
              }));

              await mpmService.sendMultiProduct(
                activeWorkflow.userId,
                {
                  phone: to,
                  headerText: (node.headerText || 'Product Collection').slice(0, 60),
                  bodyText: node.text || 'Browse products from this collection below:',
                  footerText: (node.footerText || '').slice(0, 60),
                  productSetId: productSetId,
                  sections: [
                    {
                      title: (node.sectionTitle || node.productSetName || 'Collection Items').slice(0, 24),
                      product_items: productItems
                    }
                  ]
                },
                io
              );
              logger.info(`[FLOWS ENGINE] Product Set MPM message sent successfully to ${to}.`);
            } else {
              logger.warn(`[FLOWS ENGINE] Product Set ${productSetId} has no valid active products.`);
            }
          } else {
            logger.warn(`[FLOWS ENGINE] Product Set Node ${node.id} has no productSetId configured.`);
          }
        } catch (setErr) {
          logger.error(`[FLOWS ENGINE ERROR] Failed to send Product Set in flow to ${to}: ${setErr.message}`, setErr.stack);
        }

        // Transition to next node if any
        const nextTargetId = node.next;
        if (nextTargetId && session) {
          const tNode = activeWorkflow.nodes?.[nextTargetId];
          if (tNode) {
            session.currentNodeId = nextTargetId;
            session.lastInteraction = new Date();
            await session.save();
            await this.executeWorkflowNode({ to, node: tNode, credentials, session, activeWorkflow, io });
            return;
          }
        }

        if (session) {
          await WorkflowSession.deleteOne({ _id: session._id });
        }
        return;
      }

      // EXECUTE SUBFLOW NODE EXECUTION
      if (node.type === "execute_subflow") {
        logger.info(`[FLOWS ENGINE] Execute Subflow Node (${node.id}) triggered for customer ${to}...`);

        const targetWfId = node.targetWorkflowId;
        const mode = node.subflowExecutionMode || "sync";

        if (!targetWfId) {
          logger.warn(`[FLOWS ENGINE] Execute Subflow Node ${node.id} has no targetWorkflowId configured.`);
          const nextTargetId = node.next;
          if (nextTargetId && session) {
            const tNode = activeWorkflow.nodes?.[nextTargetId];
            if (tNode) {
              session.currentNodeId = nextTargetId;
              await session.save();
              await this.executeWorkflowNode({ to, node: tNode, credentials, session, activeWorkflow, io });
            }
          }
          return;
        }

        // Check recursion depth limit (5 levels max)
        const currentStack = session?.subflowStack || [];
        if (currentStack.length >= 5) {
          logger.error(`[FLOWS ENGINE ERROR] Subflow recursion depth limit exceeded (max 5 levels). Skipping subflow for node ${node.id}`);
          const nextTargetId = node.next;
          if (nextTargetId && session) {
            const tNode = activeWorkflow.nodes?.[nextTargetId];
            if (tNode) {
              session.currentNodeId = nextTargetId;
              await session.save();
              await this.executeWorkflowNode({ to, node: tNode, credentials, session, activeWorkflow, io });
            }
          }
          return;
        }

        // Resolve target workflow
        const targetWorkflow = await Workflow.findOne({ _id: targetWfId, userId: activeWorkflow.userId, isActive: true });
        if (!targetWorkflow) {
          logger.error(`[FLOWS ENGINE ERROR] Target subflow ${targetWfId} not found or inactive for user ${activeWorkflow.userId}`);
          const nextTargetId = node.next;
          if (nextTargetId && session) {
            const tNode = activeWorkflow.nodes?.[nextTargetId];
            if (tNode) {
              session.currentNodeId = nextTargetId;
              await session.save();
              await this.executeWorkflowNode({ to, node: tNode, credentials, session, activeWorkflow, io });
            }
          }
          return;
        }

        // Build input variables for subflow
        let subflowVars = {
          ...sessionVars,
          wa_id: to,
          phone: to,
          whatsapp_phone: to
        };

        if (node.subflowInputVariables && typeof node.subflowInputVariables === 'object') {
          Object.keys(node.subflowInputVariables).forEach(key => {
            let val = String(node.subflowInputVariables[key] || "");
            Object.keys(sessionVars).forEach(vKey => {
              val = val.replace(new RegExp(`\\{\\{${vKey}\\}\\}`, 'g'), sessionVars[vKey] || "");
            });
            subflowVars[key] = val;
          });
        }

        // Find subflow start node (subflow_trigger or start node)
        let subStartNodeId = Object.keys(targetWorkflow.nodes || {}).find(
          nk => targetWorkflow.nodes[nk]?.type === "subflow_trigger"
        ) || "start";

        let subStartNode = targetWorkflow.nodes?.[subStartNodeId];
        if (!subStartNode && targetWorkflow.nodes?.["start"]) {
          subStartNode = targetWorkflow.nodes["start"];
        }

        if (!subStartNode) {
          logger.error(`[FLOWS ENGINE ERROR] Target subflow ${targetWorkflow._id} has no start or subflow_trigger node.`);
          return;
        }

        if (mode === "sync") {
          const returnVar = node.subflowReturnVariable || "subflow_result";
          const parentNextNodeId = node.next || node.id;

          session.subflowStack = session.subflowStack || [];
          session.subflowStack.push({
            parentWorkflowId: activeWorkflow._id,
            parentCurrentNodeId: parentNextNodeId,
            parentVariables: session.variables,
            subflowReturnVariable: returnVar,
            mode: "sync"
          });

          session.workflowId = targetWorkflow._id;
          session.currentNodeId = subStartNode.id;
          session.variables = subflowVars;
          session.lastInteraction = new Date();
          await session.save();

          logger.info(`[FLOWS ENGINE] Entering subflow "${targetWorkflow.name}" (${targetWorkflow._id}) synchronously from parent "${activeWorkflow.name}"`);
          await this.executeWorkflowNode({ to, node: subStartNode, credentials, session, activeWorkflow: targetWorkflow, io });
          return;
        } else {
          // "forward" mode: transfer execution without return stack
          session.workflowId = targetWorkflow._id;
          session.currentNodeId = subStartNode.id;
          session.variables = subflowVars;
          session.subflowStack = [];
          session.lastInteraction = new Date();
          await session.save();

          logger.info(`[FLOWS ENGINE] Forwarding flow permanently to subflow "${targetWorkflow.name}" (${targetWorkflow._id})`);
          await this.executeWorkflowNode({ to, node: subStartNode, credentials, session, activeWorkflow: targetWorkflow, io });
          return;
        }
      }

      // SUBFLOW TRIGGER NODE EXECUTION
      if (node.type === "subflow_trigger") {
        logger.info(`[FLOWS ENGINE] Subflow Trigger Node (${node.id}) executed in workflow "${activeWorkflow.name}"`);
        const nextTargetId = node.next;
        if (nextTargetId && session) {
          const tNode = activeWorkflow.nodes?.[nextTargetId];
          if (tNode) {
            session.currentNodeId = nextTargetId;
            session.lastInteraction = new Date();
            await session.save();
            await this.executeWorkflowNode({ to, node: tNode, credentials, session, activeWorkflow, io });
            return;
          }
        }
        return;
      }

      // SUBFLOW RETURN NODE EXECUTION
      if (node.type === "subflow_return") {
        logger.info(`[FLOWS ENGINE] Subflow Return Node (${node.id}) reached in subflow "${activeWorkflow.name}"`);

        const stack = session?.subflowStack || [];
        if (stack.length > 0) {
          const parentFrame = stack.pop();
          const parentWf = await Workflow.findOne({ _id: parentFrame.parentWorkflowId, userId: activeWorkflow.userId });

          if (parentWf) {
            let parentVars = parentFrame.parentVariables ? (
              parentFrame.parentVariables instanceof Map 
                ? Object.fromEntries(parentFrame.parentVariables) 
                : { ...parentFrame.parentVariables }
            ) : {};

            const returnVarName = parentFrame.subflowReturnVariable || "subflow_result";

            let outputPayload = node.subflowOutputPayload || sessionVars.subflow_result || sessionVars;
            if (typeof outputPayload === 'string') {
              Object.keys(sessionVars).forEach(vKey => {
                outputPayload = outputPayload.replace(new RegExp(`\\{\\{${vKey}\\}\\}`, 'g'), sessionVars[vKey] || "");
              });
            }

            parentVars[returnVarName] = outputPayload;

            session.workflowId = parentWf._id;
            session.currentNodeId = parentFrame.parentCurrentNodeId;
            session.variables = parentVars;
            session.subflowStack = stack;
            session.lastInteraction = new Date();
            await session.save();

            logger.info(`[FLOWS ENGINE] Returning from subflow to parent workflow "${parentWf.name}" node ${parentFrame.parentCurrentNodeId}`);

            const parentNode = parentWf.nodes?.[parentFrame.parentCurrentNodeId];
            if (parentNode) {
              await this.executeWorkflowNode({ to, node: parentNode, credentials, session, activeWorkflow: parentWf, io });
              return;
            }
          }
        }

        logger.info(`[FLOWS ENGINE] Subflow return terminal reached for customer ${to}. Session complete.`);
        session.completedAt = new Date();
        await session.save();
        await WorkflowSession.deleteOne({ _id: session._id });
        return;
      }

      // UPDATE CONTACT TAG NODE EXECUTION
      if (node.type === "update_contact_tag") {
        logger.info(`[FLOWS ENGINE] Update Contact Tag Node (${node.id}) triggered for contact ${to}...`);

        let rawTag = (node.tagValue || node.tag || "Interested").trim();

        // 1. Substitute session variables if dynamic (e.g. {{user_choice}} or {{variable}})
        if (rawTag && sessionVars) {
          Object.keys(sessionVars).forEach(vKey => {
            const val = sessionVars[vKey] !== undefined ? String(sessionVars[vKey]) : "";
            rawTag = rawTag.replace(new RegExp(`\\{\\{${vKey}\\}\\}`, 'g'), val);
            rawTag = rawTag.replace(new RegExp(`\\{${vKey}\\}`, 'g'), val);
          });
        }

        // 2. Parse tag list (supports single tag or comma-separated tags)
        const newTags = rawTag
          .split(',')
          .map(t => t.trim())
          .filter(t => t.length > 0);

        const mode = node.tagAction || 'replace';
        const targetUserId = activeWorkflow.userId;

        try {
          let updatedContactTags = newTags.length > 0 ? newTags : ['Interested'];
          const existingContact = await findContactByPhone(targetUserId, to);

          if (existingContact) {
            if (mode === 'replace') {
              // Replaces existing tags (e.g. 'New Lead', 'Bulk Lead') with the new tag
              existingContact.tags = updatedContactTags;
            } else {
              // Append mode
              const currentTags = Array.isArray(existingContact.tags) ? existingContact.tags : [];
              const merged = Array.from(new Set([...currentTags, ...updatedContactTags]));
              existingContact.tags = merged;
              updatedContactTags = merged;
            }
            existingContact.lastActivity = new Date();
            await existingContact.save();
            logger.info(`[FLOWS ENGINE] Contact ${to} tags updated to: [${existingContact.tags.join(', ')}]`);
          } else {
            // Upsert contact if not present in DB
            const contactPhone = normalizePhone(to) || to;
            await Contact.create({
              userId: targetUserId,
              name: sessionVars.name || "Valued Customer",
              phone: contactPhone,
              tags: updatedContactTags,
              lastActivity: new Date()
            });
            logger.info(`[FLOWS ENGINE] New contact ${contactPhone} created with tag: [${updatedContactTags.join(', ')}]`);
          }

          // Invalidate & refresh Redis cache for this contact & chat
          try {
            const userIdStr = targetUserId.toString();
            await cacheService.invalidateContact(userIdStr, to);
            const summary = await cacheService.getChatSummary(userIdStr, to);
            if (summary) {
              summary.tags = updatedContactTags;
              await cacheService.updateChatSummary(userIdStr, to, summary, new Date(summary.lastMessage?.createdAt || Date.now()).getTime());
            }
          } catch (cacheErr) {
            logger.warn(`[FLOWS ENGINE] Cache update warning for ${to}: ${cacheErr.message}`);
          }

          // 3. Emit real-time WebSocket event for instant UI update in CRM
          if (io) {
            io.to(`user_${targetUserId}`).emit('contact_tags_updated', {
              phone: to,
              tags: updatedContactTags
            });
          }
        } catch (tagErr) {
          logger.error(`[FLOWS ENGINE ERROR] Failed to update contact tags for ${to}: ${tagErr.message}`);
        }

        // 4. Auto-transition seamlessly to the next node in the flow
        const nextTargetId = node.next;
        if (nextTargetId && session) {
          const tNode = activeWorkflow.nodes?.[nextTargetId];
          if (tNode) {
            // Small pause for natural conversational pacing
            await new Promise(r => setTimeout(r, 400));
            session.currentNodeId = nextTargetId;
            session.lastInteraction = new Date();
            await session.save();
            await this.executeWorkflowNode({ to, node: tNode, credentials, session, activeWorkflow, io });
            return;
          }
        }

        if (session) {
          logger.info(`[FLOWS ENGINE] Terminal reached at update_contact_tag node ${node.id}. Clearing session.`);
          await WorkflowSession.deleteOne({ _id: session._id });
        }
        return;
      }

      // SET / UPDATE CONTACT CUSTOM FIELD (LABEL) NODE EXECUTION
      if (node.type === "update_custom_field") {
        logger.info(`[FLOWS ENGINE] Update Custom Field Node (${node.id}) triggered for contact ${to}...`);

        let fieldKey = (node.customFieldKey ?? 'label').trim();
        let fieldValue = (node.customFieldValue ?? 'new customer').trim();
        const mode = node.customFieldAction || 'replace';
        const targetUserId = activeWorkflow.userId;

        // 1. Substitute session variables in key and value if dynamic (e.g. {{user_name}}, {{choice}})
        if (sessionVars) {
          Object.keys(sessionVars).forEach(vKey => {
            const val = sessionVars[vKey] !== undefined ? String(sessionVars[vKey]) : "";
            fieldKey = fieldKey.replace(new RegExp(`\\{\\{${vKey}\\}\\}`, 'g'), val);
            fieldKey = fieldKey.replace(new RegExp(`\\{${vKey}\\}`, 'g'), val);
            fieldValue = fieldValue.replace(new RegExp(`\\{\\{${vKey}\\}\\}`, 'g'), val);
            fieldValue = fieldValue.replace(new RegExp(`\\{${vKey}\\}`, 'g'), val);
          });
          fieldKey = fieldKey.replace(/\{\{wa_phone\}\}/g, to).replace(/\{\{phone\}\}/g, to);
          fieldValue = fieldValue.replace(/\{\{wa_phone\}\}/g, to).replace(/\{\{phone\}\}/g, to);
        }

        if (!fieldKey) fieldKey = 'label';
        fieldKey = fieldKey.trim();

        try {
          let existingContact = await findContactByPhone(targetUserId, to);

          if (existingContact) {
            if (!existingContact.customAttributes) {
              existingContact.customAttributes = new Map();
            }

            const isMap = existingContact.customAttributes instanceof Map;

            // Find any existing key that matches case-insensitively (e.g. 'Label' vs 'label')
            let existingMatchingKey = null;
            let currentVal = undefined;

            if (isMap) {
              for (const k of existingContact.customAttributes.keys()) {
                if (k.trim().toLowerCase() === fieldKey.toLowerCase()) {
                  existingMatchingKey = k;
                  currentVal = existingContact.customAttributes.get(k);
                  break;
                }
              }
            } else if (typeof existingContact.customAttributes === 'object') {
              for (const k of Object.keys(existingContact.customAttributes)) {
                if (k.trim().toLowerCase() === fieldKey.toLowerCase()) {
                  existingMatchingKey = k;
                  currentVal = existingContact.customAttributes[k];
                  break;
                }
              }
            }

            const isBlankOrEmpty = currentVal === undefined || currentVal === null || String(currentVal).trim() === '';

            // If mode is 'replace' OR current value is null, undefined, or empty string -> set/replace
            if (mode === 'replace' || isBlankOrEmpty) {
              if (isMap) {
                // If old key had different casing (e.g. 'Label' vs 'label'), delete the old key to prevent duplicate fields!
                if (existingMatchingKey && existingMatchingKey !== fieldKey) {
                  existingContact.customAttributes.delete(existingMatchingKey);
                }
                existingContact.customAttributes.set(fieldKey, fieldValue);
              } else {
                if (existingMatchingKey && existingMatchingKey !== fieldKey) {
                  delete existingContact.customAttributes[existingMatchingKey];
                }
                existingContact.customAttributes[fieldKey] = fieldValue;
              }
              existingContact.markModified('customAttributes');
            }

            existingContact.lastActivity = new Date();
            await existingContact.save();
            logger.info(`[FLOWS ENGINE] Contact ${to} custom field updated: [${fieldKey}: "${fieldValue}"] (mode: ${mode})`);
          } else {
            // Upsert contact if not present in DB
            const contactPhone = normalizePhone(to) || to;
            existingContact = await Contact.create({
              userId: targetUserId,
              name: sessionVars?.name || "Valued Customer",
              phone: contactPhone,
              tags: ['New Lead'],
              customAttributes: { [fieldKey]: fieldValue },
              lastActivity: new Date()
            });
            logger.info(`[FLOWS ENGINE] New contact ${contactPhone} created with custom field: [${fieldKey}: "${fieldValue}"]`);
          }

          // Also update session variables so immediate downstream nodes have instant access
          if (session) {
            session.variables = session.variables || {};
            session.variables[fieldKey] = fieldValue;
            if (fieldKey.toLowerCase() !== fieldKey) {
              session.variables[fieldKey.toLowerCase()] = fieldValue;
            }
            session.markModified('variables');
            await session.save();
          }

          // Invalidate & refresh Redis cache for this contact & chat
          try {
            const userIdStr = targetUserId.toString();
            await cacheService.invalidateContact(userIdStr, to);
            if (existingContact.phone && existingContact.phone !== to) {
              await cacheService.invalidateContact(userIdStr, existingContact.phone);
            }
            const summary = await cacheService.getChatSummary(userIdStr, to);
            if (summary) {
              if (!summary.customAttributes) summary.customAttributes = {};
              summary.customAttributes[fieldKey] = fieldValue;
              await cacheService.updateChatSummary(userIdStr, to, summary, new Date(summary.lastMessage?.createdAt || Date.now()).getTime());
            }
          } catch (cacheErr) {
            logger.warn(`[FLOWS ENGINE] Cache update warning for ${to}: ${cacheErr.message}`);
          }

          // 3. Emit real-time WebSocket event for instant UI update in CRM
          if (io) {
            const contactCustomAttributes = existingContact.customAttributes instanceof Map
              ? Object.fromEntries(existingContact.customAttributes)
              : (existingContact.customAttributes || {});

            io.to(`user_${targetUserId}`).emit('contact_custom_attributes_updated', {
              phone: existingContact.phone || to,
              key: fieldKey,
              value: fieldValue,
              customAttributes: contactCustomAttributes
            });
            io.to(`user_${targetUserId}`).emit('contact_custom_fields_updated', {
              phone: existingContact.phone || to,
              customAttributes: contactCustomAttributes
            });
          }
        } catch (fieldErr) {
          logger.error(`[FLOWS ENGINE ERROR] Failed to update contact custom field for ${to}: ${fieldErr.message}`);
        }

        // 4. Auto-transition seamlessly to the next node in the flow
        const nextTargetId = node.next;
        if (nextTargetId && session) {
          const tNode = activeWorkflow.nodes?.[nextTargetId];
          if (tNode) {
            // Small pause for natural conversational pacing
            await new Promise(r => setTimeout(r, 400));
            session.currentNodeId = nextTargetId;
            session.lastInteraction = new Date();
            await session.save();
            await this.executeWorkflowNode({ to, node: tNode, credentials, session, activeWorkflow, io });
            return;
          }
        }

        if (session) {
          logger.info(`[FLOWS ENGINE] Terminal reached at update_custom_field node ${node.id}. Clearing session.`);
          await WorkflowSession.deleteOne({ _id: session._id });
        }
        return;
      }

      // HTTP Request Node execution
      if (node.type === "http_request") {
        logger.info(`[FLOWS ENGINE] HTTP Request Node (${node.id}) triggered for customer ${to}...`);
        try {
          const method = (node.httpMethod || 'GET').toUpperCase();
          let url = node.httpUrl || '';

          // Substitute variables in URL
          if (sessionVars && url) {
            Object.keys(sessionVars).forEach(vKey => {
              url = url.replace(new RegExp(`\\{\\{${vKey}\\}\\}`, 'g'), sessionVars[vKey]);
            });
            url = url.replace(/\{\{wa_phone\}\}/g, to);
          }

          if (url) {
            const reqHeaders = {};

            // Headers & substitution
            if (node.httpSendHeaders && node.httpHeaders && node.httpHeaders.length > 0) {
              node.httpHeaders.forEach(h => {
                if (h.key && h.key.trim()) {
                  let val = h.value || '';
                  if (sessionVars) {
                    Object.keys(sessionVars).forEach(vKey => {
                      val = val.replace(new RegExp(`\\{\\{${vKey}\\}\\}`, 'g'), sessionVars[vKey]);
                    });
                  }
                  reqHeaders[h.key.trim()] = val;
                }
              });
            }

            // Auth
            if (node.httpAuthType === 'basic' && node.httpAuthUsername) {
              const creds = Buffer.from(`${node.httpAuthUsername}:${node.httpAuthPassword || ''}`).toString('base64');
              reqHeaders['Authorization'] = `Basic ${creds}`;
            } else if (node.httpAuthType === 'bearer' && node.httpAuthToken) {
              let tokenVal = node.httpAuthToken;
              if (sessionVars) {
                Object.keys(sessionVars).forEach(vKey => {
                  tokenVal = tokenVal.replace(new RegExp(`\\{\\{${vKey}\\}\\}`, 'g'), sessionVars[vKey]);
                });
              }
              reqHeaders['Authorization'] = `Bearer ${tokenVal}`;
            } else if (node.httpAuthType === 'custom_header' && node.httpCustomHeaderName) {
              reqHeaders[node.httpCustomHeaderName] = node.httpCustomHeaderValue || '';
            }

            // Query params
            if (node.httpSendQueryParams && node.httpQueryParams && node.httpQueryParams.length > 0) {
              try {
                const urlObj = new URL(url);
                node.httpQueryParams.forEach(q => {
                  if (q.key && q.key.trim()) {
                    let qVal = q.value || '';
                    if (sessionVars) {
                      Object.keys(sessionVars).forEach(vKey => {
                        qVal = qVal.replace(new RegExp(`\\{\\{${vKey}\\}\\}`, 'g'), sessionVars[vKey]);
                      });
                    }
                    urlObj.searchParams.append(q.key.trim(), qVal);
                  }
                });
                url = urlObj.toString();
              } catch (e) {}
            }

            // Body
            let bodyData = undefined;
            if (node.httpSendBody && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
              if (node.httpContentType === 'JSON' || !node.httpContentType) {
                reqHeaders['Content-Type'] = 'application/json';
                let jsonStr = node.httpBodyJson || '';
                if (sessionVars && jsonStr) {
                  Object.keys(sessionVars).forEach(vKey => {
                    jsonStr = jsonStr.replace(new RegExp(`\\{\\{${vKey}\\}\\}`, 'g'), sessionVars[vKey]);
                  });
                }
                bodyData = jsonStr;
              } else if (node.httpContentType === 'Form-Urlencoded') {
                reqHeaders['Content-Type'] = 'application/x-www-form-urlencoded';
                const params = new URLSearchParams();
                if (node.httpBodyFields && node.httpBodyFields.length > 0) {
                  node.httpBodyFields.forEach(f => {
                    if (f.key && f.key.trim()) {
                      let fVal = f.value || '';
                      if (sessionVars) {
                        Object.keys(sessionVars).forEach(vKey => {
                          fVal = fVal.replace(new RegExp(`\\{\\{${vKey}\\}\\}`, 'g'), sessionVars[vKey]);
                        });
                      }
                      params.append(f.key.trim(), fVal);
                    }
                  });
                }
                bodyData = params.toString();
              }
            }

            const response = await fetch(url, {
              method,
              headers: reqHeaders,
              body: bodyData
            });

            const resText = await response.text();
            let parsedRes;
            try {
              parsedRes = JSON.parse(resText);
            } catch (e) {
              parsedRes = resText;
            }

            // Save HTTP response into session variable
            const saveVar = node.saveToVariable || 'http_response';
            if (session) {
              const valToSave = typeof parsedRes === 'object' && parsedRes !== null ? JSON.stringify(parsedRes) : parsedRes;
              session.variables = { ...sessionVars, [saveVar]: valToSave };
              await session.save();
            }
            logger.info(`[FLOWS ENGINE] HTTP Request (${method} ${url}) finished status ${response.status}. Saved response to variable {${saveVar}}.`);
          }
        } catch (httpErr) {
          logger.error(`[FLOWS ENGINE ERROR] HTTP Request node ${node.id} failed: ${httpErr.message}`);
        }

        // Transition to next node if any
        const nextTargetId = node.next;
        if (nextTargetId && session) {
          const tNode = activeWorkflow.nodes?.[nextTargetId];
          if (tNode) {
            session.currentNodeId = nextTargetId;
            session.lastInteraction = new Date();
            await session.save();
            await this.executeWorkflowNode({ to, node: tNode, credentials, session, activeWorkflow, io });
            return;
          }
        }

        if (session) {
          await WorkflowSession.deleteOne({ _id: session._id });
        }
        return;
      }

      // 0. CONDITION (If/Else Evaluation)
      if (node.type === "condition") {
        const condType = node.conditionType || (node.customFieldKey ? 'custom_field' : (node.variable ? 'variable' : 'custom_field'));
        const operator = node.operator || "equals";
        let compareVal = (node.value || "").trim().toLowerCase();
        const targetUserId = activeWorkflow.userId;

        // Substitute dynamic session variables in compare value if present (e.g. {{user_choice}})
        if (sessionVars && compareVal) {
          Object.keys(sessionVars).forEach(vKey => {
            const val = sessionVars[vKey] !== undefined ? String(sessionVars[vKey]) : "";
            compareVal = compareVal.replace(new RegExp(`\\{\\{${vKey}\\}\\}`, 'g'), val);
            compareVal = compareVal.replace(new RegExp(`\\{${vKey}\\}`, 'g'), val);
          });
          compareVal = compareVal.toLowerCase();
        }

        let actualVal = "";

        if (condType === 'custom_field') {
          let fieldKey = (node.customFieldKey || 'label').trim();
          if (sessionVars && fieldKey) {
            Object.keys(sessionVars).forEach(vKey => {
              const val = sessionVars[vKey] !== undefined ? String(sessionVars[vKey]) : "";
              fieldKey = fieldKey.replace(new RegExp(`\\{\\{${vKey}\\}\\}`, 'g'), val);
              fieldKey = fieldKey.replace(new RegExp(`\\{${vKey}\\}`, 'g'), val);
            });
          }
          fieldKey = fieldKey.trim();

          try {
            const contact = await findContactByPhone(targetUserId, to);
            let val = undefined;

            if (contact && contact.customAttributes) {
              const isMap = contact.customAttributes instanceof Map;
              if (isMap) {
                // 1. Try exact key match
                val = contact.customAttributes.get(fieldKey);
                // 2. If not found, try case-insensitive key search across Map entries
                if (val === undefined || val === null) {
                  for (const [k, v] of contact.customAttributes.entries()) {
                    if (k.trim().toLowerCase() === fieldKey.toLowerCase()) {
                      val = v;
                      break;
                    }
                  }
                }
              } else if (typeof contact.customAttributes === 'object') {
                // 1. Try exact key match
                val = contact.customAttributes[fieldKey];
                // 2. If not found, try case-insensitive key search across Object keys
                if (val === undefined || val === null) {
                  for (const k of Object.keys(contact.customAttributes)) {
                    if (k.trim().toLowerCase() === fieldKey.toLowerCase()) {
                      val = contact.customAttributes[k];
                      break;
                    }
                  }
                }
              }
            }

            // Fallback: If not found on contact, check sessionVars (e.g. set in this workflow session)
            if ((val === undefined || val === null || String(val).trim() === '') && sessionVars) {
              if (sessionVars[fieldKey] !== undefined) {
                val = sessionVars[fieldKey];
              } else {
                for (const sk of Object.keys(sessionVars)) {
                  if (sk.trim().toLowerCase() === fieldKey.toLowerCase()) {
                    val = sessionVars[sk];
                    break;
                  }
                }
              }
            }

            actualVal = val !== undefined && val !== null ? String(val).trim().toLowerCase() : "";
          } catch (cErr) {
            logger.warn(`[FLOWS ENGINE] Condition contact query error: ${cErr.message}`);
          }
        } else if (condType === 'contact_tag') {
          try {
            const contact = await findContactByPhone(targetUserId, to);
            const tags = contact && Array.isArray(contact.tags) ? contact.tags.map(t => String(t).trim().toLowerCase()) : [];
            actualVal = tags.join(',');
          } catch (tErr) {
            logger.warn(`[FLOWS ENGINE] Condition contact tags query error: ${tErr.message}`);
          }
        } else {
          // Standard session variable
          const varName = (node.variable || "").trim();
          let varVal = sessionVars?.[varName];
          if (varVal === undefined && sessionVars) {
            for (const vk of Object.keys(sessionVars)) {
              if (vk.trim().toLowerCase() === varName.toLowerCase()) {
                varVal = sessionVars[vk];
                break;
              }
            }
          }
          actualVal = (varVal !== undefined && varVal !== null ? String(varVal) : "").trim().toLowerCase();
        }

        let result = false;
        if (operator === "equals") {
          result = actualVal === compareVal;
        } else if (operator === "not_equals") {
          result = actualVal !== compareVal;
        } else if (operator === "contains") {
          result = actualVal.includes(compareVal);
        } else if (operator === "not_contains") {
          result = !actualVal.includes(compareVal);
        } else if (operator === "starts_with") {
          result = actualVal.startsWith(compareVal);
        } else if (operator === "is_empty") {
          result = !actualVal || actualVal.length === 0;
        } else if (operator === "is_not_empty") {
          result = Boolean(actualVal && actualVal.length > 0);
        }

        const branch = result ? "true" : "false";
        logger.info(`[FLOWS ENGINE] Condition Evaluate for ${to}: [${condType}] ("${actualVal}") ${operator} "${compareVal}" → ${branch.toUpperCase()}`);

        const nextNodeTargets = node.edges?.[branch];
        if (nextNodeTargets && session) {
          const targets = Array.isArray(nextNodeTargets) ? nextNodeTargets : [nextNodeTargets];
          const validTargets = targets.filter(id => activeWorkflow.nodes?.[id]);

          if (validTargets.length > 0) {
            session.currentNodeId = validTargets[0];
            session.lastInteraction = new Date();
            await session.save();

            for (const tid of validTargets) {
              const tNode = activeWorkflow.nodes[tid];
              logger.info(`[FLOWS ENGINE] Condition routing customer to: ${tid}`);
              await this.executeWorkflowNode({ to, node: tNode, credentials, session, activeWorkflow, io });
            }
            return;
          }
        }

        if (session) {
          logger.info(`[FLOWS ENGINE] Terminal condition reached. Deleting session.`);
          await WorkflowSession.deleteOne({ _id: session._id });
        }
        return;
      }

      // 1. GOOGLE SHEETS CONNECTOR NODE
      if (node.type === "sheets") {
        let written = false;

        if (node.googleSheets && session) {
          const { spreadsheetId, sheetName, mappings } = node.googleSheets;
          session.sheetWriteStatus = "pending";
          await session.save();

          if (!spreadsheetId || !sheetName) {
            logger.error(`[FLOWS ENGINE] Google Sheets node ${node.id} is missing spreadsheetId or sheetName.`);
          }
          if (!credentials.googleSheetsServiceAccountEmail || !credentials.googleSheetsServiceAccountPrivateKey) {
            logger.error(`[FLOWS ENGINE] Google Sheets append requires a service account email/private key or a configured webhook URL. API keys cannot append rows.`);
          }

          // Method A: Direct OAuth Service Account write
          if (spreadsheetId && sheetName && credentials.googleSheetsServiceAccountEmail && credentials.googleSheetsServiceAccountPrivateKey) {
            try {
              const token = await getGoogleAccessToken(
                credentials.googleSheetsServiceAccountEmail,
                credentials.googleSheetsServiceAccountPrivateKey
              );

              // Get columns list in Row 1
              const sheetNameEncoded = encodeURIComponent(sheetName);
              const getUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${sheetNameEncoded}!A1:Z1`;
              const getRes = await fetch(getUrl, {
                headers: { "Authorization": `Bearer ${token}` }
              });
              const getData = await getRes.json();

              if (getRes.ok) {
                const headersList = getData.values?.[0] || [];
                const rowValues = [];

                if (headersList.length > 0) {
                  headersList.forEach(headerName => {
                    rowValues.push(resolveSheetValue(headerName, mappings, session, sessionVars, activeWorkflow));
                  });

                  // Append row
                  const appendUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${sheetNameEncoded}:append?valueInputOption=USER_ENTERED`;
                  const appendRes = await fetch(appendUrl, {
                    method: "POST",
                    headers: {
                      "Authorization": `Bearer ${token}`,
                      "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                      range: sheetName,
                      majorDimension: "ROWS",
                      values: [rowValues]
                    })
                  });

                  if (appendRes.ok) {
                    logger.info(`[FLOWS ENGINE] Google Sheets appended row via Service Account successfully!`);
                    written = true;
                  } else {
                    const errText = await appendRes.text();
                    logger.error(`[FLOWS ENGINE] Google Sheets API append error (${appendRes.status}): ${errText}`);
                  }
                } else {
                  logger.error(`[FLOWS ENGINE] Google Sheets tab "${sheetName}" has no headers in row 1.`);
                }
              } else {
                logger.error(`[FLOWS ENGINE] Google Sheets header read error (${getRes.status}): ${JSON.stringify(getData)}`);
              }
            } catch (err) {
              logger.error(`[FLOWS ENGINE] Direct Google Sheets service account write error: ${err.message}`);
            }
          }

          // Method B: Webapp Webhook URL fallback
          if (!written && credentials.googleSheetsUrl && spreadsheetId && sheetName) {
            const dataToSend = {};
            if (mappings) {
              Object.keys(mappings).forEach(columnHeader => {
                dataToSend[columnHeader] = resolveSheetValue(columnHeader, mappings, session, sessionVars, activeWorkflow);
              });
            }

            const payload = {
              spreadsheet_id: spreadsheetId,
              sheet_name: sheetName,
              data: dataToSend
            };

            try {
              const res = await fetch(credentials.googleSheetsUrl, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
              });
              if (res.ok) {
                logger.info("[FLOWS ENGINE] Google Sheet Webapp row added successfully!");
                written = true;
              } else {
                logger.error(`[FLOWS ENGINE] Google Sheet Webapp returned ${res.status}: ${await res.text()}`);
              }
            } catch (err) {
              logger.error("[FLOWS ENGINE] Google Sheet Webapp request failed: " + err.message);
            }
          }

          session.sheetWriteStatus = written ? "success" : "failed";
          session.completedAt = written ? new Date() : null;
          if (!written) {
            session.currentNodeId = node.id;
            logger.error(`[FLOWS ENGINE] Google Sheets write failed for workflow ${activeWorkflow._id}, contact ${to}. Session retained for retry.`);
          }
          session.lastInteraction = new Date();
          await session.save();
        }

        // Auto transition immediately to the next node
        const nextNodeTargets = node.next;
        if (nextNodeTargets && session && written) {
          const targets = Array.isArray(nextNodeTargets) ? nextNodeTargets : [nextNodeTargets];
          const validTargets = targets.filter(id => activeWorkflow.nodes?.[id]);

          if (validTargets.length > 0) {
            session.currentNodeId = validTargets[0];
            session.lastInteraction = new Date();
            await session.save();

            for (const tid of validTargets) {
              const tNode = activeWorkflow.nodes[tid];
              await this.executeWorkflowNode({ to, node: tNode, credentials, session, activeWorkflow, io });
            }
            return;
          }
        }

        if (session && written) {
          await WorkflowSession.deleteOne({ _id: session._id });
        }
        return;
      }

      // GOOGLE SHEETS READ / LOOKUP NODE EXECUTION ("Get Row(s) in Sheet")
      if (node.type === "sheets_lookup") {
        logger.info(`[FLOWS ENGINE] Google Sheets Lookup Node (${node.id}) triggered for customer ${to}...`);

        let spreadsheetId = node.spreadsheetId || credentials.googleSheetsUrl || "";
        const sheetsMatch = spreadsheetId.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
        if (sheetsMatch && sheetsMatch[1]) {
          spreadsheetId = sheetsMatch[1];
        }

        const sheetName = node.sheetName || "Sheet1";
        const lookupCol = (node.lookupColumn || "number").trim();

        let rawLookupVal = String(node.lookupValue || "{{wa_phone}}").trim();
        if (sessionVars) {
          Object.keys(sessionVars).forEach(vKey => {
            const val = sessionVars[vKey] !== undefined ? String(sessionVars[vKey]) : "";
            rawLookupVal = rawLookupVal.replace(new RegExp(`\\{\\{${vKey}\\}\\}`, 'g'), val);
            rawLookupVal = rawLookupVal.replace(new RegExp(`\\{${vKey}\\}`, 'g'), val);
          });
        }

        const normalizedSearchVal = rawLookupVal.replace(/[^0-9a-zA-Z]/g, '').toLowerCase();

        let foundMatch = false;
        let matchedRowVars = {};

        if (spreadsheetId && sheetName && credentials.googleSheetsServiceAccountEmail && credentials.googleSheetsServiceAccountPrivateKey) {
          try {
            const token = await getGoogleAccessToken(
              credentials.googleSheetsServiceAccountEmail,
              credentials.googleSheetsServiceAccountPrivateKey
            );

            // Fetch sheet header and data rows (A1:Z1000)
            const sheetNameEncoded = encodeURIComponent(sheetName);
            const getUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${sheetNameEncoded}!A1:Z1000`;
            const getRes = await fetch(getUrl, {
              headers: { "Authorization": `Bearer ${token}` }
            });
            const getData = await getRes.json();

            if (getRes.ok && getData.values && getData.values.length > 0) {
              const headers = getData.values[0].map(h => String(h || "").trim());
              const rows = getData.values.slice(1);

              let colIdx = headers.findIndex(h => h.toLowerCase() === lookupCol.toLowerCase());
              if (colIdx < 0) {
                colIdx = headers.findIndex(h => /phone|number|mobile|wa_id|contact/i.test(h));
              }

              if (colIdx >= 0) {
                const matchedRow = rows.find(row => {
                  const cellVal = String(row[colIdx] || "").trim();
                  const normCell = cellVal.replace(/[^0-9a-zA-Z]/g, '').toLowerCase();
                  return (normalizedSearchVal.length > 0 && normCell === normalizedSearchVal) || cellVal === rawLookupVal;
                });

                if (matchedRow) {
                  foundMatch = true;
                  headers.forEach((hdr, idx) => {
                    if (hdr) {
                      const val = matchedRow[idx] !== undefined ? String(matchedRow[idx]) : "";
                      matchedRowVars[hdr] = val;
                      const snakeKey = hdr.replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase();
                      matchedRowVars[snakeKey] = val;
                    }
                  });
                  logger.info(`[FLOWS ENGINE] Google Sheets Lookup match found for "${rawLookupVal}" in tab "${sheetName}"`);
                } else {
                  logger.info(`[FLOWS ENGINE] Google Sheets Lookup no match found for "${rawLookupVal}" in tab "${sheetName}"`);
                }
              } else {
                logger.error(`[FLOWS ENGINE] Lookup column "${lookupCol}" not found in headers: ${headers.join(', ')}`);
              }
            } else {
              logger.error(`[FLOWS ENGINE] Sheet read error or empty data: ${JSON.stringify(getData)}`);
            }
          } catch (err) {
            logger.error(`[FLOWS ENGINE ERROR] Google Sheets Lookup request error: ${err.message}`);
          }
        } else {
          logger.warn(`[FLOWS ENGINE] Missing Service Account credentials or Spreadsheet ID for sheets_lookup node ${node.id}`);
        }

        if (session) {
          const baseVarName = (node.saveToVariable || "sheet_row").trim();
          session.variables = {
            ...sessionVars,
            ...matchedRowVars,
            [baseVarName]: foundMatch ? matchedRowVars : null
          };
          await session.save();
        }

        const edges = node.edges || {};
        const targetNextId = foundMatch
          ? (edges.found || node.next)
          : (edges.not_found || null);

        if (targetNextId && session) {
          const tNode = activeWorkflow.nodes?.[targetNextId];
          if (tNode) {
            session.currentNodeId = targetNextId;
            session.lastInteraction = new Date();
            await session.save();
            logger.info(`[FLOWS ENGINE] Sheets Lookup transitioning to branch (${foundMatch ? 'found' : 'not_found'}): ${targetNextId}`);
            await this.executeWorkflowNode({ to, node: tNode, credentials, session, activeWorkflow, io });
            return;
          }
        }

        if (session && !targetNextId) {
          logger.info(`[FLOWS ENGINE] Terminal branch reached for sheets_lookup. Clearing session.`);
          await WorkflowSession.deleteOne({ _id: session._id });
        }
        return;
      }

      // Interpolate text inputs using session variables
      let interpolatedText = node.text || "";
      if (interpolatedText && session) {
        Object.keys(sessionVars).forEach(varName => {
          const val = sessionVars[varName] !== undefined ? sessionVars[varName] : "";
          const regex = new RegExp(`{${varName}}`, 'g');
          interpolatedText = interpolatedText.replace(regex, val);
        });
      }

      // 2. SEND MESSAGE - Dispatch via Meta API & Save in CRM Messages DB
      let metaMessageId = null;
      let msgType = "TEXT";
      let fileUrl = undefined;
      let fileName = undefined;

      if (node.type === "button") {
        msgType = "BUTTON";
        const promptText = (interpolatedText && interpolatedText.trim()) ? interpolatedText : "Please choose an option:";
        const metaRes = await this.sendButtonMessage(to, promptText, node.buttons, credentials);
        metaMessageId = metaRes?.messages?.[0]?.id;
      } else if (node.type === "action_button") {
        msgType = "ACTION_BUTTON";

        let interpolatedHeader = node.headerText || "";
        let interpolatedFooter = node.footerText || "";
        let interpolatedBody = interpolatedText || node.text || "";

        let actionBtns = (node.actionButtons || []).map(b => {
          let btnLabel = b.label || "";
          let btnUrl = b.url || "";
          let btnPhone = b.phoneNumber || "";
          let btnCode = b.copyCode || "";

          if (session) {
            Object.keys(sessionVars).forEach(varName => {
              const val = sessionVars[varName] !== undefined ? sessionVars[varName] : "";
              const regex = new RegExp(`{${varName}}`, 'g');
              if (btnLabel) btnLabel = btnLabel.replace(regex, val);
              if (btnUrl) btnUrl = btnUrl.replace(regex, val);
              if (btnPhone) btnPhone = btnPhone.replace(regex, val);
              if (btnCode) btnCode = btnCode.replace(regex, val);
            });
          }

          return {
            ...b,
            label: btnLabel,
            url: btnUrl,
            phoneNumber: btnPhone,
            copyCode: btnCode
          };
        });

        if (session) {
          Object.keys(sessionVars).forEach(varName => {
            const val = sessionVars[varName] !== undefined ? sessionVars[varName] : "";
            const regex = new RegExp(`{${varName}}`, 'g');
            if (interpolatedHeader) interpolatedHeader = interpolatedHeader.replace(regex, val);
            if (interpolatedFooter) interpolatedFooter = interpolatedFooter.replace(regex, val);
          });
        }

        const metaRes = await this.sendActionButtonMessage(to, interpolatedHeader, interpolatedBody, interpolatedFooter, actionBtns, credentials);
        metaMessageId = metaRes?.messages?.[0]?.id;

        let displayText = interpolatedBody;
        if (interpolatedHeader) displayText = `[${interpolatedHeader}]\n` + displayText;
        if (interpolatedFooter) displayText = displayText + `\n[${interpolatedFooter}]`;

        const msgButtons = actionBtns.map(btn => ({
          type: btn.type.toUpperCase(),
          text: btn.label,
          url: btn.url,
          phoneNumber: btn.phoneNumber,
          copyCode: btn.copyCode
        }));

        const isSchedule = activeWorkflow && activeWorkflow.type === 'schedule';
        const senderName = isSchedule ? 'Schedule Workflow' : 'Chatbot Workflow';

        const newMsg = new Message({
          userId: session.userId,
          contactPhone: to,
          direction: 'OUTGOING',
          type: 'BUTTON',
          content: displayText,
          buttons: msgButtons,
          status: 'SENT',
          metaMessageId,
          senderType: 'user',
          senderName,
          source: 'crm',
          createdAt: new Date()
        });
        await newMsg.save();

        if (session) {
          session.conversationHistory = session.conversationHistory || [];
          session.conversationHistory.push({
            direction: "outgoing",
            type: "action_button",
            text: newMsg.content,
            nodeId: node.id,
            timestamp: new Date()
          });
          await session.save();
        }

        const cleanDigitsAction = (to || '').replace(/\D/g, '');
        await Contact.findOneAndUpdate({
          userId: session.userId,
          phone: { $in: [to, cleanDigitsAction, `+${cleanDigitsAction}`] }
        }, { lastActivity: new Date() });

        // Update Redis chat cache so contact moves to top of CRM inbox with latest snippet
        await this.syncMessageToChatCache({
          userId: session.userId,
          to,
          message: newMsg
        });

        if (io) {
          io.to(`user_${session.userId}`).emit('new_message', newMsg);
        }

        const hasQuickReplies = actionBtns.some(b => b.type === 'quick_reply');
        if (!hasQuickReplies && node.next && session) {
          const nextTargets = Array.isArray(node.next) ? node.next : [node.next];
          const validTargets = nextTargets.filter(id => activeWorkflow.nodes?.[id]);

          if (validTargets.length > 0) {
            await new Promise(resolve => setTimeout(resolve, 800));
            session.currentNodeId = validTargets[0];
            session.lastInteraction = new Date();
            await session.save();

            for (const tid of validTargets) {
              const tNode = activeWorkflow.nodes[tid];
              await this.executeWorkflowNode({ to, node: tNode, credentials, session, activeWorkflow, io });
            }
          }
        }
        return;
      } else if (node.type === "list") {
        msgType = "LIST";
        const promptText = (interpolatedText && interpolatedText.trim()) ? interpolatedText : "Please select an option:";
        const buttonText = node.buttonText || "Select Option";
        const sections = node.sections || [];
        const metaRes = await this.sendListMessage(to, promptText, buttonText, sections, credentials);
        metaMessageId = metaRes?.messages?.[0]?.id;
      } else if (node.type === "media") {
        msgType = node.mediaType ? node.mediaType.toUpperCase() : "IMAGE";

        let interpolatedUrl = node.mediaUrl || "";
        let interpolatedCaption = node.caption || "";
        let interpolatedFilename = node.filename || "";

        if (session) {
          Object.keys(sessionVars).forEach(varName => {
            const val = sessionVars[varName] !== undefined ? sessionVars[varName] : "";
            const regex = new RegExp(`{${varName}}`, 'g');
            if (interpolatedUrl) interpolatedUrl = interpolatedUrl.replace(regex, val);
            if (interpolatedCaption) interpolatedCaption = interpolatedCaption.replace(regex, val);
            if (interpolatedFilename) interpolatedFilename = interpolatedFilename.replace(regex, val);
          });
        }

        // Resolve host base URL for relative paths
        let resolvedHost = process.env.FRONTEND_URL || "http://localhost:5173";
        if (resolvedHost.includes("localhost")) {
          resolvedHost = "http://localhost:5000";
        }

        const formattedMediaUrl = formatDirectMediaUrl(interpolatedUrl, node.mediaType, resolvedHost);
        fileUrl = formattedMediaUrl || interpolatedUrl;
        fileName = interpolatedFilename || node.filename;
        interpolatedText = interpolatedCaption || `Media: ${node.mediaType}`;

        const metaRes = await this.sendMediaMessage(to, node.mediaType, formattedMediaUrl, interpolatedCaption, interpolatedFilename, credentials, resolvedHost);
        metaMessageId = metaRes?.messages?.[0]?.id;
      } else if (node.type === "native_flow") {
        msgType = "INTERACTIVE";
        const metaFlowService = require('./metaFlow.service');

        let flowDoc = null;
        if (node.flowId) {
          flowDoc = await WhatsAppFlow.findOne({ _id: node.flowId, userId: session.userId });
        }
        if (!flowDoc && node.metaFlowId) {
          flowDoc = await WhatsAppFlow.findOne({ metaFlowId: node.metaFlowId, userId: session.userId });
        }

        const effectiveMetaFlowId = node.metaFlowId || flowDoc?.metaFlowId;
        if (!effectiveMetaFlowId) {
          logger.error(`[FLOWS ENGINE] Cannot execute native_flow node ${node.id}: No Meta Flow ID found.`);
          return;
        }

        let customHeader = (node.flowHeaderText || node.flowTitle || flowDoc?.headerText || flowDoc?.title || "Form").trim();
        let customBody = (node.flowBodyText || flowDoc?.bodyText || "Please fill out the form below to proceed.").trim();
        let customCta = (node.flowCtaText || flowDoc?.ctaText || "Open Form").trim().slice(0, 20);

        if (sessionVars) {
          Object.keys(sessionVars).forEach(vKey => {
            const val = sessionVars[vKey] !== undefined ? sessionVars[vKey] : "";
            const rx = new RegExp(`\\{\\{${vKey}\\}\\}`, 'g');
            customHeader = customHeader.replace(rx, val);
            customBody = customBody.replace(rx, val);
            customCta = customCta.replace(rx, val);
          });
        }

        const flowObj = flowDoc || {
          metaFlowId: effectiveMetaFlowId,
          headerText: customHeader,
          bodyText: customBody,
          ctaText: customCta,
          footerText: node.flowFooterText || ''
        };

        const flowSetting = await Setting.findOne({ userId: session.userId });
        const flowResult = await metaFlowService.sendFlowMessage({
          setting: {
            accessToken: credentials.whatsappToken,
            phoneNumberId: credentials.phoneNumberId,
            businessAccountId: flowSetting?.businessAccountId
          },
          flow: flowObj,
          customHeader,
          customBody,
          customCta,
          recipientPhone: to
        });

        metaMessageId = flowResult?.metaMessageId;
        interpolatedText = `📋 [${customHeader}]\n${customBody}\n🔘 Button: ${customCta}`;
      } else {
        // Text node
        msgType = "TEXT";
        const promptText = (interpolatedText && interpolatedText.trim()) ? interpolatedText : "...";
        const metaRes = await this.sendTextMessage(to, promptText, credentials);
        metaMessageId = metaRes?.messages?.[0]?.id;
      }

      // 3. PERSIST AND LOG MESSAGE IN CRM
      const msgButtons = node.type === "button" && node.buttons
        ? node.buttons.map(btn => ({
          type: 'QUICK_REPLY',
          text: btn.title
        }))
        : undefined;

      const isSchedule = activeWorkflow && activeWorkflow.type === 'schedule';
      const senderName = isSchedule ? 'Schedule Workflow' : 'Chatbot Workflow';

      const newMsg = new Message({
        userId: session.userId,
        contactPhone: to,
        direction: 'OUTGOING',
        type: msgType,
        content: (interpolatedText && interpolatedText.trim()) ? interpolatedText : (msgType === "BUTTON" ? "Please choose an option:" : "..."),
        buttons: msgButtons,
        fileUrl,
        fileName,
        status: 'SENT',
        metaMessageId,
        senderType: 'user',
        senderName,
        source: 'crm',
        createdAt: new Date()
      });
      await newMsg.save();

      if (session) {
        session.conversationHistory = session.conversationHistory || [];
        session.conversationHistory.push({
          direction: "outgoing",
          type: msgType.toLowerCase(),
          text: newMsg.content,
          nodeId: node.id,
          timestamp: new Date()
        });
        await session.save();
      }

      // Update contact active time
      const cleanDigitsAuto = (to || '').replace(/\D/g, '');
      await Contact.findOneAndUpdate({
        userId: session.userId,
        phone: { $in: [to, cleanDigitsAuto, `+${cleanDigitsAuto}`] }
      }, { lastActivity: new Date() });

      // Update Redis chat cache so contact moves to top of CRM inbox with latest snippet
      await this.syncMessageToChatCache({
        userId: session.userId,
        to,
        message: newMsg
      });

      if (io) {
        io.to(`user_${session.userId}`).emit('new_message', newMsg);
      }

      // 4. AUTO-TRANSITIONS (For media/text nodes that transition instantly)
      const nextTargets = node.next;
      if (nextTargets && session) {
        const targets = Array.isArray(nextTargets) ? nextTargets : [nextTargets];
        const validTargets = targets.filter(id => activeWorkflow.nodes?.[id]);

        const firstTargetNode = validTargets.length > 0 ? activeWorkflow.nodes[validTargets[0]] : null;
        const targetIsInteractive = firstTargetNode && ["button", "condition", "sheets", "list"].includes(firstTargetNode.type);
        const isWaitingFlow = node.type === "native_flow" && node.flowWaitForSubmission !== false;
        const shouldAutoTransition = !isWaitingFlow && node.type !== "capture" && (node.autoTransition === true || (!node.saveToVariable) || targetIsInteractive);

        if (shouldAutoTransition && validTargets.length > 0) {
          // Delay briefly to avoid out-of-order WhatsApp delivery
          await new Promise(resolve => setTimeout(resolve, 800));

          session.currentNodeId = validTargets[0];
          session.lastInteraction = new Date();
          await session.save();

          for (const tid of validTargets) {
            const tNode = activeWorkflow.nodes[tid];
            logger.info(`[FLOWS ENGINE] Auto-transitioning to node: ${tid}`);
            await this.executeWorkflowNode({ to, node: tNode, credentials, session, activeWorkflow, io });
          }
        }
      }

    } catch (err) {
      logger.error("[FLOWS ENGINE ERROR] executeWorkflowNode exception: " + err.message, err.stack);
    }
  }

  // Meta Graph send helpers
  async sendTextMessage(to, text, credentials) {
    const cleanTo = normalizePhone(to) || (to || '').replace(/\D/g, '');
    const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${credentials.phoneNumberId}/messages`;
    const payload = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: cleanTo,
      type: "text",
      text: { body: text, preview_url: false }
    };

    const res = await axios.post(url, payload, {
      headers: { Authorization: `Bearer ${credentials.whatsappToken}`, 'Content-Type': 'application/json' }
    });
    return res.data;
  }

  async sendButtonMessage(to, text, buttons, credentials) {
    const cleanTo = normalizePhone(to) || (to || '').replace(/\D/g, '');
    const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${credentials.phoneNumberId}/messages`;

    const formattedButtons = (buttons || []).map(btn => ({
      type: "reply",
      reply: { id: btn.id, title: btn.title }
    }));

    const payload = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: cleanTo,
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: text },
        action: { buttons: formattedButtons }
      }
    };

    const res = await axios.post(url, payload, {
      headers: { Authorization: `Bearer ${credentials.whatsappToken}`, 'Content-Type': 'application/json' }
    });
    return res.data;
  }

  async sendActionButtonMessage(to, headerText, bodyText, footerText, actionButtons, credentials) {
    const cleanTo = normalizePhone(to) || (to || '').replace(/\D/g, '');
    const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${credentials.phoneNumberId}/messages`;
    const headers = {
      Authorization: `Bearer ${credentials.whatsappToken}`,
      'Content-Type': 'application/json'
    };

    const urlBtn = (actionButtons || []).find(b => b.type === 'url' && b.url);
    const callBtn = (actionButtons || []).find(b => b.type === 'call' && b.phoneNumber);
    const quickReplies = (actionButtons || []).filter(b => b.type === 'quick_reply');
    const copyCodeBtn = (actionButtons || []).find(b => b.type === 'copy_code' && b.copyCode);

    const cleanBody = (bodyText && bodyText.trim()) ? bodyText.trim() : "Please choose an action below:";
    let mainMetaRes = null;
    let messageSentCount = 0;

    // 1. Phone Call Button (type: call) -> Dispatch cta_url pointing to server dialer endpoint (opens native caller pad)
    if (callBtn) {
      const cleanPhone = callBtn.phoneNumber ? callBtn.phoneNumber.replace(/[^\d+]/g, '') : cleanTo;
      let serverBaseUrl = await getPublicBaseUrl();
      const dialerUrl = `${serverBaseUrl.replace(/\/$/, '')}/api/flows/dialer?phone=${encodeURIComponent(cleanPhone)}`;

      const callPayload = {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: cleanTo,
        type: "interactive",
        interactive: {
          type: "cta_url",
          header: headerText ? { type: "text", text: headerText.slice(0, 60) } : undefined,
          body: { text: cleanBody.slice(0, 1024) },
          footer: footerText ? { text: footerText.slice(0, 60) } : undefined,
          action: {
            name: "cta_url",
            parameters: {
              display_text: (callBtn.label || "Call Support").slice(0, 20),
              url: dialerUrl
            }
          }
        }
      };

      try {
        const res = await axios.post(url, callPayload, { headers });
        logger.info(`[FLOWS ENGINE] Phone Call dialer cta_url message dispatched to ${cleanTo}`);
        mainMetaRes = res.data;
        messageSentCount++;
      } catch (err) {
        logger.warn(`[FLOWS ENGINE] Phone dialer cta_url failed (${err.response?.data?.error?.message || err.message}).`);
      }
    }

    // 2. Website URL Button (type: url) -> Send cta_url interactive message
    if (urlBtn) {
      if (messageSentCount > 0) {
        await new Promise(r => setTimeout(r, 400));
      }

      const urlBodyText = messageSentCount > 0
        ? `🌐 *${urlBtn.label || 'Website Link'}*`
        : cleanBody;

      const payload = {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: cleanTo,
        type: "interactive",
        interactive: {
          type: "cta_url",
          header: (messageSentCount === 0 && headerText) ? { type: "text", text: headerText.slice(0, 60) } : undefined,
          body: { text: urlBodyText.slice(0, 1024) },
          footer: (messageSentCount === 0 && footerText) ? { text: footerText.slice(0, 60) } : undefined,
          action: {
            name: "cta_url",
            parameters: {
              display_text: (urlBtn.label || "Visit Website").slice(0, 20),
              url: urlBtn.url
            }
          }
        }
      };

      try {
        const res = await axios.post(url, payload, { headers });
        logger.info(`[FLOWS ENGINE] URL CTA message dispatched to ${cleanTo}`);
        if (!mainMetaRes) mainMetaRes = res.data;
        messageSentCount++;
      } catch (err) {
        logger.warn(`[FLOWS ENGINE] cta_url failed: ${err.response?.data?.error?.message || err.message}`);
      }
    }

    // 3. Copy Code Button (type: copy_code) -> Send dedicated copyable code block message
    if (copyCodeBtn) {
      if (messageSentCount > 0) {
        await new Promise(r => setTimeout(r, 400));
      }

      const copyCodeContent = `📋 *${copyCodeBtn.label || 'Copy Code'}*: \`${copyCodeBtn.copyCode}\``;
      try {
        const res = await this.sendTextMessage(cleanTo, copyCodeContent, credentials);
        logger.info(`[FLOWS ENGINE] Copy code message dispatched to ${cleanTo}`);
        if (!mainMetaRes) mainMetaRes = res;
        messageSentCount++;
      } catch (err) {
        logger.warn(`[FLOWS ENGINE] Copy code dispatch failed: ${err.message}`);
      }
    }

    // 4. Quick Reply Buttons (type: quick_reply) -> Send interactive reply buttons
    if (quickReplies.length > 0) {
      if (messageSentCount > 0) {
        await new Promise(r => setTimeout(r, 400));
      }

      const formattedButtons = quickReplies.slice(0, 3).map(btn => ({
        type: "reply",
        reply: { id: btn.id, title: (btn.label || "Option").slice(0, 20) }
      }));

      const qrBodyText = messageSentCount > 0 ? "Please select an option below:" : cleanBody;

      const payload = {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: cleanTo,
        type: "interactive",
        interactive: {
          type: "button",
          header: (messageSentCount === 0 && headerText) ? { type: "text", text: headerText.slice(0, 60) } : undefined,
          body: { text: qrBodyText.slice(0, 1024) },
          footer: (messageSentCount === 0 && footerText) ? { text: footerText.slice(0, 60) } : undefined,
          action: { buttons: formattedButtons }
        }
      };

      try {
        const res = await axios.post(url, payload, { headers });
        logger.info(`[FLOWS ENGINE] Quick reply buttons message dispatched to ${cleanTo}`);
        if (!mainMetaRes) mainMetaRes = res.data;
        messageSentCount++;
      } catch (err) {
        logger.warn(`[FLOWS ENGINE] Interactive button reply failed: ${err.response?.data?.error?.message || err.message}`);
      }
    }

    if (mainMetaRes) {
      return mainMetaRes;
    }

    // 5. Ultimate Fallback: Text message dispatch with formatted action details
    let fullText = "";
    if (headerText) fullText += `*${headerText}*\n\n`;
    fullText += cleanBody;
    if (footerText) fullText += `\n\n_${footerText}_`;

    return await this.sendTextMessage(cleanTo, fullText, credentials);
  }

  async sendMediaMessage(to, mediaType, mediaUrl, caption, filename, credentials, hostUrl) {
    const cleanTo = normalizePhone(to) || (to || '').replace(/\D/g, '');
    const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${credentials.phoneNumberId}/messages`;
    const type = (mediaType || "image").toLowerCase();
    const directMediaUrl = formatDirectMediaUrl(mediaUrl, type, hostUrl);

    let mediaId = null;

    // Server-side download & Meta Media Upload:
    // Prevents anti-bot blocks (e.g. Ajio, Amazon, Cloudflare returning 403 text/html when Meta scrapers request external URLs)
    if (directMediaUrl && (directMediaUrl.startsWith('http://') || directMediaUrl.startsWith('https://'))) {
      try {
        logger.info(`[WORKFLOW ENGINE] Downloading external media on server to upload to Meta: ${directMediaUrl}`);
        const response = await axios.get(directMediaUrl, {
          responseType: 'arraybuffer',
          timeout: 12000,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
            'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8'
          }
        });

        const contentType = response.headers['content-type'] || 'image/jpeg';
        logger.info(`[WORKFLOW ENGINE] Downloaded media (${response.data.length} bytes, type: ${contentType})`);

        if (!contentType.includes('text/html')) {
          const FormData = require('form-data');
          const formData = new FormData();
          formData.append('messaging_product', 'whatsapp');

          let ext = 'jpg';
          if (contentType.includes('png')) ext = 'png';
          else if (contentType.includes('webp')) ext = 'webp';
          else if (contentType.includes('gif')) ext = 'gif';
          else if (contentType.includes('pdf')) ext = 'pdf';
          else if (contentType.includes('mp4')) ext = 'mp4';

          const uploadFileName = filename || `media_${Date.now()}.${ext}`;
          formData.append('file', Buffer.from(response.data), {
            filename: uploadFileName,
            contentType: contentType.split(';')[0] || 'image/jpeg'
          });
          formData.append('type', contentType.split(';')[0] || 'image/jpeg');

          const metaUploadUrl = `https://graph.facebook.com/${GRAPH_API_VERSION}/${credentials.phoneNumberId}/media`;
          const uploadRes = await axios.post(metaUploadUrl, formData, {
            headers: {
              Authorization: `Bearer ${credentials.whatsappToken}`,
              ...formData.getHeaders()
            }
          });

          if (uploadRes.data?.id) {
            mediaId = uploadRes.data.id;
            logger.info(`[WORKFLOW ENGINE] Successfully uploaded media buffer to Meta! Media ID: ${mediaId}`);
          }
        }
      } catch (dlErr) {
        logger.warn(`[WORKFLOW ENGINE] Direct server download/upload failed: ${dlErr.message}. Falling back to URL link dispatch.`);
      }
    }

    const mediaObj = mediaId ? { id: mediaId } : { link: directMediaUrl };
    if (caption && type !== "audio") {
      mediaObj.caption = caption;
    }
    if (type === "document") {
      mediaObj.filename = filename || "Document.pdf";
    }

    const payload = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: cleanTo,
      type: type,
      [type]: mediaObj
    };

    try {
      const res = await axios.post(url, payload, {
        headers: { Authorization: `Bearer ${credentials.whatsappToken}`, 'Content-Type': 'application/json' }
      });
      return res.data;
    } catch (err) {
      const errorMsg = err.response?.data?.error?.message || err.message;
      logger.error(`[WORKFLOW ENGINE] Failed to send media (${directMediaUrl}): ${errorMsg}`, err.response?.data);
      throw new Error(`Media upload error: ${errorMsg}`);
    }
  }

  async sendListMessage(to, bodyText, buttonText, sections, credentials) {
    const cleanTo = normalizePhone(to) || (to || '').replace(/\D/g, '');
    const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${credentials.phoneNumberId}/messages`;

    const formattedSections = (sections || []).map(sec => ({
      title: (sec.title || "").substring(0, 24),
      rows: (sec.rows || []).map(row => ({
        id: row.id,
        title: (row.title || "").substring(0, 24),
        description: (row.description || "").substring(0, 72)
      }))
    }));

    const payload = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: cleanTo,
      type: "interactive",
      interactive: {
        type: "list",
        body: { text: bodyText },
        action: {
          button: (buttonText || "Select Option").substring(0, 20),
          sections: formattedSections
        }
      }
    };

    const res = await axios.post(url, payload, {
      headers: { Authorization: `Bearer ${credentials.whatsappToken}`, 'Content-Type': 'application/json' }
    });
    return res.data;
  }
}

module.exports = new WorkflowEngine();
