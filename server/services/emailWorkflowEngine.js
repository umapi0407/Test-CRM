const { EmailAccount, EmailWorkflow, EmailExecutionLog, Setting, Contact, Message } = require('../models');
const { decrypt } = require('../utils/cryptoHelper');
const { normalizePhone } = require('../utils/phoneNormalizer');
const crmMessageService = require('./crmMessage.service');
const nodemailer = require('nodemailer');
const vm = require('vm');

class EmailWorkflowEngine {
  /**
   * Helper to replace dynamic variable templates like {{customer_name}}, {{phone_number}}
   */
  resolveVariables(templateStr = '', variables = {}) {
    if (typeof templateStr !== 'string') return templateStr;
    return templateStr.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key) => {
      if (variables[key] !== undefined && variables[key] !== null) {
        return String(variables[key]);
      }
      return match;
    });
  }

  /**
   * Validates phone number format before sending WhatsApp message
   */
  isValidPhoneNumber(phoneStr) {
    if (!phoneStr || typeof phoneStr !== 'string') return false;
    const clean = phoneStr.replace(/\D/g, '');
    return clean.length >= 8 && clean.length <= 15;
  }

  /**
   * Executes JS code safely in a VM context for Code Node
   */
  executeCodeNode(codeStr, inputVariables) {
    try {
      const sandbox = {
        input: inputVariables,
        output: {},
        console: { log: () => {} }
      };

      const fullCode = `
        (function() {
          ${codeStr}
          return typeof output === 'object' ? output : {};
        })();
      `;

      const script = new vm.Script(fullCode);
      const context = vm.createContext(sandbox);
      const result = script.runInContext(context, { timeout: 3000 });

      return result || {};
    } catch (err) {
      console.error('[EMAIL CODE NODE] JS Execution Error:', err.message);
      throw new Error(`Code Node Error: ${err.message}`);
    }
  }

  /**
   * Main Email Workflow Execution Method
   */
  async executeWorkflow(workflow, emailData, io = null) {
    const userId = workflow.userId;
    const nodeLogs = [];
    const contextVars = {
      sender_name: emailData.senderName || '',
      sender_email: emailData.senderEmail || '',
      subject: emailData.subject || '',
      email_body: emailData.body || '',
      received_at: emailData.receivedAt || new Date().toISOString(),
      email_message_id: emailData.messageId || ''
    };

    let executionStatus = 'SUCCESS';
    let globalErrorMessage = '';

    console.log(`[EMAIL WORKFLOW] Starting workflow "${workflow.name}" (ID: ${workflow._id}) for email: "${emailData.subject}"`);

    const nodes = Array.isArray(workflow.nodes) ? workflow.nodes : Object.values(workflow.nodes || {});
    const edges = Array.isArray(workflow.edges) ? workflow.edges : [];

    // Sort or locate trigger node
    const triggerNode = nodes.find(n => n.type === 'mail_get_trigger' || n.type === 'trigger' || n.data?.type === 'mail_get_trigger');
    
    // Log Trigger Node
    nodeLogs.push({
      nodeId: triggerNode?.id || 'trigger-1',
      nodeName: 'Mail Get Trigger',
      nodeType: 'mail_get_trigger',
      status: 'SUCCESS',
      input: { emailMessageId: emailData.messageId, senderEmail: emailData.senderEmail },
      output: { ...contextVars },
      executedAt: new Date()
    });

    try {
      // Find Code Node if connected
      const codeNode = nodes.find(n => n.type === 'code_node' || n.data?.type === 'code_node');
      if (codeNode) {
        const userJsCode = codeNode.data?.code || codeNode.data?.jsCode || '';
        try {
          const extractedResult = this.executeCodeNode(userJsCode, contextVars);
          Object.assign(contextVars, extractedResult);

          nodeLogs.push({
            nodeId: codeNode.id,
            nodeName: codeNode.data?.label || 'Code Node (JS Extraction)',
            nodeType: 'code_node',
            status: 'SUCCESS',
            input: { userCode: userJsCode, sampleInput: contextVars },
            output: extractedResult,
            executedAt: new Date()
          });
        } catch (codeErr) {
          executionStatus = 'FAILED';
          globalErrorMessage = codeErr.message;
          nodeLogs.push({
            nodeId: codeNode.id,
            nodeName: codeNode.data?.label || 'Code Node (JS Extraction)',
            nodeType: 'code_node',
            status: 'FAILED',
            input: { userCode: userJsCode },
            error: codeErr.message,
            executedAt: new Date()
          });
          throw codeErr;
        }
      }

      // Find Condition (If/Else) Node if connected
      const conditionNode = nodes.find(n => n.type === 'if_else' || n.data?.type === 'if_else');
      if (conditionNode && executionStatus !== 'FAILED') {
        const variableStr = this.resolveVariables(conditionNode.data?.variable || '', contextVars);
        const operator = conditionNode.data?.operator || 'is_not_empty';
        const expectedVal = this.resolveVariables(conditionNode.data?.value || '', contextVars);

        let conditionPassed = false;
        if (operator === 'is_not_empty') conditionPassed = Boolean(variableStr && variableStr.trim());
        else if (operator === 'equals') conditionPassed = (variableStr === expectedVal);
        else if (operator === 'contains') conditionPassed = variableStr.toLowerCase().includes(expectedVal.toLowerCase());
        else if (operator === 'does_not_contain') conditionPassed = !variableStr.toLowerCase().includes(expectedVal.toLowerCase());
        else if (operator === 'starts_with') conditionPassed = variableStr.toLowerCase().startsWith(expectedVal.toLowerCase());

        nodeLogs.push({
          nodeId: conditionNode.id,
          nodeName: conditionNode.data?.label || 'Condition (If / Else)',
          nodeType: 'if_else',
          status: 'SUCCESS',
          input: { variableStr, operator, expectedVal },
          output: { conditionPassed, branch: conditionPassed ? 'True' : 'False' },
          executedAt: new Date()
        });
      }

      // Find WhatsApp Send Message Node
      const waNode = nodes.find(n => n.type === 'whatsapp_send_message' || n.data?.type === 'whatsapp_send_message');
      if (waNode && executionStatus !== 'FAILED') {
        const rawPhone = this.resolveVariables(waNode.data?.phone_number || waNode.data?.recipientPhone || '{{phone_number}}', contextVars);
        const normalizedPhone = normalizePhone(rawPhone);
        const messageBody = this.resolveVariables(waNode.data?.messageBody || waNode.data?.content || '', contextVars);
        const templateName = waNode.data?.templateName || '';

        // Phone Number Validation Check
        if (!this.isValidPhoneNumber(rawPhone)) {
          const phoneErr = `Validation Error: Phone number "${rawPhone}" is missing or invalid. WhatsApp message skipped.`;
          console.warn(`[EMAIL WORKFLOW] ${phoneErr}`);
          executionStatus = 'PARTIAL_SUCCESS';
          nodeLogs.push({
            nodeId: waNode.id,
            nodeName: waNode.data?.label || 'WhatsApp Send Message',
            nodeType: 'whatsapp_send_message',
            status: 'FAILED',
            input: { recipientPhone: rawPhone, resolvedPhone: normalizedPhone },
            error: phoneErr,
            executedAt: new Date()
          });
        } else {
          try {
            const userSetting = await Setting.findOne({ userId });
            if (!userSetting || !userSetting.phoneNumberId || !userSetting.accessToken) {
              throw new Error('Meta WhatsApp settings not configured for this user.');
            }

            const contactName = contextVars.customer_name || contextVars.sender_name || undefined;
            const contactEmail = contextVars.sender_email || undefined;
            const agentSenderName = workflow.name || 'Email Agent';

            let waResult;
            if (templateName) {
              // Send Template Message
              let rawParams = waNode.data?.templateParams || [];
              if (typeof rawParams === 'string') {
                rawParams = rawParams.split(',').map(s => s.trim()).filter(Boolean);
              }
              const templateParams = Array.isArray(rawParams)
                ? rawParams.map(p => this.resolveVariables(p, contextVars))
                : [];
              const rawHeader = waNode.data?.headerParam || waNode.data?.documentUrl;
              const headerParam = rawHeader ? this.resolveVariables(rawHeader, contextVars) : undefined;

              waResult = await crmMessageService.sendTemplateMessage({
                userId,
                recipientPhone: normalizedPhone,
                templateName,
                languageCode: waNode.data?.languageCode || 'en',
                bodyValues: templateParams,
                headerParam,
                contactName,
                contactEmail,
                senderName: agentSenderName,
                senderType: 'bot',
                source: 'email_agent',
                io
              });
            } else {
              // Send Text Message
              waResult = await crmMessageService.sendTextMessage({
                userId,
                recipientPhone: normalizedPhone,
                text: messageBody,
                contactName,
                contactEmail,
                senderName: agentSenderName,
                senderType: 'bot',
                source: 'email_agent',
                io
              });
            }

            nodeLogs.push({
              nodeId: waNode.id,
              nodeName: waNode.data?.label || 'WhatsApp Send Message',
              nodeType: 'whatsapp_send_message',
              status: 'SUCCESS',
              input: { recipientPhone: normalizedPhone, templateName, messageBody },
              output: waResult,
              executedAt: new Date()
            });

            if (io) {
              io.to(`user_${userId}`).emit('email_agent_wa_message_sent', { normalizedPhone, messageBody });
            }
          } catch (waErr) {
            console.error('[EMAIL WORKFLOW] WhatsApp Send Error:', waErr.message);
            executionStatus = executionStatus === 'SUCCESS' ? 'PARTIAL_SUCCESS' : executionStatus;
            nodeLogs.push({
              nodeId: waNode.id,
              nodeName: waNode.data?.label || 'WhatsApp Send Message',
              nodeType: 'whatsapp_send_message',
              status: 'FAILED',
              input: { recipientPhone: normalizedPhone },
              error: waErr.message,
              executedAt: new Date()
            });
          }
        }
      }

      // Find Mail Sender Node
      const mailSenderNode = nodes.find(n => n.type === 'mail_sender' || n.data?.type === 'mail_sender');
      if (mailSenderNode && executionStatus !== 'FAILED') {
        const recipientEmail = this.resolveVariables(mailSenderNode.data?.to || mailSenderNode.data?.recipientEmail || '{{sender_email}}', contextVars);
        const subject = this.resolveVariables(mailSenderNode.data?.subject || 'Re: {{subject}}', contextVars);
        const mailBody = this.resolveVariables(mailSenderNode.data?.body || mailSenderNode.data?.mailBody || '', contextVars);
        const selectedAccountId = mailSenderNode.data?.emailAccountId || workflow.emailAccountId;

        try {
          const emailAccount = await EmailAccount.findOne({ _id: selectedAccountId, userId });
          if (!emailAccount) {
            throw new Error('Selected connected email account not found.');
          }

          const rawPassword = decrypt(emailAccount.encryptedPassword);
          const transporter = nodemailer.createTransport({
            host: emailAccount.smtpHost || 'smtp.gmail.com',
            port: parseInt(emailAccount.smtpPort) || 465,
            secure: emailAccount.smtpSecure !== false,
            auth: {
              user: emailAccount.username || emailAccount.email,
              pass: rawPassword
            },
            tls: { rejectUnauthorized: false }
          });

          const mailOptions = {
            from: `"${emailAccount.accountName}" <${emailAccount.email}>`,
            to: recipientEmail,
            subject: subject,
            text: mailBody,
            html: `<div style="font-family: sans-serif; line-height: 1.6; color: #333;">${mailBody.replace(/\n/g, '<br/>')}</div>`
          };

          const info = await transporter.sendMail(mailOptions);

          nodeLogs.push({
            nodeId: mailSenderNode.id,
            nodeName: mailSenderNode.data?.label || 'Mail Sender Node',
            nodeType: 'mail_sender',
            status: 'SUCCESS',
            input: { to: recipientEmail, subject },
            output: { messageId: info.messageId, response: info.response },
            executedAt: new Date()
          });
        } catch (mailErr) {
          console.error('[EMAIL WORKFLOW] Mail Sender Error:', mailErr.message);
          executionStatus = executionStatus === 'SUCCESS' ? 'PARTIAL_SUCCESS' : executionStatus;
          nodeLogs.push({
            nodeId: mailSenderNode.id,
            nodeName: mailSenderNode.data?.label || 'Mail Sender Node',
            nodeType: 'mail_sender',
            status: 'FAILED',
            input: { to: recipientEmail, subject },
            error: mailErr.message,
            executedAt: new Date()
          });
        }
      }

    } catch (err) {
      executionStatus = 'FAILED';
      globalErrorMessage = err.message;
    }

    // Update Workflow Execution Counters
    workflow.executionCount = (workflow.executionCount || 0) + 1;
    if (executionStatus === 'FAILED') {
      workflow.failedCount = (workflow.failedCount || 0) + 1;
      workflow.status = 'Error';
    } else {
      workflow.status = 'Active';
    }
    workflow.lastExecutionAt = new Date();
    await workflow.save();

    // Create Execution Log
    const logDoc = new EmailExecutionLog({
      userId,
      workflowId: workflow._id,
      workflowName: workflow.name,
      emailMessageId: emailData.messageId || '',
      senderEmail: emailData.senderEmail || '',
      senderName: emailData.senderName || '',
      subject: emailData.subject || '',
      extractedVariables: contextVars,
      nodeLogs,
      status: executionStatus,
      errorMessage: globalErrorMessage,
      executedAt: new Date()
    });

    await logDoc.save();

    if (io) {
      io.to(`user_${userId}`).emit('email_agent_log_created', logDoc);
    }

    console.log(`[EMAIL WORKFLOW] Workflow "${workflow.name}" completed with status: ${executionStatus}`);
    return logDoc;
  }
}

module.exports = new EmailWorkflowEngine();