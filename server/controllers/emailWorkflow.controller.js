const { EmailWorkflow, EmailExecutionLog, EmailAccount } = require('../models');

class EmailWorkflowController {
  // Get all email workflows for logged in user
  async getWorkflows(req, res) {
    try {
      const workflows = await EmailWorkflow.find({ userId: req.userId })
        .populate('emailAccountId', 'accountName email provider status')
        .sort({ createdAt: -1 });

      return res.json({ success: true, data: workflows });
    } catch (err) {
      console.error('[EMAIL WORKFLOW] Error fetching workflows:', err.message);
      return res.status(500).json({ error: err.message });
    }
  }

  // Create new email workflow agent
  async createWorkflow(req, res) {
    try {
      const { name, description, emailAccountId, scheduling } = req.body;
      if (!name) {
        return res.status(400).json({ error: 'Workflow/Agent name is required' });
      }

      // Default sample nodes for new Email Agent
      const defaultNodes = [
        {
          id: 'node-trigger-1',
          type: 'mail_get_trigger',
          position: { x: 250, y: 50 },
          data: { label: 'Mail Get Trigger', type: 'mail_get_trigger', description: 'Triggers on new email' }
        },
        {
          id: 'node-code-2',
          type: 'code_node',
          position: { x: 250, y: 180 },
          data: {
            label: 'Code Node (Extract Lead)',
            type: 'code_node',
            code: `// Sample IndiaMART Lead Parser\nconst body = input.email_body || '';\nconst nameMatch = body.match(/Name\\s*:\\s*([^\\n]+)/i);\nconst phoneMatch = body.match(/Mobile\\s*:\\s*([0-9+ ]+)/i) || body.match(/([6-9][0-9]{9})/);\nconst prodMatch = body.match(/Product\\s*:\\s*([^\\n]+)/i);\n\noutput = {\n  customer_name: nameMatch ? nameMatch[1].trim() : (input.sender_name || 'Customer'),\n  phone_number: phoneMatch ? phoneMatch[1].replace(/\\D/g, '') : '',\n  product_name: prodMatch ? prodMatch[1].trim() : 'Product Enquiry'\n};`
          }
        },
        {
          id: 'node-wa-3',
          type: 'whatsapp_send_message',
          position: { x: 100, y: 320 },
          data: {
            label: 'WhatsApp Send Message',
            type: 'whatsapp_send_message',
            phone_number: '{{phone_number}}',
            messageBody: 'Hello {{customer_name}},\nThank you for your enquiry regarding {{product_name}}. Our sales team will contact you shortly.'
          }
        },
        {
          id: 'node-mail-4',
          type: 'mail_sender',
          position: { x: 400, y: 320 },
          data: {
            label: 'Mail Sender Node',
            type: 'mail_sender',
            to: '{{sender_email}}',
            subject: 'Re: Thank you for your enquiry',
            body: 'Hello {{customer_name}},\n\nWe have received your enquiry for {{product_name}}. We will call you at {{phone_number}} shortly.'
          }
        }
      ];

      const defaultEdges = [
        { id: 'e1-2', source: 'node-trigger-1', target: 'node-code-2', animated: true },
        { id: 'e2-3', source: 'node-code-2', target: 'node-wa-3', animated: true },
        { id: 'e2-4', source: 'node-code-2', target: 'node-mail-4', animated: true }
      ];

      const newWorkflow = new EmailWorkflow({
        userId: req.userId,
        name,
        description: description || 'Email Agent Workflow',
        emailAccountId: emailAccountId || null,
        status: 'Active',
        isActive: true,
        nodes: defaultNodes,
        edges: defaultEdges,
        scheduling: scheduling || { delayMins: 0, workingHoursOnly: false, retryCount: 1 }
      });

      await newWorkflow.save();

      return res.json({
        success: true,
        message: 'Email Agent Workflow created successfully!',
        data: newWorkflow
      });
    } catch (err) {
      console.error('[EMAIL WORKFLOW] Error creating workflow:', err.message);
      return res.status(500).json({ error: err.message });
    }
  }

  // Save / Update Workflow Nodes, Edges & Settings
  async updateWorkflow(req, res) {
    try {
      const { name, description, emailAccountId, nodes, edges, isActive, status, scheduling } = req.body;
      const wf = await EmailWorkflow.findOne({ _id: req.params.id, userId: req.userId });

      if (!wf) {
        return res.status(404).json({ error: 'Email Agent Workflow not found' });
      }

      if (name !== undefined) wf.name = name;
      if (description !== undefined) wf.description = description;
      if (emailAccountId !== undefined) wf.emailAccountId = emailAccountId || null;
      if (nodes !== undefined) wf.nodes = nodes;
      if (edges !== undefined) wf.edges = edges;
      if (isActive !== undefined) {
        wf.isActive = isActive;
        wf.status = isActive ? 'Active' : 'Paused';
      }
      if (status !== undefined) wf.status = status;
      if (scheduling !== undefined) wf.scheduling = scheduling;

      await wf.save();

      return res.json({
        success: true,
        message: 'Email Agent Workflow saved successfully!',
        data: wf
      });
    } catch (err) {
      console.error('[EMAIL WORKFLOW] Error updating workflow:', err.message);
      return res.status(500).json({ error: err.message });
    }
  }

  // Duplicate an Email Workflow
  async duplicateWorkflow(req, res) {
    try {
      const original = await EmailWorkflow.findOne({ _id: req.params.id, userId: req.userId });
      if (!original) {
        return res.status(404).json({ error: 'Original workflow not found' });
      }

      const duplicate = new EmailWorkflow({
        userId: req.userId,
        emailAccountId: original.emailAccountId,
        name: `${original.name} (Copy)`,
        description: original.description,
        status: 'Draft',
        isActive: false,
        nodes: original.nodes,
        edges: original.edges,
        scheduling: original.scheduling,
        executionCount: 0,
        failedCount: 0
      });

      await duplicate.save();

      return res.json({
        success: true,
        message: 'Workflow duplicated successfully',
        data: duplicate
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  // Delete an Email Workflow
  async deleteWorkflow(req, res) {
    try {
      const wf = await EmailWorkflow.findOneAndDelete({ _id: req.params.id, userId: req.userId });
      if (!wf) {
        return res.status(404).json({ error: 'Workflow not found' });
      }
      return res.json({ success: true, message: 'Workflow deleted successfully' });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  // Toggle Active / Paused Status
  async toggleWorkflowActive(req, res) {
    try {
      const wf = await EmailWorkflow.findOne({ _id: req.params.id, userId: req.userId });
      if (!wf) {
        return res.status(404).json({ error: 'Workflow not found' });
      }

      wf.isActive = !wf.isActive;
      wf.status = wf.isActive ? 'Active' : 'Paused';
      await wf.save();

      return res.json({
        success: true,
        message: `Workflow ${wf.isActive ? 'activated' : 'paused'} successfully`,
        data: wf
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  // Get Execution History Logs for Email Agent Workflows
  async getWorkflowLogs(req, res) {
    try {
      const { workflowId } = req.query;
      const query = { userId: req.userId };
      if (workflowId) {
        query.workflowId = workflowId;
      }

      const logs = await EmailExecutionLog.find(query)
        .sort({ executedAt: -1 })
        .limit(100);

      return res.json({ success: true, data: logs });
    } catch (err) {
      console.error('[EMAIL WORKFLOW LOGS] Error:', err.message);
      return res.status(500).json({ error: err.message });
    }
  }
}

module.exports = new EmailWorkflowController();
