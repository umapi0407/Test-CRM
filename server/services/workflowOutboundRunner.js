const { Workflow, WorkflowSession, Contact, Setting, FlowSetting, Message } = require('../models');
const workflowEngine = require('./workflowEngine');
const cacheService = require('./cache.service');
const redisService = require('./redis.service');
const logger = require('../utils/logger');
const { normalizePhone } = require('../utils/phoneNormalizer');
const { toObjectId } = require('../utils/mongoHelper');

const CONTACT_PROJECTION = '_id name phone email tags customAttributes';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function resolveContactFilterValue(contact, filterField, filterVal) {
  if (filterField === 'status') {
    let found = '';
    if (contact.customAttributes) {
      if (contact.customAttributes instanceof Map) {
        for (const [k, v] of contact.customAttributes.entries()) {
          if (k.trim().toLowerCase() === 'status') { found = v; break; }
        }
      } else if (typeof contact.customAttributes === 'object') {
        for (const [k, v] of Object.entries(contact.customAttributes)) {
          if (k.trim().toLowerCase() === 'status') { found = v; break; }
        }
      }
    }
    if (!found && Array.isArray(contact.tags)) {
      const tagMatch = contact.tags.find((t) => String(t).trim().toLowerCase() === filterVal);
      if (tagMatch) found = tagMatch;
    }
    return String(found || '').trim().toLowerCase();
  }

  if (filterField === 'tags') {
    const tags = Array.isArray(contact.tags) ? contact.tags.map((t) => String(t).trim().toLowerCase()) : [];
    return tags.join(',');
  }

  let found = '';
  if (contact.customAttributes) {
    if (contact.customAttributes instanceof Map) {
      for (const [k, v] of contact.customAttributes.entries()) {
        if (k.trim().toLowerCase() === filterField) { found = v; break; }
      }
    } else if (typeof contact.customAttributes === 'object') {
      for (const [k, v] of Object.entries(contact.customAttributes)) {
        if (k.trim().toLowerCase() === filterField) { found = v; break; }
      }
    }
  }
  return String(found || '').trim().toLowerCase();
}

function matchesLeadsFilter(contact, filterField, filterOp, filterVal) {
  const actualVal = resolveContactFilterValue(contact, filterField, filterVal);
  if (filterOp === 'equals') return actualVal === filterVal;
  if (filterOp === 'not_equals') return actualVal !== filterVal;
  if (filterOp === 'contains') return actualVal.includes(filterVal);
  if (filterOp === 'not_contains') return !actualVal.includes(filterVal);
  return true;
}

class WorkflowOutboundRunner {
  /**
   * Fetch contacts with projection + lean, pushing safe Mongo tag filters into DB when applicable.
   */
  async _fetchContactsForLeadsFilter(userId, leadsFilter = null) {
    const query = { userId };
    if (!leadsFilter) {
      const q = Contact.find(query);
      return q && typeof q.select === 'function' ? await q.select(CONTACT_PROJECTION).lean() : await q;
    }

    const filterField = (leadsFilter.field || 'status').trim().toLowerCase();
    const filterOp = leadsFilter.operator || 'equals';
    const filterVal = (leadsFilter.value || '').trim().toLowerCase();

    if (filterField === 'tags' && filterVal && (filterOp === 'equals' || filterOp === 'contains')) {
      const escaped = escapeRegex(filterVal);
      query.tags = filterOp === 'equals'
        ? { $regex: new RegExp(`^\\s*${escaped}\\s*$`, 'i') }
        : { $regex: new RegExp(escaped, 'i') };
    }

    const q = Contact.find(query);
    const contacts = q && typeof q.select === 'function' ? await q.select(CONTACT_PROJECTION).lean() : await q;
    return (contacts || []).filter((c) => matchesLeadsFilter(c, filterField, filterOp, filterVal));
  }

