/**
 * Universal Utility for Exporting and Importing Workflows/Agents as JSON files.
 * Supports:
 * - WhatsApp Workflows (WorkflowsPanel)
 * - Visual AI Agents / Flows (AiNodePanel)
 * - Email Canvas Workflows (EmailWorkflowCanvasModal)
 */

export interface ExportedWorkflowSchema {
  $schema: string;
  version: string;
  type: 'whatsapp_workflow' | 'ai_agent' | 'email_workflow';
  exportedAt: string;
  workflow: {
    id?: string;
    name: string;
    trigger?: string;
    isActive?: boolean;
    type?: string;
    description?: string;
    nodes: any;
    edges?: any;
    flowSettings?: any;
    [key: string]: any;
  };
}

/**
 * Downloads data as a formatted JSON file
 */
export function downloadJsonFile(data: object, filename: string): void {
  const jsonStr = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.json') ? filename : `${filename}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Exports a WhatsApp CRM Workflow object to a JSON file
 */
export function exportWhatsAppWorkflowAsJson(workflow: any): void {
  const name = workflow.name || 'whatsapp-workflow';
  const cleanName = name.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  const timestamp = new Date().toISOString().split('T')[0];

  const exportPayload: ExportedWorkflowSchema = {
    $schema: 'whatsapp-crm/workflow-v1',
    version: '1.0.0',
    type: 'whatsapp_workflow',
    exportedAt: new Date().toISOString(),
    workflow: {
      name: workflow.name,
      trigger: workflow.trigger || '',
      triggerRules: workflow.triggerRules || [],
      isActive: workflow.isActive ?? true,
      type: workflow.type || 'bot',
      nodes: workflow.nodes || {},
    }
  };

  downloadJsonFile(exportPayload, `whatsapp_workflow_${cleanName}_${timestamp}.json`);
}

/**
 * Exports an AI Agent / Visual AI Flow object to a JSON file
 */
export function exportAiAgentAsJson(flow: any, nodes: any[], edges: any[]): void {
  const name = flow?.name || 'ai-agent-flow';
  const cleanName = name.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  const timestamp = new Date().toISOString().split('T')[0];

  const exportPayload: ExportedWorkflowSchema = {
    $schema: 'whatsapp-crm/ai-agent-v1',
    version: '1.0.0',
    type: 'ai_agent',
    exportedAt: new Date().toISOString(),
    workflow: {
      id: flow?._id,
      name: flow?.name || 'AI Agent Flow',
      description: flow?.description || '',
      isActive: flow?.isActive ?? true,
      triggerKeywords: flow?.triggerKeywords || [],
      systemPrompt: flow?.systemPrompt || '',
      nodes,
      edges,
    }
  };

  downloadJsonFile(exportPayload, `ai_agent_${cleanName}_${timestamp}.json`);
}

/**
 * Exports an Email Workflow object to a JSON file
 */
export function exportEmailWorkflowAsJson(workflow: any, nodes: any[], edges: any[]): void {
  const name = workflow?.name || 'email-workflow';
  const cleanName = name.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  const timestamp = new Date().toISOString().split('T')[0];

  const exportPayload: ExportedWorkflowSchema = {
    $schema: 'whatsapp-crm/email-workflow-v1',
    version: '1.0.0',
    type: 'email_workflow',
    exportedAt: new Date().toISOString(),
    workflow: {
      name: workflow?.name || 'Email Workflow',
      description: workflow?.description || '',
      emailAccountId: workflow?.emailAccountId || '',
      nodes,
      edges,
    }
  };

  downloadJsonFile(exportPayload, `email_workflow_${cleanName}_${timestamp}.json`);
}

/**
 * Validates and reads an imported JSON file strictly.
 * Rejects non-JSON files and invalid workflow schemas.
 */
export function validateAndReadWorkflowJson(file: File): Promise<ExportedWorkflowSchema> {
  return new Promise((resolve, reject) => {
    // 1. File Extension & MIME Check
    const fileName = file.name.toLowerCase();
    if (!fileName.endsWith('.json')) {
      return reject(new Error('Invalid file type. Only .json workflow files are allowed.'));
    }

    const reader = new FileReader();

    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        if (!text || !text.trim()) {
          return reject(new Error('The uploaded file is empty.'));
        }

        const parsed = JSON.parse(text);

        // 2. Format / Schema validation
        let workflowData = parsed;
        
        // Handle wrapped schema format vs raw workflow export
        if (parsed.workflow) {
          workflowData = parsed;
        } else if (parsed.nodes) {
          // Wrap legacy / plain export into schema structure
          workflowData = {
            $schema: 'whatsapp-crm/generic-v1',
            version: '1.0.0',
            type: Array.isArray(parsed.nodes) ? 'ai_agent' : 'whatsapp_workflow',
            exportedAt: new Date().toISOString(),
            workflow: parsed
          };
        } else {
          return reject(new Error('Invalid workflow format. File does not contain valid "nodes" or "workflow" configuration.'));
        }

        const wf = workflowData.workflow;
        if (!wf || !wf.nodes) {
          return reject(new Error('Invalid workflow schema: Missing "nodes" element.'));
        }

        // Validate nodes structure
        if (typeof wf.nodes !== 'object') {
          return reject(new Error('Invalid workflow schema: "nodes" must be an array or dictionary object.'));
        }

        resolve(workflowData);
      } catch (err: any) {
        reject(new Error(`Failed to parse JSON file: ${err.message || 'Invalid JSON syntax'}`));
      }
    };

    reader.onerror = () => {
      reject(new Error('Failed to read the file from disk.'));
    };

    reader.readAsText(file);
  });
}
