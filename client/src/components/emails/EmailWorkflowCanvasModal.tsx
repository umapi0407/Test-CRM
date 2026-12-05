import React, { useState, useEffect, useCallback } from 'react';
import { fetchJsonWithCache } from '../../utils/clientCache';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  addEdge,
  Handle,
  Position,
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type Connection,
  type Edge,
  type Node,
  type EdgeProps,
  useReactFlow
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import {
  X,
  Save,
  Play,
  Trash2,
  Code,
  Mail,
  MessageSquare,
  Sparkles,
  Clock,
  Layers,
  Table,
  UploadCloud,
  FileCheck,
  GitBranch,
  Download,
  Upload
} from 'lucide-react';
import { CustomDropdown } from '../CustomDropdown';
import {
  exportEmailWorkflowAsJson,
  validateAndReadWorkflowJson
} from '../../utils/workflowJsonHandler';

interface EmailWorkflowCanvasModalProps {
  isOpen: boolean;
  onClose: () => void;
  workflow: any | null;
  accounts: any[];
  token: string;
  API_BASE: string;
  showToastMsg: (msg: string, type?: 'success' | 'error') => void;
  onSaved: () => void;
}

// Available Dynamic Variables for Autocomplete Picker
const AVAILABLE_VARIABLES = [
  { label: 'Customer Name', value: '{{customer_name}}', category: 'Code Node Output' },
  { label: 'Phone Number', value: '{{phone_number}}', category: 'Code Node Output' },
  { label: 'Product Name', value: '{{product_name}}', category: 'Code Node Output' },
  { label: 'Quantity', value: '{{quantity}}', category: 'Code Node Output' },
  { label: 'Sender Email', value: '{{sender_email}}', category: 'Email Trigger' },
  { label: 'Sender Name', value: '{{sender_name}}', category: 'Email Trigger' },
  { label: 'Email Subject', value: '{{subject}}', category: 'Email Trigger' },
  { label: 'Email Body', value: '{{email_body}}', category: 'Email Trigger' }
];

// -------------------------------------------------------------
// 1. CUSTOM DELETABLE EDGE COMPONENT (Interactive Delete Button)
// -------------------------------------------------------------

const DeletableEdgeComponent = ({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style = {},
  markerEnd
}: EdgeProps) => {
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition
  });

  const { setEdges } = useReactFlow();

  const onEdgeClick = (evt: React.MouseEvent) => {
    evt.stopPropagation();
    setEdges((edges) => edges.filter((e) => e.id !== id));
  };

  return (
    <>
      <BaseEdge path={edgePath} markerEnd={markerEnd} style={{ strokeWidth: 2, stroke: '#3b82f6', ...style }} />
      <EdgeLabelRenderer>
        <div
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            fontSize: 12,
            pointerEvents: 'all'
          }}
          className="nodrag nopan"
        >
          <button
            type="button"
            onClick={onEdgeClick}
            title="Delete Edge Connection"
            style={{
              width: '20px',
              height: '20px',
              borderRadius: '50%',
              backgroundColor: '#ef4444',
              color: '#fff',
              border: '2px solid #0f172a',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '12px',
              fontWeight: 'bold',
              lineHeight: 1,
              boxShadow: '0 2px 6px rgba(0,0,0,0.5)'
            }}
          >
            ×
          </button>
        </div>
      </EdgeLabelRenderer>
    </>
  );
};

const edgeTypes = {
  deletable: DeletableEdgeComponent,
  default: DeletableEdgeComponent
};

// -------------------------------------------------------------
// 2. CUSTOM REACT FLOW NODE COMPONENTS
// -------------------------------------------------------------

const TriggerNodeComponent = () => {
  return (
    <div style={{
      width: '260px',
      backgroundColor: '#0f172a',
      borderRadius: '12px',
      border: '2px solid #3b82f6',
      boxShadow: '0 8px 24px rgba(59,130,246,0.25)',
      overflow: 'hidden',
      color: '#fff',
      fontFamily: 'sans-serif'
    }}>
      <div style={{ backgroundColor: '#1d4ed8', padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 700 }}>
          <Mail size={16} /> Mail Get Trigger
        </div>
        <span style={{ fontSize: '10px', backgroundColor: 'rgba(255,255,255,0.2)', padding: '2px 6px', borderRadius: '4px' }}>Trigger</span>
      </div>
      <div style={{ padding: '12px 14px', fontSize: '11px', color: '#94a3b8' }}>
        Starts workflow automatically whenever a new email is received.
      </div>
      <Handle type="source" position={Position.Bottom} style={{ width: '10px', height: '10px', backgroundColor: '#3b82f6' }} />
    </div>
  );
};

const CodeNodeComponent = () => {
  return (
    <div style={{
      width: '260px',
      backgroundColor: '#0f172a',
      borderRadius: '12px',
      border: '2px solid #8b5cf6',
      boxShadow: '0 8px 24px rgba(139,92,246,0.25)',
      overflow: 'hidden',
      color: '#fff',
      fontFamily: 'sans-serif'
    }}>
      <Handle type="target" position={Position.Top} style={{ width: '10px', height: '10px', backgroundColor: '#8b5cf6' }} />
      <div style={{ backgroundColor: '#6d28d9', padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 700 }}>
          <Code size={16} /> Code Node (Extract Lead)
        </div>
      </div>
      <div style={{ padding: '12px 14px', fontSize: '11px', color: '#cbd5e1' }}>
        Extracts lead parameters (<code>customer_name</code>, <code>phone_number</code>, <code>product_name</code>).
      </div>
      <Handle type="source" position={Position.Bottom} style={{ width: '10px', height: '10px', backgroundColor: '#8b5cf6' }} />
    </div>
  );
};