  /**
   * Execute scheduled workflow for matching contacts
   */
  async runScheduledWorkflow(workflowId, io = null, specificContacts = null) {
    try {
      const wfQuery = Workflow.findById(workflowId);
      const workflow = wfQuery && typeof wfQuery.lean === 'function' ? await wfQuery.lean() : await wfQuery;
      if (!workflow) {
        logger.warn(`[OUTBOUND RUNNER] Workflow ${workflowId} not found in database. Skipping.`);
        return;
      }

      const userId = workflow.userId;

      // 1. Find the schedule node (either by type or ID)
      const nodes = workflow.nodes || {};
      const scheduleNode = Object.values(nodes).find(n => n.type === 'schedule') || nodes['schedule_start'];
      if (!scheduleNode) {
        logger.warn(`[OUTBOUND RUNNER] No schedule node found in workflow "${workflow.name}" (${workflowId}).`);
        return;
      }

      // Robust next node resolution (supports direct string, array, or edge maps)
      let nextNodeId = scheduleNode.next;
      if (!nextNodeId && scheduleNode.edges) {
        nextNodeId = Object.values(scheduleNode.edges)[0];
      }
      if (!nextNodeId && Array.isArray(scheduleNode.next)) {
        nextNodeId = scheduleNode.next[0];
      }

      if (!nextNodeId || !nodes[nextNodeId]) {
        logger.warn(`[OUTBOUND RUNNER] Schedule node has no valid connection in workflow "${workflow.name}" (${workflowId}). Target ID: "${nextNodeId}"`);
        return;
      }

      let targetNodeId = nextNodeId;
      let matchingContacts = [];

      const nextNode = nodes[nextNodeId];

      // 2. Resolve matching contacts
      if (specificContacts && Array.isArray(specificContacts) && specificContacts.length > 0) {
        matchingContacts = specificContacts;
        if (nextNode.type === 'select_leads') {
          targetNodeId = nextNode.next || (nextNode.edges ? Object.values(nextNode.edges)[0] : '');
        }
      } else if (nextNode.type === 'select_leads') {
        const filter = nextNode.leadsFilter || { field: 'status', operator: 'equals', value: 'Initial' };
        logger.info(`[OUTBOUND RUNNER] Evaluating select_leads node ${nextNodeId} with filter: ${JSON.stringify(filter)}`);
        matchingContacts = await this._fetchContactsForLeadsFilter(userId, filter);
        targetNodeId = nextNode.next || (nextNode.edges ? Object.values(nextNode.edges)[0] : '');
      } else {
        // Broadcast to all contacts of the user if schedule connects directly to another action node
        logger.info(`[OUTBOUND RUNNER] Schedule node connects directly to action node ${nextNodeId}. Resolving all user contacts.`);
        matchingContacts = await this._fetchContactsForLeadsFilter(userId, null);
      }

      if (matchingContacts.length === 0) {
        logger.warn(`[OUTBOUND RUNNER] No matching contacts found for workflow "${workflow.name}" (${workflowId}). No messages to dispatch.`);
        return;
      }

      // Deduplicate contacts by clean normalized phone
      const uniqueContactsMap = new Map();
      for (const contact of matchingContacts) {
        if (!contact || !contact.phone) continue;
        const cleanDigits = normalizePhone(contact.phone) || contact.phone.toString().replace(/\D/g, '');
        if (!cleanDigits || cleanDigits.length < 8) continue;
        const dedupeKey = cleanDigits.length >= 10 ? cleanDigits.slice(-10) : cleanDigits;

        if (uniqueContactsMap.has(dedupeKey)) {
          const existing = uniqueContactsMap.get(dedupeKey);
          const hasCustom = contact.customAttributes && (
            (contact.customAttributes instanceof Map && contact.customAttributes.size > 0) ||
            (typeof contact.customAttributes === 'object' && Object.keys(contact.customAttributes).length > 0)
          );
          if (hasCustom) {
            uniqueContactsMap.set(dedupeKey, contact);
          }
        } else {
          uniqueContactsMap.set(dedupeKey, contact);
        }
      }
      const uniqueContacts = Array.from(uniqueContactsMap.values());

      if (uniqueContacts.length === 0) {
        logger.warn(`[OUTBOUND RUNNER] No valid unique contacts found for workflow "${workflow.name}" (${workflowId}).`);
        return;
      }

      if (!targetNodeId || !nodes[targetNodeId]) {
        logger.warn(`[OUTBOUND RUNNER] No active transition node following filter in workflow "${workflow.name}" (${workflowId}). Target ID: "${targetNodeId}".`);
        return;
      }

      // 3. Fetch credentials (Redis-cached setting + lean flowSetting)
      const [setting, flowSetting] = await Promise.all([
        cacheService.getOrSetSetting(userId, Setting),
        (() => {
          const fq = FlowSetting.findOne({ userId });
          return fq && typeof fq.lean === 'function' ? fq.lean() : fq;
        })()
      ]);

      if (!setting || !setting.phoneNumberId || !setting.accessToken) {
        logger.error(`[OUTBOUND RUNNER] Missing WhatsApp settings/credentials for user ${userId}. Cannot dispatch scheduled messages.`);
        return;
      }

      const credentials = {
        phoneNumberId: setting.phoneNumberId,
        whatsappToken: setting.accessToken,
        googleSheetsUrl: flowSetting?.googleSheetsUrl || "",
        googleSheetsApiKey: flowSetting?.googleSheetsApiKey || "",
        googleSheetsServiceAccountEmail: flowSetting?.googleSheetsServiceAccountEmail || "",
        googleSheetsServiceAccountPrivateKey: flowSetting?.googleSheetsServiceAccountPrivateKey || ""
      };

      logger.info(`[OUTBOUND RUNNER] Executing workflow "${workflow.name}" for ${uniqueContacts.length} unique contacts... Target start node: "${targetNodeId}" (${nodes[targetNodeId]?.type})`);

      let dispatchedCount = 0;

      // Batch delete any stale sessions across all phone variations once instead of N sequential deleteMany calls
      const allVariantSet = new Set();
      const contactEntries = [];
      for (const contact of uniqueContacts) {
        const rawPhone = contact.phone;
        const normalizedPhone = normalizePhone(rawPhone) || rawPhone.toString().replace(/\D/g, '');
        const cleanPhone = (normalizedPhone || '').replace(/\D/g, '');
        for (const v of [rawPhone, normalizedPhone, cleanPhone, cleanPhone ? `+${cleanPhone}` : '']) {
          if (v) allVariantSet.add(v);
        }
        contactEntries.push({ contact, normalizedPhone });
      }
      if (allVariantSet.size > 0) {
        await WorkflowSession.deleteMany({ userId, contactPhone: { $in: Array.from(allVariantSet) } });
      }

      // 4. Trigger workflow session and node execution for each contact
      for (const { contact, normalizedPhone } of contactEntries) {
        try {

          const initialVars = {
            wa_name: contact.name || "Customer",
            whatsapp_name: contact.name || "Customer",
            sender_name: contact.name || "Customer",
            name: contact.name || "Customer",
            wa_phone: normalizedPhone,
            phone: normalizedPhone
          };

          // Populate contact's customAttributes into initialVars (both raw and lowercase keys)
          if (contact.customAttributes) {
            const isMap = contact.customAttributes instanceof Map;
            if (isMap) {
              for (const [k, v] of contact.customAttributes.entries()) {
                if (k) {
                  initialVars[k] = v;
                  initialVars[k.trim().toLowerCase()] = v;
                }
              }
            } else if (typeof contact.customAttributes === 'object') {
              for (const [k, v] of Object.entries(contact.customAttributes)) {
                if (k) {
                  initialVars[k] = v;
                  initialVars[k.trim().toLowerCase()] = v;
                }
              }
            }
          }

          const session = new WorkflowSession({
            userId,
            contactPhone: normalizedPhone,
            currentNodeId: targetNodeId,
            workflowId: workflow._id,
            variables: initialVars,
            lastInteraction: new Date()
          });
          await session.save();

          // Execute starting node asynchronously
          workflowEngine.executeWorkflowNode({
            to: normalizedPhone,
            node: nodes[targetNodeId],
            credentials,
            session,
            activeWorkflow: workflow,
            io
          }).catch(err => {
            logger.error(`[OUTBOUND RUNNER] Inner error executing node for phone ${normalizedPhone}: ${err.message}`);
          });

          dispatchedCount++;

          // Pacing: add small pause between contacts to prevent Meta API 429 rate limit
          if (uniqueContacts.length > 1) {
            await new Promise(r => setTimeout(r, 60));
          }
        } catch (innerErr) {
          logger.error(`[OUTBOUND RUNNER] Failed to initialize contact session ${contact.phone}: ${innerErr.message}`);
        }
      }

      logger.info(`[OUTBOUND RUNNER] Successfully dispatched ${dispatchedCount} / ${uniqueContacts.length} contacts for workflow "${workflow.name}" (${workflowId}).`);
    } catch (err) {
      logger.error(`[OUTBOUND RUNNER] Error running scheduled workflow ${workflowId}: ${err.message}`);
    }
  }