const WhatsAppNodeComponent = ({ data }: any) => {
  const isTemplate = data.messageType === 'template';
  return (
    <div style={{
      width: '260px',
      backgroundColor: '#0f172a',
      borderRadius: '12px',
      border: '2px solid #10b981',
      boxShadow: '0 8px 24px rgba(16,185,129,0.25)',
      overflow: 'hidden',
      color: '#fff',
      fontFamily: 'sans-serif'
    }}>
      <Handle type="target" position={Position.Top} style={{ width: '10px', height: '10px', backgroundColor: '#10b981' }} />
      <div style={{ backgroundColor: '#047857', padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 700 }}>
          <MessageSquare size={16} /> Send WhatsApp
        </div>
        <span style={{ fontSize: '10px', backgroundColor: 'rgba(255,255,255,0.2)', padding: '2px 6px', borderRadius: '4px' }}>
          {isTemplate ? 'Template' : 'Text'}
        </span>
      </div>
      <div style={{ padding: '12px 14px', fontSize: '11px', color: '#94a3b8', display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <div>To: <strong style={{ color: '#34d399' }}>{data.phone_number || '{{phone_number}}'}</strong></div>
        {isTemplate ? (
          <div style={{ color: '#a7f3d0', fontWeight: 600 }}>
            📄 Template: {data.templateName || 'Selected Template'}
            {data.documentName && (
              <div style={{ fontSize: '10px', color: '#6ee7b7', marginTop: '2px' }}>
                📎 Doc: {data.documentName}
              </div>
            )}
          </div>
        ) : (
          <div style={{ color: '#cbd5e1', fontStyle: 'italic', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            "{data.messageBody || 'Custom message body'}"
          </div>
        )}
      </div>
      <Handle type="source" position={Position.Bottom} style={{ width: '10px', height: '10px', backgroundColor: '#10b981' }} />
    </div>
  );
};

const MailNodeComponent = ({ data }: any) => {
  return (
    <div style={{
      width: '260px',
      backgroundColor: '#0f172a',
      borderRadius: '12px',
      border: '2px solid #f97316',
      boxShadow: '0 8px 24px rgba(249,115,22,0.25)',
      overflow: 'hidden',
      color: '#fff',
      fontFamily: 'sans-serif'
    }}>
      <Handle type="target" position={Position.Top} style={{ width: '10px', height: '10px', backgroundColor: '#f97316' }} />
      <div style={{ backgroundColor: '#c2410c', padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 700 }}>
          <Mail size={16} /> Mail Sender Node
        </div>
      </div>
      <div style={{ padding: '12px 14px', fontSize: '11px', color: '#94a3b8', display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <div>To: <strong style={{ color: '#fb923c' }}>{data.to || '{{sender_email}}'}</strong></div>
        <div style={{ color: '#fdba74', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          Sub: {data.subject || 'Re: Enquiry'}
        </div>
      </div>
      <Handle type="source" position={Position.Bottom} style={{ width: '10px', height: '10px', backgroundColor: '#f97316' }} />
    </div>
  );
};

// Condition (If / Else) Node with DUAL OUT-EDGE HANDLES (True & False)
const ConditionNodeComponent = ({ data }: any) => {
  return (
    <div style={{
      width: '270px',
      backgroundColor: '#0f172a',
      borderRadius: '12px',
      border: '2px solid #f59e0b',
      boxShadow: '0 8px 24px rgba(245,158,11,0.35)',
      color: '#fff',
      fontFamily: 'sans-serif',
      position: 'relative'
    }}>
      {/* Input Handle (Top) */}
      <Handle
        type="target"
        position={Position.Top}
        style={{
          width: '14px',
          height: '14px',
          backgroundColor: '#f59e0b',
          border: '2px solid #0f172a',
          zIndex: 50,
          cursor: 'pointer'
        }}
      />

      {/* Header */}
      <div style={{
        backgroundColor: '#b45309',
        padding: '10px 14px',
        borderTopLeftRadius: '10px',
        borderTopRightRadius: '10px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 700 }}>
          <GitBranch size={16} /> Condition (If / Else)
        </div>
      </div>

      {/* Logic Summary */}
      <div style={{ padding: '12px 14px', fontSize: '11px', color: '#fde68a' }}>
        If <strong>{data.variable || '{{phone_number}}'}</strong> {data.operator || 'is_not_empty'} {data.value ? `"${data.value}"` : ''}
      </div>

      {/* Dual Branch Labels and Out Handles */}
      <div style={{
        padding: '10px 14px 14px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderTop: '1px solid rgba(255,255,255,0.08)'
      }}>
        {/* TRUE BRANCH OUT PORT */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ color: '#34d399', fontSize: '11px', fontWeight: 700 }}>✔ True</span>
          <div style={{ position: 'relative', width: '16px', height: '16px' }}>
            <Handle
              type="source"
              position={Position.Bottom}
              id="true"
              style={{
                width: '14px',
                height: '14px',
                backgroundColor: '#10b981',
                border: '2px solid #0f172a',
                borderRadius: '50%',
                position: 'absolute',
                top: 0,
                left: 0,
                zIndex: 50,
                cursor: 'pointer',
                boxShadow: '0 0 8px #10b981'
              }}
            />
          </div>
        </div>

        {/* FALSE BRANCH OUT PORT */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ color: '#f87171', fontSize: '11px', fontWeight: 700 }}>✖ False</span>
          <div style={{ position: 'relative', width: '16px', height: '16px' }}>
            <Handle
              type="source"
              position={Position.Bottom}
              id="false"
              style={{
                width: '14px',
                height: '14px',
                backgroundColor: '#ef4444',
                border: '2px solid #0f172a',
                borderRadius: '50%',
                position: 'absolute',
                top: 0,
                left: 0,
                zIndex: 50,
                cursor: 'pointer',
                boxShadow: '0 0 8px #ef4444'
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

const DelayNodeComponent = ({ data }: any) => {
  return (
    <div style={{
      width: '260px',
      backgroundColor: '#0f172a',
      borderRadius: '12px',
      border: '2px solid #38bdf8',
      boxShadow: '0 8px 24px rgba(56,189,248,0.25)',
      overflow: 'hidden',
      color: '#fff',
      fontFamily: 'sans-serif'
    }}>
      <Handle type="target" position={Position.Top} style={{ width: '10px', height: '10px', backgroundColor: '#38bdf8' }} />
      <div style={{ backgroundColor: '#0284c7', padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 700 }}>
          <Clock size={16} /> Delay / Wait
        </div>
      </div>
      <div style={{ padding: '12px 14px', fontSize: '11px', color: '#bae6fd' }}>
        Pause execution for <strong>{data.delayMins || 5} minutes</strong>.
      </div>
      <Handle type="source" position={Position.Bottom} style={{ width: '10px', height: '10px', backgroundColor: '#38bdf8' }} />
    </div>
  );
};

const SheetsNodeComponent = ({ data }: any) => {
  return (
    <div style={{
      width: '260px',
      backgroundColor: '#0f172a',
      borderRadius: '12px',
      border: '2px solid #14b8a6',
      boxShadow: '0 8px 24px rgba(20,184,166,0.25)',
      overflow: 'hidden',
      color: '#fff',
      fontFamily: 'sans-serif'
    }}>
      <Handle type="target" position={Position.Top} style={{ width: '10px', height: '10px', backgroundColor: '#14b8a6' }} />
      <div style={{ backgroundColor: '#0d9488', padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 700 }}>
          <Table size={16} /> Google Sheets
        </div>
      </div>
      <div style={{ padding: '12px 14px', fontSize: '11px', color: '#99f6e4' }}>
        Auto-insert lead row into Google Sheet: <strong>{data.tabName || 'Leads'}</strong>.
      </div>
      <Handle type="source" position={Position.Bottom} style={{ width: '10px', height: '10px', backgroundColor: '#14b8a6' }} />
    </div>
  );
};

const nodeTypes = {
  mail_get_trigger: TriggerNodeComponent,
  code_node: CodeNodeComponent,
  whatsapp_send_message: WhatsAppNodeComponent,
  mail_sender: MailNodeComponent,
  if_else: ConditionNodeComponent,
  delay_wait: DelayNodeComponent,
  google_sheets: SheetsNodeComponent
};

export const EmailWorkflowCanvasModal: React.FC<EmailWorkflowCanvasModalProps> = ({
  isOpen,
  onClose,
  workflow,
  accounts,
  token,
  API_BASE,
  showToastMsg,
  onSaved
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [emailAccountId, setEmailAccountId] = useState('');
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Available WhatsApp Templates from API
  const [templates, setTemplates] = useState<any[]>([]);

  // Scheduling State
  const [delayMins, setDelayMins] = useState(0);
  const [workingHoursOnly, setWorkingHoursOnly] = useState(false);
  const [retryCount, setRetryCount] = useState(1);
  const [activeSubTab, setActiveSubTab] = useState<'canvas' | 'scheduling'>('canvas');

  // Test Code Node Sample Input/Output Preview State
  const [sampleEmailInput, setSampleEmailInput] = useState(
    `From: Rahul Sharma <rahul.sharma@gmail.com>\nSubject: Enquiry for Laptop - IndiaMART\n\nName: Rahul Sharma\nMobile: 9876543210\nProduct: Dell XPS 15 Laptop\nQuantity: 5`
  );
  const [codePreviewResult, setCodePreviewResult] = useState<any | null>(null);

  // Fetch approved WhatsApp templates (shared via client cache)
  useEffect(() => {
    if (isOpen) {
      const endpoint = `${API_BASE}/templates`;
      fetchJsonWithCache(
        `templates:${endpoint}:${token}`,
        async () => {
          const res = await fetch(endpoint, {
            headers: { Authorization: `Bearer ${token}` }
          });
          return res.ok ? await res.json() : null;
        },
        60_000
      )
        .then((data) => {
          if (Array.isArray(data)) {
            setTemplates(data);
          } else if (data && data.success && Array.isArray(data.data)) {
            setTemplates(data.data);
          }
        })
        .catch(() => {});
    }
  }, [isOpen, API_BASE, token]);

  // Connect Edges handler (Creates deletable edge with red X icon)
  const onConnect = useCallback(
    (params: Connection) => setEdges((eds) => addEdge({ ...params, type: 'deletable', animated: true }, eds)),
    [setEdges]
  );

  const emailWfFileInputRef = React.useRef<HTMLInputElement>(null);

  const handleExportEmailWorkflow = () => {
    exportEmailWorkflowAsJson({ name, description, emailAccountId }, nodes, edges);
    showToastMsg(`Exported "${name || 'Email Workflow'}" as JSON`, 'success');
  };

  const handleImportEmailWorkflowFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    try {
      const parsedData = await validateAndReadWorkflowJson(file);
      const wf = parsedData.workflow;

      if (wf.name) setName(`${wf.name} (Imported)`);
      if (wf.description) setDescription(wf.description);
      if (wf.emailAccountId) setEmailAccountId(wf.emailAccountId);
      if (Array.isArray(wf.nodes)) setNodes(wf.nodes);
      if (Array.isArray(wf.edges)) setEdges(wf.edges);

      showToastMsg('Email Workflow JSON imported onto canvas successfully!', 'success');
    } catch (err: any) {
      showToastMsg(`Import Error: ${err.message}`, 'error');
    }
  };

  // Default flow initialization if workflow is empty
  useEffect(() => {
    if (workflow) {
      setName(workflow.name || '');
      setDescription(workflow.description || '');
      setEmailAccountId(workflow.emailAccountId?._id || workflow.emailAccountId || '');
      setDelayMins(workflow.scheduling?.delayMins || 0);
      setWorkingHoursOnly(workflow.scheduling?.workingHoursOnly || false);
      setRetryCount(workflow.scheduling?.retryCount || 1);

      const rawNodes = Array.isArray(workflow.nodes) ? workflow.nodes : Object.values(workflow.nodes || {});
      const rawEdges = Array.isArray(workflow.edges) ? workflow.edges : [];

      if (rawNodes.length > 0) {
        // Ensure edges have type 'deletable'
        const processedEdges = rawEdges.map((e: any) => ({ ...e, type: 'deletable', animated: true }));
        setNodes(rawNodes as Node[]);
        setEdges(processedEdges as Edge[]);
        setSelectedNodeId(rawNodes[0].id);
      } else {
        // Load Default Straight Vertical Flow (Mail Get Trigger -> Code -> WhatsApp -> Mail)
        const defaultNodesArr: Node[] = [
          {
            id: 'node-trigger-1',
            type: 'mail_get_trigger',
            position: { x: 320, y: 40 },
            data: { label: 'Mail Get Trigger', type: 'mail_get_trigger' }
          },
          {
            id: 'node-code-1',
            type: 'code_node',
            position: { x: 320, y: 180 },
            data: {
              label: 'Code Node (Extract Lead)',
              type: 'code_node',
              code: `// Extract lead parameters\nconst body = input.email_body || '';\nconst nameMatch = body.match(/Name\\s*:\\s*([^\\n]+)/i);\nconst phoneMatch = body.match(/Mobile\\s*:\\s*([0-9+ ]+)/i) || body.match(/([6-9][0-9]{9})/);\nconst prodMatch = body.match(/Product\\s*:\\s*([^\\n]+)/i);\n\noutput = {\n  customer_name: nameMatch ? nameMatch[1].trim() : (input.sender_name || 'Customer'),\n  phone_number: phoneMatch ? phoneMatch[1].replace(/\\D/g, '') : '',\n  product_name: prodMatch ? prodMatch[1].trim() : 'Product Enquiry'\n};`
            }
          },
          {
            id: 'node-wa-1',
            type: 'whatsapp_send_message',
            position: { x: 320, y: 320 },
            data: {
              label: 'WhatsApp Send Message',
              type: 'whatsapp_send_message',
              phone_number: '{{phone_number}}',
              messageType: 'text',
              messageBody: 'Hello {{customer_name}},\nThank you for your enquiry regarding {{product_name}}. Our sales team will contact you shortly.'
            }
          },
          {
            id: 'node-mail-1',
            type: 'mail_sender',
            position: { x: 320, y: 460 },
            data: {
              label: 'Mail Sender Node',
              type: 'mail_sender',
              to: '{{sender_email}}',
              subject: 'Re: {{subject}}',
              body: 'Hello {{customer_name}},\n\nWe received your enquiry for {{product_name}}. We will call you at {{phone_number}} shortly.'
            }
          }
        ];

        const defaultEdgesArr: Edge[] = [
          { id: 'e-trig-code', source: 'node-trigger-1', target: 'node-code-1', type: 'deletable', animated: true },
          { id: 'e-code-wa', source: 'node-code-1', target: 'node-wa-1', type: 'deletable', animated: true },
          { id: 'e-wa-mail', source: 'node-wa-1', target: 'node-mail-1', type: 'deletable', animated: true }
        ];

        setNodes(defaultNodesArr);
        setEdges(defaultEdgesArr);
        setSelectedNodeId('node-trigger-1');
      }
    }
  }, [workflow, setNodes, setEdges]);

  const selectedNode: any = nodes.find((n) => n.id === selectedNodeId);

  // Click on Node to select
  const onNodeClick = (_: any, node: Node) => {
    setSelectedNodeId(node.id);
  };

  if (!isOpen || !workflow) return null;

  // Variable Picker Insert Helper
  const insertVariableIntoField = (nodeId: string, fieldName: string, variableValue: string) => {
    setNodes((prev) =>
      prev.map((n) => {
        if (n.id === nodeId) {
          const currentVal = n.data?.[fieldName] || '';
          return {
            ...n,
            data: {
              ...n.data,
              [fieldName]: `${currentVal} ${variableValue}`.trim()
            }
          };
        }
        return n;
      })
    );
  };

  // Update Node Data
  const updateNodeData = (nodeId: string, key: string, value: any) => {
    setNodes((prev) =>
      prev.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, [key]: value } } : n))
    );
  };

  // Handle Document / File Upload for WhatsApp Template
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, nodeId: string) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const fileDataUrl = reader.result as string;
      updateNodeData(nodeId, 'documentUrl', fileDataUrl);
      updateNodeData(nodeId, 'documentName', file.name);
      showToastMsg(`Document "${file.name}" uploaded successfully!`, 'success');
    };
    reader.readAsDataURL(file);
  };

  // ADD NODE TO CANVAS (WITHOUT AUTOMATIC EDGES - User connects manually!)
  const handleAddNode = (type: string, position?: { x: number; y: number }) => {
    const newId = `node-${type}-${Date.now()}`;
    let newNodeData: any = { type, label: type };

    if (type === 'code_node') {
      newNodeData = {
        type: 'code_node',
        label: 'Code Node (Extract Lead)',
        code: `// Extract lead parameters\nconst body = input.email_body || '';\nconst nameMatch = body.match(/Name\\s*:\\s*([^\\n]+)/i);\nconst phoneMatch = body.match(/Mobile\\s*:\\s*([0-9+ ]+)/i) || body.match(/([6-9][0-9]{9})/);\nconst prodMatch = body.match(/Product\\s*:\\s*([^\\n]+)/i);\n\noutput = {\n  customer_name: nameMatch ? nameMatch[1].trim() : (input.sender_name || 'Customer'),\n  phone_number: phoneMatch ? phoneMatch[1].replace(/\\D/g, '') : '',\n  product_name: prodMatch ? prodMatch[1].trim() : 'Product Enquiry'\n};`
      };
    } else if (type === 'whatsapp_send_message') {
      newNodeData = {
        type: 'whatsapp_send_message',
        label: 'WhatsApp Send Message',
        phone_number: '{{phone_number}}',
        messageType: 'text',
        messageBody: 'Hello {{customer_name}},\nThank you for your enquiry regarding {{product_name}}. Our sales team will contact you shortly.'
      };
    } else if (type === 'mail_sender') {
      newNodeData = {
        type: 'mail_sender',
        label: 'Mail Sender Node',
        to: '{{sender_email}}',
        subject: 'Re: {{subject}}',
        body: 'Hello {{customer_name}},\n\nWe received your enquiry for {{product_name}}. We will call you at {{phone_number}} shortly.'
      };
    } else if (type === 'if_else') {
      newNodeData = {
        type: 'if_else',
        label: 'Condition (If / Else)',
        variable: '{{phone_number}}',
        operator: 'is_not_empty',
        value: ''
      };
    } else if (type === 'delay_wait') {
      newNodeData = {
        type: 'delay_wait',
        label: 'Delay / Wait',
        delayMins: 5
      };
    } else if (type === 'google_sheets') {
      newNodeData = {
        type: 'google_sheets',
        label: 'Google Sheets Sync',
        sheetId: '',
        tabName: 'Leads'
      };
    }

    const posX = position ? position.x : 620;
    const posY = position ? position.y : 180 + (nodes.length % 5) * 80;

    const newNode: Node = {
      id: newId,
      type: type,
      position: { x: posX, y: posY },
      data: newNodeData
    };

    // NO AUTOMATIC EDGES ARE ADDED! Placed cleanly on canvas for manual connection.
    setNodes((prev) => [...prev, newNode]);
    setSelectedNodeId(newId);
    showToastMsg(`Added ${newNodeData.label} to canvas. Connect handles to link.`, 'success');
  };

  // Delete Node
  const handleDeleteNode = (nodeId: string) => {
    if (nodeId.includes('trigger')) {
      showToastMsg('Cannot delete the Mail Get Trigger node.', 'error');
      return;
    }
    setNodes((prev) => prev.filter((n) => n.id !== nodeId));
    setEdges((prev) => prev.filter((e) => e.source !== nodeId && e.target !== nodeId));
    if (selectedNodeId === nodeId) {
      setSelectedNodeId(nodes[0]?.id || null);
    }
  };

  // Test Run Code Node Preview
  const handleTestCodeNode = () => {
    setCodePreviewResult(null);
    try {
      const codeStr = selectedNode?.data?.code || '';
      const input = {
        sender_name: 'Rahul Sharma',
        sender_email: 'rahul.sharma@gmail.com',
        subject: 'Enquiry for Laptop - IndiaMART',
        email_body: sampleEmailInput,
        received_at: new Date().toISOString()
      };

      const fullCode = `
        (function() {
          const input = ${JSON.stringify(input)};
          let output = {};
          ${codeStr}
          return typeof output === 'object' ? output : {};
        })();
      `;
      const evalFn = new Function(fullCode);
      const res = evalFn();
      setCodePreviewResult(res);
      showToastMsg('Code extraction test completed!', 'success');
    } catch (err: any) {
      showToastMsg(`Test Error: ${err.message}`, 'error');
    }
  };

  // Save Workflow
  const handleSaveWorkflow = async () => {
    if (!name) {
      showToastMsg('Workflow name is required.', 'error');
      return;
    }
    setIsSaving(true);
    try {
      const res = await fetch(`${API_BASE}/emails/workflows/${workflow._id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          name,
          description,
          emailAccountId,
          nodes,
          edges,
          scheduling: {
            delayMins,
            workingHoursOnly,
            retryCount
          }
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to save workflow.');
      }

      showToastMsg('Email Agent Workflow saved successfully!', 'success');
      onSaved();
      onClose();
    } catch (err: any) {
      showToastMsg(err.message, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // Drag and drop onto ReactFlow Canvas
  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const type = e.dataTransfer.getData('application/reactflow');
    if (type) {
      handleAddNode(type);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0,0,0,0.85)',
        backdropFilter: 'blur(6px)',
        zIndex: 10000,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden'
      }}
    >
      {/* Top Bar Navigation */}
      <div
        style={{
          height: '56px',
          backgroundColor: '#ffffff',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 20px',
          color: '#0f172a'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Sparkles size={20} style={{ color: '#2563eb' }} />
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Email Agent Name..."
              style={{
                background: 'transparent',
                border: 'none',
                color: '#0f172a',
                fontSize: '15px',
                fontWeight: 700,
                outline: 'none'
              }}
            />
          </div>

          <div style={{ display: 'flex', gap: '4px', backgroundColor: '#f1f5f9', padding: '3px', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
            <button
              onClick={() => setActiveSubTab('canvas')}
              style={{
                padding: '4px 14px',
                fontSize: '12px',
                borderRadius: '4px',
                border: 'none',
                backgroundColor: activeSubTab === 'canvas' ? '#2563eb' : 'transparent',
                color: activeSubTab === 'canvas' ? '#ffffff' : '#64748b',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Canvas & Builder
            </button>
            <button
              onClick={() => setActiveSubTab('scheduling')}
              style={{
                padding: '4px 14px',
                fontSize: '12px',
                borderRadius: '4px',
                border: 'none',
                backgroundColor: activeSubTab === 'scheduling' ? '#2563eb' : 'transparent',
                color: activeSubTab === 'scheduling' ? '#ffffff' : '#64748b',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Scheduling & Options
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <input
            type="file"
            ref={emailWfFileInputRef}
            accept=".json"
            onChange={handleImportEmailWorkflowFile}
            style={{ display: 'none' }}
          />
          <button
            onClick={() => emailWfFileInputRef.current?.click()}
            title="Import workflow from JSON file"
            style={{
              padding: '7px 14px',
              fontSize: '12px',
              backgroundColor: '#f1f5f9',
              color: '#334155',
              border: '1px solid #cbd5e1',
              borderRadius: '6px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <Upload size={14} /> Import JSON
          </button>
          <button
            onClick={handleExportEmailWorkflow}
            title="Export workflow as JSON file"
            style={{
              padding: '7px 14px',
              fontSize: '12px',
              backgroundColor: '#f1f5f9',
              color: '#334155',
              border: '1px solid #cbd5e1',
              borderRadius: '6px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <Download size={14} /> Export JSON
          </button>
          <button
            onClick={handleSaveWorkflow}
            disabled={isSaving}
            style={{
              padding: '7px 18px',
              fontSize: '12px',
              backgroundColor: '#2563eb',
              color: '#fff',
              border: 'none',
              borderRadius: '6px',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              boxShadow: '0 4px 12px rgba(16,185,129,0.3)'
            }}
          >
            <Save size={14} /> {isSaving ? 'Saving...' : 'Save Agent'}
          </button>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#9ca3af', cursor: 'pointer', padding: '6px' }}>
            <X size={20} />
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      {activeSubTab === 'scheduling' ? (
        <div style={{ flex: 1, backgroundColor: 'var(--bg-main, #f4eee7)', padding: '30px', overflowY: 'auto' }}>
          <div style={{ maxWidth: '640px', margin: '0 auto', backgroundColor: '#ffffff', padding: '24px', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(0,0,0,0.04)', display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <h3 style={{ margin: 0, fontSize: '16px', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Clock size={18} style={{ color: '#0284c7' }} /> Agent Execution Scheduling & Options
            </h3>

            <div>
              <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                Execution Delay (Minutes)
              </label>
              <input
                type="number"
                min="0"
                value={delayMins}
                onChange={(e) => setDelayMins(parseInt(e.target.value) || 0)}
                style={{ width: '100%', padding: '10px', borderRadius: '6px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', color: '#0f172a', fontSize: '13px' }}
              />
              <span style={{ fontSize: '11px', color: '#64748b', marginTop: '4px', display: 'block' }}>
                Set to 0 to run immediately when a new email arrives.
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
              <div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: '#0f172a' }}>Working Hours Filter</div>
                <div style={{ fontSize: '11px', color: '#64748b' }}>Only trigger WhatsApp and emails during business operating hours (9 AM - 7 PM).</div>
              </div>
              <input
                type="checkbox"
                checked={workingHoursOnly}
                onChange={(e) => setWorkingHoursOnly(e.target.checked)}
                style={{ width: '18px', height: '18px', cursor: 'pointer' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                Retry Count On Error
              </label>
              <select
                value={retryCount}
                onChange={(e) => setRetryCount(parseInt(e.target.value))}
                style={{ width: '100%', padding: '10px', borderRadius: '6px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', color: '#0f172a', fontSize: '13px' }}
              >
                <option value={0}>No Retry (Fail immediately)</option>
                <option value={1}>1 Retry</option>
                <option value={2}>2 Retries</option>
                <option value={3}>3 Retries</option>
              </select>
            </div>
          </div>
        </div>
      ) : (
        <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
          {/* ─── LEFT SIDEBAR: NODE BLOCKS PALETTE ─── */}
          <div style={{
            width: '260px',
            backgroundColor: '#fbf9f5',
            borderRight: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            overflowY: 'auto',
            padding: '16px 12px'
          }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: '12px', paddingLeft: '4px' }}>
              Node Blocks
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {/* Condition (If) Block */}
              <div
                draggable
                onDragStart={(e) => e.dataTransfer.setData('application/reactflow', 'if_else')}
                onClick={() => handleAddNode('if_else')}
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid #fde68a',
                  borderRadius: '10px',
                  padding: '12px',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '4px' }}>
                  <div style={{ width: '28px', height: '28px', borderRadius: '6px', backgroundColor: '#fef3c7', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#d97706' }}>
                    <GitBranch size={16} />
                  </div>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>Condition (If)</span>
                </div>
                <div style={{ fontSize: '11px', color: '#64748b', paddingLeft: '38px' }}>
                  Logics, comparison check
                </div>
              </div>

              {/* Code Node (JS) */}
              <div
                draggable
                onDragStart={(e) => e.dataTransfer.setData('application/reactflow', 'code_node')}
                onClick={() => handleAddNode('code_node')}
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid #ddd6fe',
                  borderRadius: '10px',
                  padding: '12px',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '4px' }}>
                  <div style={{ width: '28px', height: '28px', borderRadius: '6px', backgroundColor: '#f3e8ff', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#7c3aed' }}>
                    <Code size={16} />
                  </div>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>Code Node (JS)</span>
                </div>
                <div style={{ fontSize: '11px', color: '#64748b', paddingLeft: '38px' }}>
                  Extract parameters & script
                </div>
              </div>

              {/* Send WhatsApp */}
              <div
                draggable
                onDragStart={(e) => e.dataTransfer.setData('application/reactflow', 'whatsapp_send_message')}
                onClick={() => handleAddNode('whatsapp_send_message')}
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid #bbf7d0',
                  borderRadius: '10px',
                  padding: '12px',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '4px' }}>
                  <div style={{ width: '28px', height: '28px', borderRadius: '6px', backgroundColor: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#16a34a' }}>
                    <MessageSquare size={16} />
                  </div>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>Send WhatsApp</span>
                </div>
                <div style={{ fontSize: '11px', color: '#64748b', paddingLeft: '38px' }}>
                  Template or text message
                </div>
              </div>

              {/* Mail Sender Node */}
              <div
                draggable
                onDragStart={(e) => e.dataTransfer.setData('application/reactflow', 'mail_sender')}
                onClick={() => handleAddNode('mail_sender')}
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid #fed7aa',
                  borderRadius: '10px',
                  padding: '12px',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '4px' }}>
                  <div style={{ width: '28px', height: '28px', borderRadius: '6px', backgroundColor: '#ffedd5', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ea580c' }}>
                    <Mail size={16} />
                  </div>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>Send Email</span>
                </div>
                <div style={{ fontSize: '11px', color: '#64748b', paddingLeft: '38px' }}>
                  Automated email response
                </div>
              </div>

              {/* Delay / Wait */}
              <div
                draggable
                onDragStart={(e) => e.dataTransfer.setData('application/reactflow', 'delay_wait')}
                onClick={() => handleAddNode('delay_wait')}
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid #bae6fd',
                  borderRadius: '10px',
                  padding: '12px',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '4px' }}>
                  <div style={{ width: '28px', height: '28px', borderRadius: '6px', backgroundColor: '#e0f2fe', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0284c7' }}>
                    <Clock size={16} />
                  </div>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>Delay / Wait</span>
                </div>
                <div style={{ fontSize: '11px', color: '#64748b', paddingLeft: '38px' }}>
                  Timed pause & simulation
                </div>
              </div>

              {/* Google Sheets Sync */}
              <div
                draggable
                onDragStart={(e) => e.dataTransfer.setData('application/reactflow', 'google_sheets')}
                onClick={() => handleAddNode('google_sheets')}
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid #99f6e4',
                  borderRadius: '10px',
                  padding: '12px',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '4px' }}>
                  <div style={{ width: '28px', height: '28px', borderRadius: '6px', backgroundColor: '#ccfbf1', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0d9488' }}>
                    <Table size={16} />
                  </div>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>Google Sheets</span>
                </div>
                <div style={{ fontSize: '11px', color: '#64748b', paddingLeft: '38px' }}>
                  Insert lead row automatically
                </div>
              </div>
            </div>

            <div style={{ marginTop: 'auto', paddingTop: '16px', borderTop: '1px solid #e2e8f0', fontSize: '11px', color: '#64748b' }}>
              💡 <strong>Tip:</strong> Drag onto canvas or click a block to add it. Connect handles manually. Click the red <strong>×</strong> on any line to delete a connection.
            </div>
          </div>

          {/* ─── CENTER: REACTFLOW CANVAS (Interactive Graph) ─── */}
          <div
            style={{ flex: 1, backgroundColor: '#f5efe6', position: 'relative' }}
            onDragOver={onDragOver}
            onDrop={onDrop}
          >
            <ReactFlow
              nodes={nodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeClick={onNodeClick}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              fitView
              attributionPosition="bottom-right"
              style={{ backgroundColor: '#f5efe6' }}
            >
              <Background color="#cbd5e1" gap={20} size={1} />
              <Controls style={{ backgroundColor: '#ffffff', border: '1px solid #cbd5e1', color: '#0f172a', borderRadius: '8px' }} />
              <MiniMap style={{ backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '8px' }} nodeColor={() => '#2563eb'} />
            </ReactFlow>
          </div>

          {/* ─── RIGHT SIDEBAR: NODE CONFIGURATION DRAWER ─── */}
          <div style={{ width: '400px', backgroundColor: '#fbf9f5', borderLeft: '1px solid #e2e8f0', padding: '20px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {!selectedNode ? (
              <div style={{ margin: 'auto', color: '#64748b', fontSize: '13px', textAlign: 'center' }}>
                <Layers size={36} style={{ marginBottom: '8px', opacity: 0.4 }} />
                <div>Click on a node block in the canvas to configure properties.</div>
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2e8f0', paddingBottom: '12px', marginBottom: '4px' }}>
                  <div>
                    <h4 style={{ margin: 0, fontSize: '15px', color: '#0f382c', fontWeight: 700 }}>
                      Configure Node
                    </h4>
                    <span style={{ fontSize: '11px', color: '#64748b' }}>ID: {selectedNode.id}</span>
                  </div>
                  {selectedNode.type !== 'mail_get_trigger' && (
                    <button
                      type="button"
                      onClick={() => handleDeleteNode(selectedNode.id)}
                      style={{ padding: '6px 10px', backgroundColor: 'rgba(239,68,68,0.15)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.3)', borderRadius: '6px', cursor: 'pointer', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}
                    >
                      <Trash2 size={13} /> Delete Node
                    </button>
                  )}
                </div>

                {/* Mail Get Trigger Config */}
                {(selectedNode.type === 'mail_get_trigger' || selectedNode.data?.type === 'mail_get_trigger') && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                        Select Connected Email Account
                      </label>
                      <CustomDropdown
                        value={emailAccountId}
                        onChange={(e) => setEmailAccountId(e.target.value)}
                        options={[
                          { value: '', label: 'All Connected Email Accounts' },
                          ...accounts.map((acc) => ({ value: acc._id, label: `${acc.accountName} (${acc.email})` }))
                        ]}
                      />
                    </div>

                    <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', padding: '12px', borderRadius: '8px', fontSize: '11px', color: '#64748b', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <strong style={{ color: '#0284c7' }}>Available Downstream Variables:</strong>
                      <div>• <code>{"{{sender_name}}"}</code> - Sender Display Name</div>
                      <div>• <code>{"{{sender_email}}"}</code> - Sender Email Address</div>
                      <div>• <code>{"{{subject}}"}</code> - Email Subject</div>
                      <div>• <code>{"{{email_body}}"}</code> - Full Raw Email Text</div>
                    </div>
                  </div>
                )}

                {/* Condition (If/Else) Config */}
                {(selectedNode.type === 'if_else' || selectedNode.data?.type === 'if_else') && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                        Variable to Check *
                      </label>
                      <input
                        type="text"
                        value={selectedNode.data?.variable || ''}
                        onChange={(e) => updateNodeData(selectedNode.id, 'variable', e.target.value)}
                        placeholder="e.g. {{phone_number}}"
                        style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', color: '#0f172a', fontSize: '12px', boxSizing: 'border-box' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                        Comparison Operator *
                      </label>
                      <CustomDropdown
                        value={selectedNode.data?.operator || 'is_not_empty'}
                        onChange={(e) => updateNodeData(selectedNode.id, 'operator', e.target.value)}
                        options={[
                          { value: 'is_not_empty', label: 'Is Not Empty (Value exists)' },
                          { value: 'contains', label: 'Contains String' },
                          { value: 'equals', label: 'Equals Exactly' },
                          { value: 'does_not_contain', label: 'Does Not Contain' },
                          { value: 'starts_with', label: 'Starts With' }
                        ]}
                      />
                    </div>

                    {selectedNode.data?.operator !== 'is_not_empty' && (
                      <div>
                        <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                          Target Value *
                        </label>
                        <input
                          type="text"
                          value={selectedNode.data?.value || ''}
                          onChange={(e) => updateNodeData(selectedNode.id, 'value', e.target.value)}
                          placeholder="e.g. Laptop"
                          style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', color: '#0f172a', fontSize: '12px', boxSizing: 'border-box' }}
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* JS Code Node Config */}
                {(selectedNode.type === 'code_node' || selectedNode.data?.type === 'code_node') && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                        JavaScript Lead Extraction Script
                      </label>
                      <textarea
                        rows={9}
                        value={selectedNode.data?.code || ''}
                        onChange={(e) => updateNodeData(selectedNode.id, 'code', e.target.value)}
                        style={{ width: '100%', fontFamily: 'monospace', fontSize: '12px', padding: '10px', borderRadius: '6px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', color: '#0f172a', boxSizing: 'border-box' }}
                      />
                    </div>

                    {/* Test Code Playground */}
                    <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', padding: '14px', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <div style={{ fontSize: '12px', fontWeight: 700, color: '#0f172a', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>Test Extraction</span>
                        <button
                          type="button"
                          onClick={handleTestCodeNode}
                          style={{ padding: '4px 12px', fontSize: '11px', backgroundColor: '#7c3aed', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}
                        >
                          <Play size={12} /> Run Test
                        </button>
                      </div>

                      <textarea
                        rows={4}
                        placeholder="Paste sample email text..."
                        value={sampleEmailInput}
                        onChange={(e) => setSampleEmailInput(e.target.value)}
                        style={{ width: '100%', fontSize: '11px', padding: '8px 10px', borderRadius: '6px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', color: '#0f172a', boxSizing: 'border-box', minHeight: '90px', resize: 'vertical' }}
                      />

                      {codePreviewResult && (
                        <div style={{ fontSize: '11px', backgroundColor: '#f8fafc', border: '1px solid #bbf7d0', padding: '10px 12px', borderRadius: '6px', color: '#0f172a', maxHeight: '280px', overflowY: 'auto' }}>
                          <strong style={{ color: '#15803d', display: 'block', marginBottom: '4px' }}>Extracted Result:</strong>
                          <pre style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: 'monospace', fontSize: '11px', color: '#16a34a' }}>
                            {typeof codePreviewResult === 'object' ? JSON.stringify(codePreviewResult, null, 2) : String(codePreviewResult)}
                          </pre>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* WhatsApp Send Message Config */}
                {(selectedNode.type === 'whatsapp_send_message' || selectedNode.data?.type === 'whatsapp_send_message') && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                        Recipient Phone Number *
                      </label>
                      <input
                        type="text"
                        value={selectedNode.data?.phone_number || ''}
                        onChange={(e) => updateNodeData(selectedNode.id, 'phone_number', e.target.value)}
                        placeholder="e.g. {{phone_number}}"
                        style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', color: '#0f172a', fontSize: '12px', boxSizing: 'border-box' }}
                      />
                    </div>

                    {/* Message Type Selector (Custom vs WhatsApp Template) */}
                    <div>
                      <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                        WhatsApp Send Mode
                      </label>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', backgroundColor: '#f1f5f9', padding: '4px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                        <button
                          type="button"
                          onClick={() => updateNodeData(selectedNode.id, 'messageType', 'text')}
                          style={{
                            padding: '6px 10px', fontSize: '11px', fontWeight: 600, borderRadius: '6px', border: 'none',
                            backgroundColor: selectedNode.data?.messageType !== 'template' ? '#10b981' : 'transparent',
                            color: selectedNode.data?.messageType !== 'template' ? '#fff' : '#64748b', cursor: 'pointer'
                          }}
                        >
                          💬 Custom Text
                        </button>
                        <button
                          type="button"
                          onClick={() => updateNodeData(selectedNode.id, 'messageType', 'template')}
                          style={{
                            padding: '6px 10px', fontSize: '11px', fontWeight: 600, borderRadius: '6px', border: 'none',
                            backgroundColor: selectedNode.data?.messageType === 'template' ? '#10b981' : 'transparent',
                            color: selectedNode.data?.messageType === 'template' ? '#fff' : '#64748b', cursor: 'pointer'
                          }}
                        >
                          📄 WA Template
                        </button>
                      </div>
                    </div>

                    {/* Custom Text Mode */}
                    {selectedNode.data?.messageType !== 'template' ? (
                      <>
                        <div>
                          <label style={{ display: 'block', fontSize: '11px', color: '#64748b', marginBottom: '4px', fontWeight: 600 }}>Insert Variable</label>
                          <CustomDropdown
                            value=""
                            placeholder="+ Select Variable to insert into Message Body..."
                            onChange={(e) => {
                              if (e.target.value) {
                                insertVariableIntoField(selectedNode.id, 'messageBody', e.target.value);
                              }
                            }}
                            options={AVAILABLE_VARIABLES.map((v) => ({
                              value: v.value,
                              label: `${v.label} (${v.value})`
                            }))}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>Message Content</label>
                          <textarea
                            rows={5}
                            value={selectedNode.data?.messageBody || ''}
                            onChange={(e) => updateNodeData(selectedNode.id, 'messageBody', e.target.value)}
                            placeholder="Hello {{customer_name}}, thank you for your enquiry..."
                            style={{ width: '100%', padding: '10px', borderRadius: '6px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', color: '#0f172a', fontSize: '12px', boxSizing: 'border-box' }}
                          />
                        </div>
                      </>
                    ) : (
                      /* WhatsApp Template Mode with Document Upload Option */
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                            Select Approved WhatsApp Template *
                          </label>
                          <CustomDropdown
                            value={selectedNode.data?.templateName || ''}
                            placeholder="-- Choose WhatsApp Template --"
                            onChange={(e) => {
                              const tName = e.target.value;
                              updateNodeData(selectedNode.id, 'templateName', tName);
                              const tObj = templates.find((t) => t.name === tName);
                              if (tObj) {
                                updateNodeData(selectedNode.id, 'templateId', tObj._id);
                                updateNodeData(selectedNode.id, 'languageCode', tObj.language || 'en');
                              }
                            }}
                            options={templates.map((tmpl) => ({
                              value: tmpl.name,
                              label: `${tmpl.name} (${tmpl.language || 'en'})`
                            }))}
                          />
                        </div>

                        {/* Document Upload Option for Template Header */}
                        <div style={{ backgroundColor: '#ffffff', padding: '12px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                          <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#0f172a', marginBottom: '6px' }}>
                            Attach Header Document / Media (PDF, Doc, Image)
                          </label>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <label style={{
                              padding: '8px 14px', backgroundColor: '#10b981', color: '#fff',
                              borderRadius: '6px', fontSize: '11px', fontWeight: 700, cursor: 'pointer',
                              display: 'flex', alignItems: 'center', gap: '6px'
                            }}>
                              <UploadCloud size={14} /> Upload File
                              <input
                                type="file"
                                accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
                                onChange={(e) => handleFileUpload(e, selectedNode.id)}
                                style={{ display: 'none' }}
                              />
                            </label>
                            {selectedNode.data?.documentName ? (
                              <div style={{ fontSize: '11px', color: '#10b981', display: 'flex', alignItems: 'center', gap: '4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>
                                <FileCheck size={14} /> {selectedNode.data.documentName}
                              </div>
                            ) : (
                              <span style={{ fontSize: '11px', color: '#64748b' }}>No file attached</span>
                            )}
                          </div>
                        </div>

                        {/* Template Body Parameters */}
                        <div>
                          <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                            Template Dynamic Parameters (Comma separated)
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. {{customer_name}}, {{product_name}}"
                            value={Array.isArray(selectedNode.data?.templateParams) ? selectedNode.data.templateParams.join(', ') : selectedNode.data?.templateParams || ''}
                            onChange={(e) => updateNodeData(selectedNode.id, 'templateParams', e.target.value.split(',').map((s: string) => s.trim()))}
                            style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', color: '#0f172a', fontSize: '12px', boxSizing: 'border-box' }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Mail Sender Node Config */}
                {(selectedNode.type === 'mail_sender' || selectedNode.data?.type === 'mail_sender') && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>To Email Address *</label>
                      <input
                        type="text"
                        value={selectedNode.data?.to || ''}
                        onChange={(e) => updateNodeData(selectedNode.id, 'to', e.target.value)}
                        placeholder="e.g. {{sender_email}}"
                        style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', color: '#0f172a', fontSize: '12px', boxSizing: 'border-box' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>Subject *</label>
                      <input
                        type="text"
                        value={selectedNode.data?.subject || ''}
                        onChange={(e) => updateNodeData(selectedNode.id, 'subject', e.target.value)}
                        placeholder="e.g. Re: {{subject}}"
                        style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', color: '#0f172a', fontSize: '12px', boxSizing: 'border-box' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '11px', color: '#64748b', marginBottom: '4px', fontWeight: 600 }}>Insert Dynamic Variable</label>
                      <CustomDropdown
                        value=""
                        placeholder="+ Select Variable to insert into Email Body..."
                        onChange={(e) => {
                          if (e.target.value) {
                            insertVariableIntoField(selectedNode.id, 'body', e.target.value);
                          }
                        }}
                        options={AVAILABLE_VARIABLES.map((v) => ({
                          value: v.value,
                          label: `${v.label} (${v.value})`
                        }))}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>Email Body</label>
                      <textarea
                        rows={6}
                        value={selectedNode.data?.body || ''}
                        onChange={(e) => updateNodeData(selectedNode.id, 'body', e.target.value)}
                        placeholder="Hello {{customer_name}},\n\nThank you for your enquiry for {{product_name}}..."
                        style={{ width: '100%', padding: '10px', borderRadius: '6px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', color: '#0f172a', fontSize: '12px', boxSizing: 'border-box' }}
                      />
                    </div>
                  </div>
                )}

                {/* Delay Node Config */}
                {(selectedNode.type === 'delay_wait' || selectedNode.data?.type === 'delay_wait') && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                        Delay Duration (Minutes)
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={selectedNode.data?.delayMins || 5}
                        onChange={(e) => updateNodeData(selectedNode.id, 'delayMins', parseInt(e.target.value) || 1)}
                        style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', color: '#0f172a', fontSize: '12px' }}
                      />
                    </div>
                  </div>
                )}

                {/* Google Sheets Config */}
                {(selectedNode.type === 'google_sheets' || selectedNode.data?.type === 'google_sheets') && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                        Google Sheet ID
                      </label>
                      <input
                        type="text"
                        placeholder="Spreadsheet ID..."
                        value={selectedNode.data?.sheetId || ''}
                        onChange={(e) => updateNodeData(selectedNode.id, 'sheetId', e.target.value)}
                        style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', color: '#0f172a', fontSize: '12px', boxSizing: 'border-box' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                        Sheet Tab Name
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Leads"
                        value={selectedNode.data?.tabName || 'Leads'}
                        onChange={(e) => updateNodeData(selectedNode.id, 'tabName', e.target.value)}
                        style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', color: '#0f172a', fontSize: '12px', boxSizing: 'border-box' }}
                      />
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