  /**
   * Evaluate and execute relative delay schedule for a workflow
   */
  async checkRelativeScheduledWorkflow(workflow, io = null) {
    try {
      const nodes = workflow.nodes || {};
      const scheduleNode = Object.values(nodes).find(n => n.type === 'schedule');
      if (!scheduleNode || !scheduleNode.schedule) return;

      const sch = scheduleNode.schedule;
      if (sch.frequency !== 'relative') return;

      const userId = workflow.userId;
      const amount = parseInt(sch.relativeAmount || 2, 10);
      const unit = sch.relativeUnit || 'hours';
      const skipIfReplied = sch.skipIfReplied !== false; // default true
      const relativeEvent = sch.relativeEvent || 'last_outgoing';

      let delayMs = amount * 3600 * 1000; // default hours
      if (unit === 'minutes') delayMs = amount * 60 * 1000;
      else if (unit === 'days') delayMs = amount * 86400 * 1000;

      // 1. Resolve candidates using shared lean filter helper
      const nextNodeId = scheduleNode.next;
      const nextNode = nextNodeId ? nodes[nextNodeId] : null;
      const candidateContacts = (nextNode && nextNode.type === 'select_leads')
        ? await this._fetchContactsForLeadsFilter(userId, nextNode.leadsFilter || { field: 'status', operator: 'equals', value: 'Initial' })
        : await this._fetchContactsForLeadsFilter(userId, null);

      if (!candidateContacts || candidateContacts.length === 0) return;

      // 2. Build variant-to-contact index for batched DB + Redis lookups (eliminates N+1 loops)
      const now = Date.now();
      const variantToContactIdx = new Map();
      const candidateMeta = [];
      for (const contact of candidateContacts) {
        if (!contact || !contact.phone) continue;
        const cleanPhone = contact.phone.toString().replace(/\D/g, '');
        if (!cleanPhone) continue;
        const variants = Array.from(new Set([contact.phone, cleanPhone, `+${cleanPhone}`].filter(Boolean)));
        const idx = candidateMeta.length;
        candidateMeta.push({ contact, cleanPhone, variants });
        for (const v of variants) {
          variantToContactIdx.set(v, idx);
        }
      }
      if (candidateMeta.length === 0) return;

      const userObjId = toObjectId(userId);
      const userFilter = userObjId ? { $in: [userObjId, String(userId)] } : userId;
      const allVariants = Array.from(variantToContactIdx.keys());

      const outgoingMatch = {
        userId: userFilter,
        contactPhone: { $in: allVariants },
        direction: 'OUTGOING'
      };
      if (relativeEvent === 'campaign_sent') {
        outgoingMatch.$or = [
          { type: 'TEMPLATE' },
          { isCampaign: true }
        ];
      }

      // Single batched aggregation for latest outgoing message per phone variant
      const outgoingRows = await Message.aggregate([
        { $match: outgoingMatch },
        { $sort: { createdAt: -1 } },
        {
          $group: {
            _id: '$contactPhone',
            messageId: { $first: '$_id' },
            createdAt: { $first: '$createdAt' }
          }
        }
      ]);

      const latestOutgoingByIdx = new Map();
      for (const row of outgoingRows || []) {
        const idx = variantToContactIdx.get(row._id);
        if (idx === undefined || !row.createdAt) continue;
        const prev = latestOutgoingByIdx.get(idx);
        if (!prev || new Date(row.createdAt).getTime() > new Date(prev.createdAt).getTime()) {
          latestOutgoingByIdx.set(idx, { _id: row.messageId, createdAt: row.createdAt });
        }
      }

      // Filter candidates whose elapsed duration >= delayMs
      const eligible = [];
      for (const [idx, lastOutgoing] of latestOutgoingByIdx.entries()) {
        const elapsed = now - new Date(lastOutgoing.createdAt).getTime();
        if (elapsed >= delayMs) {
          const meta = candidateMeta[idx];
          const dedupeKey = `crm:v1:rel_flow:${workflow._id}:${meta.cleanPhone}:${lastOutgoing._id}`;
          eligible.push({ ...meta, lastOutgoing, dedupeKey });
        }
      }
      if (eligible.length === 0) return;

      // Batch Redis dedupe lookup via mget
      const dedupeValues = await redisService.mget(eligible.map((e) => e.dedupeKey));
      const unexecuted = eligible.filter((_e, i) => !dedupeValues || !dedupeValues[i]);
      if (unexecuted.length === 0) return;

      // Single batched incoming-reply aggregation if skipIfReplied is enabled
      const latestIncomingByIdx = new Map();
      if (skipIfReplied) {
        const replyVariantToIdx = new Map();
        for (let i = 0; i < unexecuted.length; i++) {
          for (const v of unexecuted[i].variants) {
            replyVariantToIdx.set(v, i);
          }
        }
        const incomingRows = await Message.aggregate([
          {
            $match: {
              userId: userFilter,
              contactPhone: { $in: Array.from(replyVariantToIdx.keys()) },
              direction: 'INCOMING'
            }
          },
          {
            $group: {
              _id: '$contactPhone',
              lastIncomingAt: { $max: '$createdAt' }
            }
          }
        ]);
        for (const row of incomingRows || []) {
          const i = replyVariantToIdx.get(row._id);
          if (i === undefined || !row.lastIncomingAt) continue;
          const prev = latestIncomingByIdx.get(i);
          if (!prev || new Date(row.lastIncomingAt).getTime() > prev.getTime()) {
            latestIncomingByIdx.set(i, new Date(row.lastIncomingAt));
          }
        }
      }

      const dueContacts = [];
      const redisWrites = [];
      const DEDUPE_TTL = 86400 * 7;

      for (let i = 0; i < unexecuted.length; i++) {
        const item = unexecuted[i];
        const replyAt = latestIncomingByIdx.get(i);
        if (skipIfReplied && replyAt && replyAt.getTime() > new Date(item.lastOutgoing.createdAt).getTime()) {
          redisWrites.push({ key: item.dedupeKey, value: 'SKIPPED_REPLIED' });
          logger.info(`[OUTBOUND RUNNER] Skipping relative follow-up for ${item.cleanPhone}: customer replied at ${replyAt.toISOString()}`);
          continue;
        }
        redisWrites.push({ key: item.dedupeKey, value: 'EXECUTED' });
        dueContacts.push(item.contact);
      }

      if (redisWrites.length > 0) {
        await redisService.execPipeline((pipeline) => {
          for (const w of redisWrites) {
            pipeline.set(w.key, w.value, 'EX', DEDUPE_TTL);
          }
        });
      }

      if (dueContacts.length > 0) {
        logger.info(`[OUTBOUND RUNNER] Relative schedule trigger due for ${dueContacts.length} contacts in workflow "${workflow.name}" (${workflow._id})`);
        await this.runScheduledWorkflow(workflow._id, io, dueContacts);
      }
    } catch (err) {
      logger.error(`[OUTBOUND RUNNER] Error in checkRelativeScheduledWorkflow: ${err.message}`);
    }
  }
}

module.exports = new WorkflowOutboundRunner();
