import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  useNodesState,
  useEdgesState,
  addEdge,
  Handle,
  Position,
  type Connection,
  type Node
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import '../modules/workflows/styles/workflows.css';
import {
  Sparkles,
  MessageSquare,
  Send,
  Save,
  Play,
  RotateCcw,
  Eye,
  Cpu,
  Info,
  Clock,
  ListFilter,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Plus,
  Trash2,
  ArrowLeft,
  Database,
  FileSpreadsheet,
  RefreshCw,
  GitFork,
  Download,
  Upload,
  Mic,
  Volume2,
  ChevronDown,
  Check
} from 'lucide-react';
import {
  exportAiAgentAsJson,
  validateAndReadWorkflowJson
} from '../utils/workflowJsonHandler';

interface AiNodePanelProps {
  token: string;
  API_BASE: string;
  showToastMsg: (msg: string, type: 'success' | 'error' | 'info') => void;
}

// -------------------------------------------------------------
// REUSABLE CUSTOM DROPDOWN COMPONENT
// -------------------------------------------------------------
interface DropdownOption {
  value: string;
  label: string;
  icon?: React.ReactNode;
  description?: string;
}

interface CustomDropdownSelectProps {
  value: string;
  onChange: (val: string) => void;
  options: DropdownOption[];
  placeholder?: string;
}

const CustomDropdownSelect: React.FC<CustomDropdownSelectProps> = ({ value, onChange, options, placeholder = 'Select option...' }) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as globalThis.Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selectedOpt = options.find(o => o.value === value) || options[0];

  return (
    <div ref={dropdownRef} style={{ position: 'relative', width: '100%' }}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 12px',
          background: 'var(--bg-input, #ffffff)',
          border: isOpen ? '1.5px solid #10b981' : '1px solid var(--border-color, #cbd5e1)',
          borderRadius: '8px',
          color: 'var(--text-main, #0f172a)',
          fontSize: '12px',
          fontWeight: 500,
          cursor: 'pointer',
          outline: 'none',
          boxShadow: isOpen ? '0 0 0 3px rgba(16, 185, 129, 0.15)' : '0 1px 2px rgba(0,0,0,0.05)',
          transition: 'all 0.15s ease'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', overflow: 'hidden' }}>
          {selectedOpt?.icon && <span style={{ display: 'flex', alignItems: 'center' }}>{selectedOpt.icon}</span>}
          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: 600 }}>{selectedOpt?.label || placeholder}</span>
        </div>
        <ChevronDown size={14} style={{ transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s ease', color: '#64748b', flexShrink: 0 }} />
      </button>

      {isOpen && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 99999,
            background: 'var(--bg-card, #ffffff)',
            border: '1px solid var(--border-color, #cbd5e1)',
            borderRadius: '8px',
            boxShadow: '0 10px 25px -5px rgba(0,0,0,0.15), 0 8px 10px -6px rgba(0,0,0,0.1)',
            padding: '4px',
            maxHeight: '220px',
            overflowY: 'auto'
          }}
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <div
                key={opt.value}
                onClick={() => {
                  onChange(opt.value);
                  setIsOpen(false);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '8px 10px',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  background: isSelected ? 'rgba(16, 185, 129, 0.1)' : 'transparent',
                  color: isSelected ? '#059669' : 'var(--text-main, #0f172a)',
                  fontSize: '12px',
                  fontWeight: isSelected ? 600 : 400,
                  transition: 'background 0.1s ease',
                  margin: '2px 0'
                }}
                onMouseEnter={(e) => {
                  if (!isSelected) e.currentTarget.style.background = 'rgba(0,0,0,0.04)';
                }}
                onMouseLeave={(e) => {
                  if (!isSelected) e.currentTarget.style.background = 'transparent';
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {opt.icon && <span>{opt.icon}</span>}
                  <div>
                    <div style={{ fontWeight: 500 }}>{opt.label}</div>
                    {opt.description && <div style={{ fontSize: '10px', color: '#64748b', marginTop: '2px' }}>{opt.description}</div>}
                  </div>
                </div>
                {isSelected && <Check size={14} style={{ color: '#10b981', flexShrink: 0 }} />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// -------------------------------------------------------------
// 1. CUSTOM NODE COMPONENT FOR WHATSAPP TRIGGER
// -------------------------------------------------------------
const TriggerNodeComponent = ({ data }: any) => {
  return (
    <div className="custom-ai-node trigger-node" style={{ minWidth: '220px' }}>
      <div className="custom-node-header trigger-header">
        <div className="custom-node-title">
          <MessageSquare size={14} />
          <span>{data.label || 'WhatsApp Trigger'}</span>
        </div>
        <span className="custom-node-badge">Trigger</span>
      </div>
      <div className="custom-node-body">
        <p style={{ margin: '0 0 8px 0', fontSize: '10px', color: 'var(--text-muted)', lineHeight: '1.4' }}>
          Outputs available to downstream nodes:
        </p>
        <div className="badge-container">
          <span className="mono-badge">wa_id</span>
          <span className="mono-badge">name</span>
          <span className="mono-badge">message</span>
        </div>
      </div>
      <Handle type="source" position={Position.Right} id="trigger-out" style={{ background: '#22c55e', width: '8px', height: '8px', right: '-4px' }} />
    </div>
  );
};

// -------------------------------------------------------------
// 2. CUSTOM NODE COMPONENT FOR AI LLM COMPLETION
// -------------------------------------------------------------
const AiLlmNodeComponent = ({ data }: any) => {
  const provider = data.provider || 'gemini';
  return (
    <div className="custom-ai-node ai-llm-node" style={{ minWidth: '240px', position: 'relative' }}>
      <Handle type="target" position={Position.Left} id="llm-in" style={{ background: '#8b5cf6', width: '8px', height: '8px', left: '-4px' }} />
      <div className="custom-node-header ai-header">
        <div className="custom-node-title">
          <Sparkles size={14} />
          <span>{data.label || 'AI / LLM Node'}</span>
        </div>
        <span className="custom-node-badge">AI Node</span>
      </div>
      <div className="custom-node-body" style={{ paddingBottom: '32px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', marginBottom: '4px' }}>
          <span style={{ color: 'var(--text-muted)' }}>Provider:</span>
          <span style={{ fontWeight: 'bold', color: '#c084fc', textTransform: 'capitalize' }}>{provider}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', marginBottom: '4px' }}>
          <span style={{ color: 'var(--text-muted)' }}>Model:</span>
          <span style={{ fontFamily: 'monospace', color: 'var(--text-main)' }}>{data.model || 'gemini-1.5-flash'}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', marginTop: '8px', paddingTop: '8px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
          <span style={{ color: 'var(--text-muted)' }}>Output:</span>
          <span style={{ fontFamily: 'monospace', color: '#c084fc', background: 'rgba(139,92,246,0.1)', padding: '1px 5px', borderRadius: '4px', border: '1px solid rgba(139,92,246,0.2)', fontSize: '9.5px' }}>
            {`{{${data.outputKey || 'ai_response'}}}`}
          </span>
        </div>
      </div>

      {/* Bottom handles section container */}
      <div className="node-ports-footer" style={{
        display: 'flex',
        justifyContent: 'space-around',
        alignItems: 'center',
        padding: '2px 0',
        background: '#f8fafc',
        borderTop: '1px solid #e2e8f0',
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        height: '24px'
      }}>
        {/* Port 1: Chat Model */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative', flex: 1, height: '100%' }}>
          <Handle
            type="target"
            position={Position.Bottom}
            id="chat-model"
            style={{
              background: '#475569',
              width: '8px',
              height: '8px',
              transform: 'rotate(45deg)',
              borderRadius: '0px',
              bottom: '14px',
              border: '1px solid rgba(255,255,255,0.2)'
            }}
          />
          <span style={{ fontSize: '8px', color: 'var(--text-muted)', position: 'absolute', bottom: '0px' }}>Chat Model*</span>
        </div>

        {/* Port 2: Memory */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative', flex: 1, height: '100%' }}>
          <Handle
            type="target"
            position={Position.Bottom}
            id="memory"
            style={{
              background: '#a78bfa',
              width: '8px',
              height: '8px',
              transform: 'rotate(45deg)',
              borderRadius: '0px',
              bottom: '14px',
              border: '1px solid rgba(255,255,255,0.2)'
            }}
          />
          <span style={{ fontSize: '8px', color: '#c084fc', position: 'absolute', bottom: '0px', fontWeight: 'bold' }}>Memory</span>
        </div>

        {/* Port 3: Tool */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative', flex: 1, height: '100%' }}>
          <Handle
            type="target"
            position={Position.Bottom}
            id="tool"
            style={{
              background: '#475569',
              width: '8px',
              height: '8px',
              transform: 'rotate(45deg)',
              borderRadius: '0px',
              bottom: '14px',
              border: '1px solid rgba(255,255,255,0.2)'
            }}
          />
          <span style={{ fontSize: '8px', color: 'var(--text-muted)', position: 'absolute', bottom: '0px' }}>Tool</span>
        </div>
      </div>

      <Handle type="source" position={Position.Right} id="llm-out" style={{ background: '#8b5cf6', width: '8px', height: '8px', right: '-4px' }} />
    </div>
  );
};

// -------------------------------------------------------------
// 3. CUSTOM NODE COMPONENT FOR WHATSAPP SEND MESSAGE
// -------------------------------------------------------------
const WhatsappSendNodeComponent = ({ data }: any) => {
  return (
    <div className="custom-ai-node send-node" style={{ minWidth: '220px' }}>
      <Handle type="target" position={Position.Left} id="send-in" style={{ background: '#3b82f6', width: '8px', height: '8px', left: '-4px' }} />
      <div className="custom-node-header send-header">
        <div className="custom-node-title">
          <Send size={14} />
          <span>{data.label || 'WhatsApp Send'}</span>
        </div>
        <span className="custom-node-badge">Outbox</span>
      </div>
      <div className="custom-node-body">
        <div style={{ fontSize: '10.5px', marginBottom: '4px' }}>
          <span style={{ color: 'var(--text-muted)' }}>To: </span>
          <span style={{ fontFamily: 'monospace', color: 'var(--text-main)' }}>{data.phone || '{{wa_id}}'}</span>
        </div>
        <div style={{ fontSize: '10.5px', color: '#475569', fontStyle: 'italic', background: '#f8fafc', padding: '6px', borderRadius: '6px', marginTop: '6px', border: '1px solid #cbd5e1', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {data.body || 'Configure message body...'}
        </div>
      </div>
    </div>
  );
};

// -------------------------------------------------------------
// 4. CUSTOM NODE COMPONENT FOR SIMPLE MEMORY
// -------------------------------------------------------------
const SimpleMemoryNodeComponent = ({ data }: any) => {
  return (
    <div className="custom-ai-node memory-node-circle" style={{
      width: '80px',
      height: '80px',
      borderRadius: '50%',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'rgba(15, 23, 42, 0.95)',
      border: '2px solid #a78bfa',
      boxShadow: '0 8px 24px rgba(167, 139, 250, 0.25)',
      position: 'relative'
    }}>
      <Handle
        type="source"
        position={Position.Top}
        id="memory-out"
        style={{
          background: '#a78bfa',
          width: '8px',
          height: '8px',
          transform: 'rotate(45deg)',
          borderRadius: '0px',
          top: '-4px'
        }}
      />
      <div style={{ color: '#a78bfa', marginBottom: '4px' }}>
        <Database size={22} />
      </div>
      <div style={{ fontSize: '9px', fontWeight: 'bold', color: '#fff', textAlign: 'center', maxWidth: '70px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {data.label || 'Simple Memory'}
      </div>
    </div>
  );
};

const GoogleSheetsNodeComponent = ({ data }: any) => {
  const sheetName = data.googleSheets?.sheetName || 'Not configured';
  const operation = data.googleSheets?.operation || 'both';
  const opLabel = operation === 'read' ? 'Read / Lookup' : operation === 'write' ? 'Append / Write' : 'Read & Write';
  const opColor = operation === 'read' ? '#38bdf8' : operation === 'write' ? '#f59e0b' : '#10b981';

  return (
    <div className="custom-ai-node sheets-node" style={{ minWidth: '220px', position: 'relative' }}>
      <Handle
        type="source"
        position={Position.Top}
        id="sheets-out"
        style={{
          background: '#10b981',
          width: '8px',
          height: '8px',
          transform: 'rotate(45deg)',
          borderRadius: '0px',
          top: '-4px',
          border: '1px solid rgba(255,255,255,0.2)'
        }}
      />
      <div className="custom-node-header sheets-header">
        <div className="custom-node-title">
          <FileSpreadsheet size={14} style={{ color: '#10b981' }} />
          <span>{data.label || 'Google Sheets'}</span>
        </div>
        <span className="custom-node-badge" style={{ background: `${opColor}22`, color: opColor, border: `1px solid ${opColor}44` }}>
          {opLabel}
        </span>
      </div>
      <div className="custom-node-body">
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', marginBottom: '4px' }}>
          <span style={{ color: 'var(--text-muted)' }}>Sheet Tab:</span>
          <span style={{ fontWeight: 'bold', color: '#10b981' }}>{sheetName}</span>
        </div>
        {operation !== 'write' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '9.5px', color: '#38bdf8', marginTop: '2px' }}>
            <span>🔍 AI Sheet Lookup Active</span>
          </div>
        )}
      </div>
    </div>
  );
};

const MongoDBAtlasNodeComponent = ({ data }: any) => {
  const collection = data.mongoDbAtlas?.collection || 'Not configured';
  const operation = data.mongoDbAtlas?.operation || 'read';
  const opLabel = operation === 'read' ? 'Retrieve Docs' : operation === 'write' ? 'Insert Docs' : 'Read & Write';
  const opColor = operation === 'read' ? '#38bdf8' : operation === 'write' ? '#f59e0b' : '#10b981';

  return (
    <div className="custom-ai-node mongodb-node" style={{ minWidth: '230px', position: 'relative' }}>
      <Handle
        type="source"
        position={Position.Top}
        id="mongodb-out"
        style={{
          background: '#10b981',
          width: '8px',
          height: '8px',
          transform: 'rotate(45deg)',
          borderRadius: '0px',
          top: '-4px',
          border: '1px solid rgba(255,255,255,0.2)'
        }}
      />
      <div className="custom-node-header mongodb-header" style={{ borderBottom: '1px solid rgba(16, 185, 129, 0.2)' }}>
        <div className="custom-node-title">
          <Database size={14} style={{ color: '#10b981' }} />
          <span>{data.label || 'MongoDB Atlas'}</span>
        </div>
        <span className="custom-node-badge" style={{ background: `${opColor}22`, color: opColor, border: `1px solid ${opColor}44` }}>
          {opLabel}
        </span>
      </div>
      <div className="custom-node-body">
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', marginBottom: '4px' }}>
          <span style={{ color: 'var(--text-muted)' }}>Collection:</span>
          <span style={{ fontWeight: 'bold', color: '#10b981' }}>{collection}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '9.5px', color: '#10b981', marginTop: '2px' }}>
          <span>🍃 MongoDB Vector Store Active</span>
        </div>
      </div>
    </div>
  );
};

const OpenAiVisionNodeComponent = ({ data }: any) => {
  return (
    <div className="custom-ai-node vision-node" style={{ minWidth: '230px', borderLeft: '4px solid #a855f7', position: 'relative' }}>
      <Handle type="target" position={Position.Left} id="vision-in" style={{ background: '#a855f7', width: '8px', height: '8px', left: '-4px' }} />
      <div className="custom-node-header vision-header" style={{ background: 'rgba(168, 85, 247, 0.15)', borderBottom: '1px solid rgba(168, 85, 247, 0.2)' }}>
        <div className="custom-node-title" style={{ color: '#c084fc' }}>
          <Eye size={14} />
          <span>{data.label || 'OpenAI Vision'}</span>
        </div>
        <span className="custom-node-badge" style={{ background: 'rgba(168,85,247,0.2)', color: '#c084fc', border: '1px solid rgba(168,85,247,0.3)' }}>Vision AI</span>
      </div>
      <div className="custom-node-body" style={{ padding: '10px 12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', marginBottom: '4px' }}>
          <span style={{ color: 'var(--text-muted)' }}>Model:</span>
          <span style={{ fontFamily: 'monospace', color: '#c084fc', fontWeight: 'bold' }}>{data.model || 'gpt-4o-mini'}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', marginBottom: '4px' }}>
          <span style={{ color: 'var(--text-muted)' }}>Image Source:</span>
          <span style={{ color: '#38bdf8', fontSize: '9.5px' }}>
            {data.imageUrlSource === 'custom_url' ? 'Custom URL' : 'Auto WhatsApp'}
          </span>
        </div>
        <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontStyle: 'italic', background: 'rgba(0,0,0,0.25)', padding: '6px', borderRadius: '6px', marginTop: '6px', border: '1px solid rgba(255,255,255,0.04)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {data.prompt || 'Analyze image...'}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', marginTop: '8px', paddingTop: '6px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
          <span style={{ color: 'var(--text-muted)' }}>Output:</span>
          <span style={{ fontFamily: 'monospace', color: '#c084fc', background: 'rgba(168,85,247,0.1)', padding: '1px 5px', borderRadius: '4px', border: '1px solid rgba(168,85,247,0.2)', fontSize: '9.5px' }}>
            {`{{${data.outputKey || 'vision_response'}}}`}
          </span>
        </div>
      </div>
      <Handle type="source" position={Position.Right} id="vision-out" style={{ background: '#a855f7', width: '8px', height: '8px', right: '-4px' }} />
    </div>
  );
};

// -------------------------------------------------------------
// 7. CUSTOM NODE COMPONENT FOR IF / ELSE CONDITION
// -------------------------------------------------------------
const IfElseNodeComponent = ({ data }: any) => {
  return (
    <div className="custom-ai-node ifelse-node" style={{ minWidth: '220px', borderLeft: '4px solid #f59e0b', position: 'relative' }}>
      <Handle type="target" position={Position.Left} id="ifelse-in" style={{ background: '#f59e0b', width: '8px', height: '8px', left: '-4px' }} />
      <div className="custom-node-header ifelse-header" style={{ background: 'rgba(245, 158, 11, 0.15)', borderBottom: '1px solid rgba(245, 158, 11, 0.2)' }}>
        <div className="custom-node-title" style={{ color: '#fbbf24' }}>
          <GitFork size={14} />
          <span>{data.label || 'If / Else Node'}</span>
        </div>
        <span className="custom-node-badge" style={{ background: 'rgba(245,158,11,0.2)', color: '#fbbf24', border: '1px solid rgba(245,158,11,0.3)' }}>Condition</span>
      </div>
      <div className="custom-node-body" style={{ padding: '10px 12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', marginBottom: '4px' }}>
          <span style={{ color: 'var(--text-muted)' }}>Variable:</span>
          <span style={{ fontFamily: 'monospace', color: '#fbbf24', fontWeight: 'bold' }}>{data.variable || '{{message}}'}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', marginBottom: '4px' }}>
          <span style={{ color: 'var(--text-muted)' }}>Condition:</span>
          <span style={{ color: '#38bdf8', fontSize: '9.5px' }}>
            {data.conditionType || 'contains'} "{data.value || ''}"
          </span>
        </div>
      </div>
      {/* True Handle (Top Right) */}
      <div style={{ position: 'absolute', right: '-4px', top: '24px', display: 'flex', alignItems: 'center', gap: '4px' }}>
        <span style={{ fontSize: '8px', color: '#22c55e', fontWeight: 'bold', marginRight: '8px' }}>True</span>
        <Handle type="source" position={Position.Right} id="true" style={{ background: '#22c55e', width: '8px', height: '8px', right: '0px' }} />
      </div>
      {/* False Handle (Bottom Right) */}
      <div style={{ position: 'absolute', right: '-4px', bottom: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}>
        <span style={{ fontSize: '8px', color: '#ef4444', fontWeight: 'bold', marginRight: '8px' }}>False</span>
        <Handle type="source" position={Position.Right} id="false" style={{ background: '#ef4444', width: '8px', height: '8px', right: '0px' }} />
      </div>
    </div>
  );
};

// -------------------------------------------------------------
// 8. CUSTOM NODE COMPONENT FOR VOICE STT (WHISPER)
// -------------------------------------------------------------
const VoiceSttNodeComponent = ({ data }: any) => {
  return (
    <div className="custom-ai-node stt-node" style={{ minWidth: '230px', borderLeft: '4px solid #06b6d4', position: 'relative' }}>
      <Handle type="target" position={Position.Left} id="stt-in" style={{ background: '#06b6d4', width: '8px', height: '8px', left: '-4px' }} />
      <div className="custom-node-header stt-header" style={{ background: 'rgba(6, 182, 212, 0.15)', borderBottom: '1px solid rgba(6, 182, 212, 0.2)' }}>
        <div className="custom-node-title" style={{ color: '#22d3ee' }}>
          <Mic size={14} />
          <span>{data.label || 'Voice STT (Whisper)'}</span>
        </div>
        <span className="custom-node-badge" style={{ background: 'rgba(6,182,212,0.2)', color: '#22d3ee', border: '1px solid rgba(6,182,212,0.3)' }}>Whisper AI</span>
      </div>
      <div className="custom-node-body" style={{ padding: '10px 12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', marginBottom: '4px' }}>
          <span style={{ color: 'var(--text-muted)' }}>Model:</span>
          <span style={{ fontFamily: 'monospace', color: '#22d3ee', fontWeight: 'bold' }}>{data.model || 'whisper-1'}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', marginBottom: '4px' }}>
          <span style={{ color: 'var(--text-muted)' }}>Language:</span>
          <span style={{ color: '#38bdf8', fontSize: '9.5px' }}>{data.language || 'Auto Detect'}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', marginTop: '8px', paddingTop: '6px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
          <span style={{ color: 'var(--text-muted)' }}>Output Var:</span>
          <span style={{ fontFamily: 'monospace', color: '#22d3ee', background: 'rgba(6,182,212,0.1)', padding: '1px 5px', borderRadius: '4px', border: '1px solid rgba(6,182,212,0.2)', fontSize: '9.5px' }}>
            {`{{${data.outputKey || 'transcribed_text'}}}`}
          </span>
        </div>
      </div>
      <Handle type="source" position={Position.Right} id="stt-out" style={{ background: '#06b6d4', width: '8px', height: '8px', right: '-4px' }} />
    </div>
  );
};

// -------------------------------------------------------------
// 9. CUSTOM NODE COMPONENT FOR TEXT-TO-SPEECH (TTS)
// -------------------------------------------------------------
const VoiceTtsNodeComponent = ({ data }: any) => {
  return (
    <div className="custom-ai-node tts-node" style={{ minWidth: '230px', borderLeft: '4px solid #ec4899', position: 'relative' }}>
      <Handle type="target" position={Position.Left} id="tts-in" style={{ background: '#ec4899', width: '8px', height: '8px', left: '-4px' }} />
      <div className="custom-node-header tts-header" style={{ background: 'rgba(236, 72, 153, 0.15)', borderBottom: '1px solid rgba(236, 72, 153, 0.2)' }}>
        <div className="custom-node-title" style={{ color: '#f472b6' }}>
          <Volume2 size={14} />
          <span>{data.label || 'Text-to-Speech (TTS)'}</span>
        </div>
        <span className="custom-node-badge" style={{ background: 'rgba(236,72,153,0.2)', color: '#f472b6', border: '1px solid rgba(236,72,153,0.3)' }}>TTS Voice</span>
      </div>
      <div className="custom-node-body" style={{ padding: '10px 12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', marginBottom: '4px' }}>
          <span style={{ color: 'var(--text-muted)' }}>Voice Persona:</span>
          <span style={{ fontFamily: 'monospace', color: '#f472b6', fontWeight: 'bold', textTransform: 'capitalize' }}>{data.voice || 'alloy'}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', marginBottom: '4px' }}>
          <span style={{ color: 'var(--text-muted)' }}>Model & Speed:</span>
          <span style={{ color: '#38bdf8', fontSize: '9.5px' }}>{data.model || 'tts-1'} ({data.speed || 1.0}x)</span>
        </div>
        <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontStyle: 'italic', background: 'rgba(0,0,0,0.25)', padding: '6px', borderRadius: '6px', marginTop: '6px', border: '1px solid rgba(255,255,255,0.04)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {data.sourceText || '{{ai_response}}'}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', marginTop: '8px', paddingTop: '6px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
          <span style={{ color: 'var(--text-muted)' }}>Send as Voice Note:</span>
          <span style={{ color: '#22c55e', fontWeight: 'bold', fontSize: '9.5px' }}>Enabled</span>
        </div>
      </div>
      <Handle type="source" position={Position.Right} id="tts-out" style={{ background: '#ec4899', width: '8px', height: '8px', right: '-4px' }} />
    </div>
  );
};

const nodeTypes = {
  whatsapp_trigger: TriggerNodeComponent,
  ai_llm: AiLlmNodeComponent,
  whatsapp_send: WhatsappSendNodeComponent,
  simple_memory: SimpleMemoryNodeComponent,
  google_sheets: GoogleSheetsNodeComponent,
  mongodb_atlas: MongoDBAtlasNodeComponent,
  openai_vision: OpenAiVisionNodeComponent,
  if_else: IfElseNodeComponent,
  voice_stt: VoiceSttNodeComponent,
  voice_tts: VoiceTtsNodeComponent
};

export const AiNodePanel: React.FC<AiNodePanelProps> = ({
  token,
  API_BASE,
  showToastMsg
}) => {
  // Navigation tabs state ('editor' | 'history')
  const [activeView, setActiveView] = useState<'editor' | 'history'>('editor');

  // Canvas / Editor State
  const [nodes, setNodes, onNodesChange] = useNodesState<any>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<any>([]);
  const [isActive, setIsActive] = useState(false);
  const [selectedNode, setSelectedNode] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Testing AI Node Completion States
  const [showApiKey, setShowApiKey] = useState(false);
  const [testMessage, setTestMessage] = useState('Hello, tell me a quick joke!');
  const [testOutput, setTestOutput] = useState('');
  const [isTesting, setIsTesting] = useState(false);

  // Testing WhatsApp Send Node States
  const [testPhone, setTestPhone] = useState('919876543210');
  const [testBody, setTestBody] = useState('Hello from visual send node!');
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [sendTestOutput, setSendTestOutput] = useState('');

  // Testing Webhook Trigger Node States
  const [simMessage, setSimMessage] = useState('Hello, CRM testing AI flow!');
  const [isSimulating, setIsSimulating] = useState(false);

  // MongoDB Connection Modal & Testing State
  const [showMongoModal, setShowMongoModal] = useState(false);
  const [isTestingMongo, setIsTestingMongo] = useState(false);

  // Execution History State
  const [history, setHistory] = useState<any[]>([]);
  const [selectedLog, setSelectedLog] = useState<any | null>(null);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);

  // Active Selected Node inside History Viewer log debug (trigger | ai_llm | whatsapp_send)
  const [activeHistoryNode, setActiveHistoryNode] = useState<string>('trigger');
  const [activeHistoryNodeId, setActiveHistoryNodeId] = useState<string | null>(null);

  // Track if test states were populated from a historical copy event
  const [hasCopiedFromLog, setHasCopiedFromLog] = useState(false);

  // Pinned execution log data for n8n split column JSON views
  const [copiedLogData, setCopiedLogData] = useState<any | null>(null);

  // React Flow instance for fitting the canvas viewport dynamically
  const [reactFlowInstance, setReactFlowInstance] = useState<any>(null);

  // Multiple Visual AI Agents/Flows state
  const [flowsList, setFlowsList] = useState<any[]>([]);
  const [currentFlowId, setCurrentFlowId] = useState<string | null>(null);
  const [, setIsFlowsLoading] = useState(false);

  const currentFlowIdRef = useRef<string | null>(null);
  useEffect(() => {
    currentFlowIdRef.current = currentFlowId;
  }, [currentFlowId]);

  const aiAgentFileInputRef = useRef<HTMLInputElement>(null);

  const handleExportAiAgent = (flowObj?: any) => {
    const flowToExport = flowObj || flowsList.find(f => f._id === currentFlowId) || { name: tempFlowName };
    exportAiAgentAsJson(flowToExport, nodes, edges);
    showToastMsg(`Exported AI Agent "${flowToExport.name || 'Agent'}" as JSON`, 'success');
  };

  const handleImportAiAgentFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    try {
      const parsedData = await validateAndReadWorkflowJson(file);
      const wf = parsedData.workflow;

      const res = await fetch(`${API_BASE}/ai/flows`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          name: wf.name ? `${wf.name} (Imported)` : 'Imported AI Agent',
          description: wf.description || 'Imported AI Agent workflow',
          isActive: wf.isActive ?? true,
          nodes: wf.nodes || [],
          edges: wf.edges || []
        })
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to import AI agent');
      }

      const importedData = await res.json();
      showToastMsg(`AI Agent "${importedData.name}" imported successfully!`, 'success');
      // Refetch flows list and select imported agent
      const fetchListRes = await fetch(`${API_BASE}/ai/flows`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (fetchListRes.ok) {
        const listData = await fetchListRes.json();
        setFlowsList(listData || []);
        setCurrentFlowId(importedData._id);
        setTempFlowName(importedData.name || '');
        setNodes(importedData.nodes || []);
        setEdges(importedData.edges || []);
        setIsActive(importedData.isActive ?? true);
        setViewMode('editor');
      }
    } catch (err: any) {
      showToastMsg(err.message, 'error');
    }
  };

  // View mode switcher: 'list' (Dashboard Grid) or 'editor' (Visual workspace canvas)
  const [viewMode, setViewMode] = useState<'list' | 'editor'>('list');
  const [activePropertyTab, setActivePropertyTab] = useState<'parameters' | 'input' | 'output'>('parameters');
  const [tempFlowName, setTempFlowName] = useState('');
  const [flowFilter, setFlowFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const [isLoadingTabs, setIsLoadingTabs] = useState(false);
  const [sheetTabs, setSheetTabs] = useState<string[]>([]);
  const [isLoadingColumns, setIsLoadingColumns] = useState(false);
  const [sheetColumns, setSheetColumns] = useState<string[]>([]);
  const [isLoadingSheetData, setIsLoadingSheetData] = useState(false);
  const [previewSheetData, setPreviewSheetData] = useState<{ headers: string[]; rows: any[]; totalRows: number } | null>(null);

  const handleFetchSheets = async (spreadsheetId: string) => {
    if (!spreadsheetId || !spreadsheetId.trim()) return;
    setIsLoadingTabs(true);
    try {
      const res = await fetch(`${API_BASE}/flows/sheets/meta/${spreadsheetId}`, {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to fetch spreadsheet info');
      }
      const data = await res.json();
      setSheetTabs(data.sheets || []);
      showToastMsg('Tabs fetched successfully!', 'success');
    } catch (err: any) {
      showToastMsg(err.message, 'error');
    } finally {
      setIsLoadingTabs(false);
    }
  };

  const handleFetchColumns = async (spreadsheetId: string, sheetName: string) => {
    if (!spreadsheetId.trim() || !sheetName.trim()) return;
    setIsLoadingColumns(true);
    try {
      const res = await fetch(`${API_BASE}/flows/sheets/columns/${spreadsheetId}/${encodeURIComponent(sheetName)}`, {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to fetch columns');
      }
      const data = await res.json();
      setSheetColumns(data.columns || []);
      showToastMsg('Column headers loaded!', 'success');
    } catch (err: any) {
      showToastMsg(err.message, 'error');
    } finally {
      setIsLoadingColumns(false);
    }
  };

  const handleFetchSheetData = async (spreadsheetId: string, sheetName: string) => {
    if (!spreadsheetId.trim() || !sheetName.trim()) {
      showToastMsg('Please enter both Spreadsheet ID and Tab Name.', 'error');
      return;
    }
    setIsLoadingSheetData(true);
    try {
      const res = await fetch(`${API_BASE}/flows/sheets/data/${spreadsheetId}/${encodeURIComponent(sheetName)}`, {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to fetch spreadsheet data');
      }
      const data = await res.json();
      setPreviewSheetData(data);
      showToastMsg(`Fetched ${data.totalRows || 0} rows from sheet!`, 'success');
    } catch (err: any) {
      showToastMsg(err.message, 'error');
    } finally {
      setIsLoadingSheetData(false);
    }
  };

  useEffect(() => {
    if (selectedNode && selectedNode.type === 'google_sheets') {
      const gs = selectedNode.data.googleSheets;
      if (gs && gs.spreadsheetId) {
        handleFetchSheets(gs.spreadsheetId);
        if (gs.sheetName) {
          handleFetchColumns(gs.spreadsheetId, gs.sheetName);
        } else {
          setSheetColumns([]);
        }
      } else {
        setSheetTabs([]);
        setSheetColumns([]);
      }
    }
  }, [selectedNode]);

  // Premium Custom Modal Alert/Confirm/Prompt State
  const [customModal, setCustomModal] = useState<{
    isOpen: boolean;
    type: 'alert' | 'confirm' | 'prompt';
    title: string;
    message: string;
    defaultValue?: string;
    inputValue?: string;
    onConfirm: (val?: string) => void;
    onCancel?: () => void;
  } | null>(null);

  const showPromptModal = useCallback((title: string, message: string, defaultValue: string, onConfirm: (val: string) => void) => {
    setCustomModal({
      isOpen: true,
      type: 'prompt',
      title,
      message,
      defaultValue,
      inputValue: defaultValue,
      onConfirm: (val) => {
        onConfirm(val || '');
        setCustomModal(null);
      },
      onCancel: () => setCustomModal(null)
    });
  }, []);

  const showConfirmModal = useCallback((title: string, message: string, onConfirm: () => void) => {
    setCustomModal({
      isOpen: true,
      type: 'confirm',
      title,
      message,
      onConfirm: () => {
        onConfirm();
        setCustomModal(null);
      },
      onCancel: () => setCustomModal(null)
    });
  }, []);

  // Retrieve list of all flows (agents)
  const fetchFlowsList = useCallback(async (selectIdAfterFetch?: string) => {
    setIsFlowsLoading(true);
    try {
      const response = await fetch(`${API_BASE}/ai/flows`, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });
      if (!response.ok) {
        throw new Error('Failed to retrieve agents list');
      }
      const data = await response.json();
      setFlowsList(data || []);

      // Auto-select flow
      if (data && data.length > 0) {
        let toSelect = data[0];
        if (selectIdAfterFetch) {
          const found = data.find((f: any) => f._id === selectIdAfterFetch);
          if (found) toSelect = found;
        } else if (currentFlowIdRef.current) {
          const found = data.find((f: any) => f._id === currentFlowIdRef.current);
          if (found) toSelect = found;
        } else {
          // Fallback: select active flow, or first flow
          const active = data.find((f: any) => f.isActive);
          if (active) toSelect = active;
        }
        setCurrentFlowId(toSelect._id);
        setTempFlowName(toSelect.name || '');
        setNodes(toSelect.nodes || []);
        setEdges(toSelect.edges || []);
        setIsActive(toSelect.isActive || false);
        setSelectedNode(null);
      }
    } catch (err: any) {
      console.error(err);
      showToastMsg(err.message || 'Error loading agents list.', 'error');
    } finally {
      setIsFlowsLoading(false);
      setIsLoading(false);
    }
  }, [token, API_BASE, showToastMsg, setNodes, setEdges]);

  // Create a new Visual AI Flow Agent
  const handleCreateNewAgent = () => {
    showPromptModal(
      'Create AI Agent',
      'Enter name for the new AI Agent:',
      `Agent #${Date.now().toString().slice(-4)}`,
      async (name) => {
        if (!name || !name.trim()) return;
        const trimmedName = name.trim();
        setIsLoading(true);
        try {
          const response = await fetch(`${API_BASE}/ai/flows`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({ name: trimmedName })
          });
          if (!response.ok) {
            throw new Error('Failed to create new agent');
          }
          const data = await response.json();
          showToastMsg(`AI Agent "${trimmedName}" created successfully!`, 'success');

          // Re-fetch flows list and auto-select new agent
          await fetchFlowsList(data._id);
        } catch (err: any) {
          console.error(err);
          showToastMsg(err.message || 'Error creating new agent.', 'error');
          setIsLoading(false);
        }
      }
    );
  };

  // Save inline renaming of flow on input blur
  const handleBlurRename = async () => {
    if (!currentFlowId || !tempFlowName.trim()) return;
    const currentFlow = flowsList.find(f => f._id === currentFlowId);
    if (!currentFlow) return;
    if (tempFlowName.trim() === currentFlow.name) return; // No change

    const trimmedName = tempFlowName.trim();
    try {
      const response = await fetch(`${API_BASE}/ai/flows/${currentFlowId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ name: trimmedName })
      });
      if (!response.ok) {
        throw new Error('Failed to rename agent flow');
      }

      // Update local flows list state
      setFlowsList(prev => prev.map(f => f._id === currentFlowId ? { ...f, name: trimmedName } : f));
      showToastMsg(`Agent renamed to "${trimmedName}" successfully.`, 'success');
    } catch (err: any) {
      console.error(err);
      showToastMsg(err.message || 'Error renaming agent.', 'error');
      setTempFlowName(currentFlow.name); // Revert on error
    }
  };

  // Toggle active status of agent directly from list card switch
  const handleToggleActive = async (flowId: string, event: any) => {
    event.stopPropagation();
    const checked = event.target.checked;
    try {
      const response = await fetch(`${API_BASE}/ai/flows/${flowId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ isActive: checked })
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to update agent status');
      }

      // Update local flowsList state
      setFlowsList(prev => prev.map(f => {
        if (f._id === flowId) {
          return { ...f, isActive: checked };
        }
        if (checked) {
          return { ...f, isActive: false };
        }
        return f;
      }));

      if (flowId === currentFlowId) {
        setIsActive(checked);
      }

      showToastMsg(`AI Agent status updated successfully.`, 'success');
    } catch (err: any) {
      console.error(err);
      showToastMsg(err.message || 'Error updating status.', 'error');
      // Re-fetch flows list to revert UI toggle switch to actual server state
      fetchFlowsList();
    }
  };

  // Delete flow from a list card trash button
  const handleDeleteFlowCard = (flowId: string, event: React.MouseEvent) => {
    event.stopPropagation();

    const flow = flowsList.find(f => f._id === flowId);
    if (!flow) return;

    if (flowsList.length <= 1) {
      showToastMsg('You must have at least one AI Agent. Cannot delete the only remaining agent.', 'error');
      return;
    }

    showConfirmModal(
      'Delete AI Agent',
      `Are you sure you want to delete AI Agent "${flow.name}"? This action cannot be undone.`,
      async () => {
        try {
          const response = await fetch(`${API_BASE}/ai/flows/${flowId}`, {
            method: 'DELETE',
            headers: {
              Authorization: `Bearer ${token}`
            }
          });
          if (!response.ok) {
            throw new Error('Failed to delete agent');
          }
          showToastMsg('Agent deleted successfully.', 'success');

          const remaining = flowsList.filter(f => f._id !== flowId);
          setFlowsList(remaining);

          if (flowId === currentFlowId && remaining.length > 0) {
            setCurrentFlowId(remaining[0]._id);
            setTempFlowName(remaining[0].name || '');
            setNodes(remaining[0].nodes || []);
            setEdges(remaining[0].edges || []);
            setIsActive(remaining[0].isActive || false);
          }
        } catch (err: any) {
          console.error(err);
          showToastMsg(err.message || 'Error deleting agent.', 'error');
        }
      }
    );
  };

  // Add a new node dynamically inside the editor canvas
  const addNode = (type: 'ai_llm' | 'whatsapp_send' | 'whatsapp_trigger' | 'simple_memory' | 'google_sheets' | 'mongodb_atlas' | 'openai_vision' | 'if_else' | 'voice_stt' | 'voice_tts') => {
    if (type === 'whatsapp_trigger') {
      const hasTrigger = nodes.some((n: any) => n.type === 'whatsapp_trigger');
      if (hasTrigger) {
        showToastMsg('Only one WhatsApp Trigger node is allowed in a workflow.', 'error');
        return;
      }
    }

    if (type === 'simple_memory') {
      const aiLlmCount = nodes.filter((n: any) => n.type === 'ai_llm').length;
      const memoryCount = nodes.filter((n: any) => n.type === 'simple_memory').length;
      if (aiLlmCount === 0) {
        showToastMsg('An AI / LLM Node is required in the workflow to add Simple Memory.', 'error');
        return;
      }
      if (memoryCount >= aiLlmCount) {
        showToastMsg('You can only have one Simple Memory node per AI / LLM Node.', 'error');
        return;
      }
    }

    const countOfSameType = nodes.filter((n: any) => n.type === type).length;
    const suffix = countOfSameType > 0 ? ` ${countOfSameType + 1}` : '';
    const id = `${type}_${Date.now()}`;

    const newNode = {
      id,
      type,
      // Center node dynamically near editor canvas with some random offset
      position: { x: 250 + Math.random() * 120, y: 150 + Math.random() * 120 },
      data: type === 'ai_llm' ? {
        label: `AI / LLM Node${suffix}`,
        provider: 'gemini',
        model: 'gemini-1.5-flash',
        apiKey: '',
        systemPrompt: 'You are a helpful assistant. Keep your answers short.',
        userPrompt: '{{message}}',
        outputKey: `ai_response${countOfSameType > 0 ? `_${countOfSameType + 1}` : ''}`
      } : type === 'whatsapp_send' ? {
        label: `Send WhatsApp Message${suffix}`,
        phone: '{{wa_id}}',
        body: '{{ai_response}}'
      } : type === 'simple_memory' ? {
        label: `Simple Memory${suffix}`,
        sessionIdType: 'Connected Chat Trigger Node',
        sessionKey: '{{wa_id}}',
        contextWindowLength: 5
      } : type === 'google_sheets' ? {
        label: `Google Sheets${suffix}`,
        googleSheets: {
          spreadsheetId: '',
          sheetName: '',
          operation: 'both',
          description: 'Contains product catalog, pricing, shoes details, and inventory list.',
          mappings: {},
          aiFields: {}
        }
      } : type === 'mongodb_atlas' ? {
        label: `MongoDB Atlas${suffix}`,
        mongoDbAtlas: {
          connectionType: 'values',
          host: 'localhost',
          database: '',
          collection: '',
          user: '',
          password: '',
          port: 27017,
          useTls: false,
          operation: 'read',
          description: 'Work with your data in MongoDB Atlas Vector Store',
          embeddingField: 'embedding',
          metadataField: 'text',
          vectorIndexName: '',
          limit: 4,
          includeMetadata: true,
          rerankResults: false,
          aiFields: {}
        }
      } : type === 'openai_vision' ? {
        label: `OpenAI Vision${suffix}`,
        provider: 'openai',
        model: 'gpt-4o-mini',
        apiKey: '',
        prompt: 'Analyze this image and describe what you see in detail.',
        imageUrlSource: 'auto_whatsapp',
        outputKey: `vision_response${countOfSameType > 0 ? `_${countOfSameType + 1}` : ''}`
      } : type === 'if_else' ? {
        label: `If / Else Node${suffix}`,
        variable: '{{message}}',
        conditionType: 'contains',
        value: ''
      } : type === 'voice_stt' ? {
        label: `Voice STT (Whisper)${suffix}`,
        model: 'whisper-1',
        language: '',
        prompt: 'Transcribe customer voice message accurately.',
        outputKey: `transcribed_text${countOfSameType > 0 ? `_${countOfSameType + 1}` : ''}`
      } : type === 'voice_tts' ? {
        label: `Text-to-Speech (TTS)${suffix}`,
        model: 'tts-1',
        voice: 'alloy',
        speed: 1.0,
        sourceText: '{{ai_response}}',
        phone: '{{wa_id}}',
        sendAsVoiceNote: true
      } : {
        label: 'WhatsApp Trigger',
        description: 'Triggers on incoming messages'
      }
    };

    setNodes((nds) => [...nds, newNode]);
    showToastMsg(`Added new ${newNode.data.label} node.`, 'success');
  };

  // Drag and drop node creation support (WhatsApp Flows style)
  const onDragStart = (event: React.DragEvent, nodeType: string) => {
    event.dataTransfer.setData('application/reactflow', nodeType);
    event.dataTransfer.effectAllowed = 'move';
  };

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();

      const type = event.dataTransfer.getData('application/reactflow') as 'ai_llm' | 'whatsapp_send' | 'whatsapp_trigger' | 'simple_memory' | 'google_sheets' | 'mongodb_atlas' | 'openai_vision' | 'if_else' | 'voice_stt' | 'voice_tts';

      if (!type) return;

      if (reactFlowInstance) {
        const position = reactFlowInstance.screenToFlowPosition({
          x: event.clientX,
          y: event.clientY,
        });

        // Enforce trigger constraint
        if (type === 'whatsapp_trigger') {
          const hasTrigger = nodes.some((n: any) => n.type === 'whatsapp_trigger');
          if (hasTrigger) {
            showToastMsg('Only one WhatsApp Trigger node is allowed in a workflow.', 'error');
            return;
          }
        }

        if (type === 'simple_memory') {
          const aiLlmCount = nodes.filter((n: any) => n.type === 'ai_llm').length;
          const memoryCount = nodes.filter((n: any) => n.type === 'simple_memory').length;
          if (aiLlmCount === 0) {
            showToastMsg('An AI / LLM Node is required in the workflow to add Simple Memory.', 'error');
            return;
          }
          if (memoryCount >= aiLlmCount) {
            showToastMsg('You can only have one Simple Memory node per AI / LLM Node.', 'error');
            return;
          }
        }

        const countOfSameType = nodes.filter((n: any) => n.type === type).length;
        const suffix = countOfSameType > 0 ? ` ${countOfSameType + 1}` : '';
        const id = `${type}_${Date.now()}`;

        const newNode = {
          id,
          type,
          position,
          data: type === 'ai_llm' ? {
            label: `AI / LLM Node${suffix}`,
            provider: 'gemini',
            model: 'gemini-1.5-flash',
            apiKey: '',
            systemPrompt: 'You are a helpful assistant. Keep your answers short.',
            userPrompt: '{{message}}',
            outputKey: `ai_response${countOfSameType > 0 ? `_${countOfSameType + 1}` : ''}`
          } : type === 'whatsapp_send' ? {
            label: `Send WhatsApp Message${suffix}`,
            phone: '{{wa_id}}',
            body: '{{ai_response}}'
          } : type === 'simple_memory' ? {
            label: `Simple Memory${suffix}`,
            sessionIdType: 'Connected Chat Trigger Node',
            sessionKey: '{{wa_id}}',
            contextWindowLength: 5
          } : type === 'google_sheets' ? {
            label: `Google Sheets${suffix}`,
            googleSheets: {
              spreadsheetId: '',
              sheetName: '',
              operation: 'both',
              description: 'Contains product catalog, pricing, shoes details, and inventory list.',
              mappings: {},
              aiFields: {}
            }
          } : type === 'mongodb_atlas' ? {
            label: `MongoDB Atlas${suffix}`,
            mongoDbAtlas: {
              connectionType: 'values',
              host: 'localhost',
              database: '',
              collection: '',
              user: '',
              password: '',
              port: 27017,
              useTls: false,
              operation: 'read',
              description: 'Work with your data in MongoDB Atlas Vector Store',
              embeddingField: 'embedding',
              metadataField: 'text',
              vectorIndexName: '',
              limit: 4,
              includeMetadata: true,
              rerankResults: false,
              aiFields: {}
            }
          } : type === 'openai_vision' ? {
            label: `OpenAI Vision${suffix}`,
            provider: 'openai',
            model: 'gpt-4o-mini',
            apiKey: '',
            prompt: 'Analyze this image and describe what you see in detail.',
            imageUrlSource: 'auto_whatsapp',
            outputKey: `vision_response${countOfSameType > 0 ? `_${countOfSameType + 1}` : ''}`
          } : type === 'if_else' ? {
            label: `If / Else Node${suffix}`,
            variable: '{{message}}',
            conditionType: 'contains',
            value: ''
          } : type === 'voice_stt' ? {
            label: `Voice STT (Whisper)${suffix}`,
            model: 'whisper-1',
            language: '',
            prompt: 'Transcribe customer voice message accurately.',
            outputKey: `transcribed_text${countOfSameType > 0 ? `_${countOfSameType + 1}` : ''}`
          } : type === 'voice_tts' ? {
            label: `Text-to-Speech (TTS)${suffix}`,
            model: 'tts-1',
            voice: 'alloy',
            speed: 1.0,
            sourceText: '{{ai_response}}',
            phone: '{{wa_id}}',
            sendAsVoiceNote: true
          } : {
            label: 'WhatsApp Trigger',
            description: 'Triggers on incoming messages'
          }
        };

        setNodes((nds) => nds.concat(newNode));
        showToastMsg(`Dropped and created new ${newNode.data.label} node.`, 'success');
      }
    },
    [reactFlowInstance, nodes, setNodes]
  );

  // Load execution history logs
  const fetchHistory = useCallback(async () => {
    setIsHistoryLoading(true);
    try {
      const response = await fetch(`${API_BASE}/ai/history?_t=${Date.now()}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Cache-Control': 'no-cache',
          'Pragma': 'no-cache',
          'Expires': '0'
        }
      });
      if (!response.ok) {
        throw new Error('Failed to retrieve AI execution logs');
      }
      const data = await response.json();
      setHistory(data || []);
      if (data && data.length > 0) {
        setSelectedLog(data[0]);
      }
    } catch (err: any) {
      console.error(err);
      showToastMsg(err.message || 'Error fetching execution logs.', 'error');
    } finally {
      setIsHistoryLoading(false);
    }
  }, [token, API_BASE, showToastMsg]);

  useEffect(() => {
    fetchFlowsList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fit visual canvas on initial React Flow mount
  useEffect(() => {
    if (reactFlowInstance && nodes.length > 0) {
      setTimeout(() => {
        reactFlowInstance.fitView({ padding: 0.2 });
      }, 150);
    }
  }, [reactFlowInstance]);

  // Sync simulated webhook trigger message changes to subsequent prompt fields
  useEffect(() => {
    if (simMessage) {
      setTestMessage(simMessage);
    }
  }, [simMessage]);

  // Sync resolved AI completion output text back to outbound send template states
  useEffect(() => {
    if (testOutput) {
      setTestBody(testOutput);
    }
  }, [testOutput]);

  // Reset node inspector selection on log changes
  useEffect(() => {
    if (selectedLog) {
      setActiveHistoryNode('trigger');
      const trigger = selectedLog.nodes?.find((n: any) => n.type === 'whatsapp_trigger');
      if (trigger) {
        setActiveHistoryNodeId(trigger.id);
      } else {
        setActiveHistoryNodeId(null);
      }
    }
  }, [selectedLog]);

  // Sync send test template variables whenever the send node selection changes
  useEffect(() => {
    if (selectedNode) {
      if (selectedNode.type === 'whatsapp_send') {
        if (!hasCopiedFromLog) {
          setTestBody(selectedNode.data.body || '');
          setTestPhone('919876543210');
          setSendTestOutput('');
        }
      } else if (selectedNode.type === 'whatsapp_trigger') {
        if (!hasCopiedFromLog) {
          setSimMessage('Hello, CRM testing AI flow!');
        }
      }
    }
  }, [selectedNode, hasCopiedFromLog]);

  // Reset copied flag when panel is closed
  useEffect(() => {
    if (!selectedNode) {
      setHasCopiedFromLog(false);
    }
  }, [selectedNode]);

  // Handle flow saving
  const handleSave = async () => {
    if (!currentFlowId) {
      showToastMsg('No agent selected to save.', 'error');
      return;
    }
    setIsSaving(true);
    try {
      const response = await fetch(`${API_BASE}/ai/flows/${currentFlowId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          nodes,
          edges,
          isActive
        })
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to save AI configuration');
      }

      // Update local list state
      setFlowsList(prev => prev.map(f => {
        if (f._id === currentFlowId) {
          return { ...f, isActive, nodes, edges };
        }
        if (isActive) {
          return { ...f, isActive: false };
        }
        return f;
      }));

      showToastMsg('AI Flow configuration saved successfully!', 'success');
    } catch (err: any) {
      console.error(err);
      showToastMsg(err.message || 'Error saving flow configurations.', 'error');
      // If saving as active failed, revert the active state to the currently persisted flow state
      const currentFlow = flowsList.find(f => f._id === currentFlowId);
      if (currentFlow) {
        setIsActive(currentFlow.isActive || false);
      }
    } finally {
      setIsSaving(false);
    }
  };

  // Reset to default template flow
  const handleReset = () => {
    showConfirmModal(
      'Reset Canvas',
      'Are you sure you want to reset to the default 3-node templates? All customization edits will be lost.',
      () => {
        setCopiedLogData(null);
        setIsLoading(true);
        const defaultNodes = [
          {
            id: 'trigger',
            type: 'whatsapp_trigger',
            position: { x: 80, y: 150 },
            data: {
              label: 'WhatsApp Trigger',
              description: 'Triggers on incoming messages'
            }
          },
          {
            id: 'ai_llm',
            type: 'ai_llm',
            position: { x: 380, y: 150 },
            data: {
              label: 'AI / LLM Node',
              provider: 'gemini',
              model: 'gemini-1.5-flash',
              apiKey: '',
              systemPrompt: 'You are a helpful assistant. Keep your answers short.',
              userPrompt: '{{message}}',
              outputKey: 'ai_response'
            }
          },
          {
            id: 'whatsapp_send',
            type: 'whatsapp_send',
            position: { x: 680, y: 150 },
            data: {
              label: 'Send WhatsApp Message',
              phone: '{{wa_id}}',
              body: '{{ai_response}}'
            }
          }
        ];

        const defaultEdges = [
          {
            id: 'e-trigger-ai',
            source: 'trigger',
            target: 'ai_llm',
            animated: true,
            style: { stroke: '#a78bfa', strokeWidth: 2 }
          },
          {
            id: 'e-ai-send',
            source: 'ai_llm',
            target: 'whatsapp_send',
            animated: true,
            style: { stroke: '#3b82f6', strokeWidth: 2 }
          }
        ];

        setNodes(defaultNodes);
        setEdges(defaultEdges);
        setIsActive(false);
        setSelectedNode(null);
        setIsLoading(false);
        showToastMsg('Reset to default workflow canvas. Save to apply.', 'info');
        setTimeout(() => {
          if (reactFlowInstance) {
            reactFlowInstance.fitView({ padding: 0.2 });
          }
        }, 100);
      }
    );
  };

  // React Flow connection callback
  const onConnect = useCallback(
    (params: Connection) => {
      // Find source node and target node types
      const sourceNode = nodes.find((n: any) => n.id === params.source);
      const targetNode = nodes.find((n: any) => n.id === params.target);

      if (!sourceNode || !targetNode) return;

      // Simple Memory connection validation
      if (sourceNode.type === 'simple_memory' || targetNode.type === 'simple_memory') {
        // Simple Memory can only connect from simple_memory (source) to ai_llm's "memory" target handle
        if (sourceNode.type === 'simple_memory' && targetNode.type === 'ai_llm' && params.targetHandle === 'memory') {
          // Check if this AI node already has a memory connection
          const hasMemoryConnection = edges.some(e => e.target === params.target && e.targetHandle === 'memory');
          if (hasMemoryConnection) {
            showToastMsg('This AI Node already has a memory node connected.', 'error');
            return;
          }
        } else {
          showToastMsg('Simple Memory can only connect directly to the Memory port of an AI Node.', 'error');
          return;
        }
      }

      // Google Sheets & MongoDB Atlas connection validation
      if (sourceNode.type === 'google_sheets' || targetNode.type === 'google_sheets' || sourceNode.type === 'mongodb_atlas' || targetNode.type === 'mongodb_atlas') {
        if ((sourceNode.type === 'google_sheets' || sourceNode.type === 'mongodb_atlas') && targetNode.type === 'ai_llm' && params.targetHandle === 'tool') {
          // Check if this AI node already has a tool connection
          const hasToolConnection = edges.some(e => e.target === params.target && e.targetHandle === 'tool');
          if (hasToolConnection) {
            showToastMsg('This AI Node already has a tool connected.', 'error');
            return;
          }
        } else {
          showToastMsg('Tool nodes (Google Sheets / MongoDB Atlas) can only connect directly to the Tool port of an AI Node.', 'error');
          return;
        }
      }

      // Conversely, don't allow general nodes to connect to the "memory" port of the AI Node
      if (targetNode.type === 'ai_llm' && params.targetHandle === 'memory') {
        if (sourceNode.type !== 'simple_memory') {
          showToastMsg('Only Simple Memory nodes can connect to the Memory port of an AI Node.', 'error');
          return;
        }
      }

      // Conversely, don't allow general nodes to connect to the "tool" port of the AI Node
      if (targetNode.type === 'ai_llm' && params.targetHandle === 'tool') {
        if (sourceNode.type !== 'google_sheets' && sourceNode.type !== 'mongodb_atlas') {
          showToastMsg('Only Google Sheets or MongoDB Atlas nodes can connect to the Tool port of an AI Node.', 'error');
          return;
        }
      }

      // Don't allow connections to target handle "chat-model"
      if (targetNode.type === 'ai_llm' && params.targetHandle === 'chat-model') {
        showToastMsg('This port is not configured for connection in this version.', 'info');
        return;
      }

      const isTrigger = params.source?.startsWith('whatsapp_trigger') || params.source === 'trigger';
      const isMemory = sourceNode.type === 'simple_memory';
      const isTool = sourceNode.type === 'google_sheets' || sourceNode.type === 'mongodb_atlas';

      const animated = isTrigger ? true : (isMemory ? true : (isTool ? true : false));
      const stroke = isTrigger ? '#a78bfa' : (isMemory ? '#a78bfa' : (isTool ? '#10b981' : '#3b82f6'));
      const strokeDasharray = isMemory ? '5,5' : undefined; // Dashed line for memory like in Image 3

      const edge = {
        ...params,
        animated,
        style: { stroke, strokeWidth: 2, strokeDasharray }
      };
      setEdges((eds) => addEdge(edge, eds));
    },
    [nodes, edges, setEdges, showToastMsg]
  );

  // Handle selected node in React Flow
  const onNodeClick = (_: any, node: Node) => {
    setSelectedNode(node);
  };

  const onPaneClick = () => {
    setSelectedNode(null);
    setEdges((eds) => eds.map((e) => ({ ...e, selected: false })));
  };

  // Handle edge selection/click
  const onEdgeClick = useCallback((_event: React.MouseEvent, edge: any) => {
    // Set selected flag on edges manually to ensure style triggers
    setEdges((eds) => eds.map((e) => ({ ...e, selected: e.id === edge.id })));

    // Trigger confirm option directly
    showConfirmModal(
      'Delete Connection',
      'Do you want to delete this connection line?',
      () => {
        setEdges((eds) => eds.filter((e) => e.id !== edge.id));
        showToastMsg('Connection line deleted successfully.', 'info');
      }
    );
  }, [setEdges, showConfirmModal, showToastMsg]);

  // Handle keyboard edge/node deletion
  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      const hasSelectedEdges = edges.some((e: any) => e.selected);
      if (hasSelectedEdges) {
        setEdges((eds) => eds.filter((e) => !e.selected));
        showToastMsg('Selected connection line deleted.', 'info');
      }
    }
  };

  // Node settings field change handler
  const handleNodeDataChange = (field: string, val: any) => {
    if (!selectedNode) return;

    setNodes((nds) =>
      nds.map((node) => {
        if (node.id === selectedNode.id) {
          const updatedNode = {
            ...node,
            data: {
              ...node.data,
              [field]: val
            }
          };
          setSelectedNode(updatedNode);
          return updatedNode;
        }
        return node;
      })
    );
  };

  // Trigger test execution of current AI completion setting (AI node execution testing)
  const testAiCompletion = async () => {
    if (!selectedNode || selectedNode.type !== 'ai_llm') return;
    const { provider, model, apiKey, systemPrompt } = selectedNode.data;

    if (!apiKey) {
      showToastMsg('Please enter an API Key to test the model completion.', 'error');
      return;
    }

    // Check if a Google Sheets node is connected as a tool to this AI node
    const toolEdge = edges.find((e: any) => e.target === selectedNode.id && e.targetHandle === 'tool');
    const googleSheetsNode = toolEdge ? nodes.find((n: any) => n.id === toolEdge.source && n.type === 'google_sheets') : null;

    setIsTesting(true);
    setTestOutput('');
    try {
      const response = await fetch(`${API_BASE}/ai/execute`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          provider,
          model,
          apiKey,
          systemPrompt,
          userPrompt: testMessage,
          googleSheetsNode
        })
      });

      const resData = await response.json();
      if (!response.ok) {
        throw new Error(resData.error || 'AI Completion failed.');
      }
      setTestOutput(resData.output);
    } catch (err: any) {
      console.error(err);
      setTestOutput(`Error: ${err.message}`);
    } finally {
      setIsTesting(false);
    }
  };

  // Test WhatsApp Send Node execution from properties sidebar
  const testSendNodeDispatch = async () => {
    if (!testPhone || !testBody) {
      showToastMsg('Please enter both recipient number and text body template to test.', 'error');
      return;
    }
    setIsSendingTest(true);
    setSendTestOutput('');
    try {
      const response = await fetch(`${API_BASE}/ai/test-send`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          phone: testPhone,
          body: testBody
        })
      });

      const resData = await response.json();
      if (!response.ok) {
        throw new Error(resData.error || 'Meta Outbox test message send failed.');
      }

      setSendTestOutput(`Succeeded! Meta Message ID: ${resData.metaResponse?.messages?.[0]?.id || 'N/A'}`);
      showToastMsg('Test message sent successfully!', 'success');
    } catch (err: any) {
      console.error(err);
      setSendTestOutput(`Failed: ${err.message}`);
      showToastMsg(err.message || 'Meta API send error.', 'error');
    } finally {
      setIsSendingTest(false);
    }
  };

  // Simulate incoming Webhook trigger node simulation event
  const simulateWebhookTrigger = async () => {
    if (!simMessage) {
      showToastMsg('Please enter a mock incoming message body to test.', 'error');
      return;
    }
    setIsSimulating(true);
    try {
      const webhookUrl = `${API_BASE}/webhook`;
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          object: 'whatsapp_business_account',
          entry: [
            {
              id: '1443564547538811',
              changes: [
                {
                  value: {
                    messaging_product: 'whatsapp',
                    metadata: {
                      display_phone_number: '15556549046',
                      phone_number_id: '1178079175384793'
                    },
                    contacts: [
                      {
                        profile: { name: 'Dhruvin Patel (Simulated)' },
                        wa_id: '919876543210'
                      }
                    ],
                    messages: [
                      {
                        from: '919876543210',
                        id: 'sim-wamid-' + Date.now(),
                        timestamp: Math.floor(Date.now() / 1000).toString(),
                        type: 'text',
                        text: { body: simMessage }
                      }
                    ]
                  },
                  field: 'messages'
                }
              ]
            }
          ]
        })
      });

      if (!response.ok) {
        throw new Error('Simulation failed. Status: ' + response.status);
      }

      showToastMsg('Webhook simulation event dispatched! Go to the Execution Logs tab to view visual details.', 'success');
    } catch (err: any) {
      showToastMsg(err.message || 'Error simulating webhook event.', 'error');
    } finally {
      setIsSimulating(false);
    }
  };

  // Available models based on provider selection
  const getProviderModels = (provider: string) => {
    if (provider === 'gemini') {
      return [
        { val: 'gemini-1.5-flash', label: 'Gemini 1.5 Flash' },
        { val: 'gemini-1.5-pro', label: 'Gemini 1.5 Pro' },
        { val: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
        { val: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
        { val: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite' },
        { val: 'gemini-3-flash', label: 'Gemini 3 Flash' },
        { val: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite' },
        { val: 'gemini-3.1-pro', label: 'Gemini 3.1 Pro' },
        { val: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash' },
        { val: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite' },
        { val: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash' },
        { val: 'gemini-3.7-flash', label: 'Gemini 3.7 Flash' },
        { val: 'gemini-omni-flash', label: 'Gemini Omni Flash' }
      ];
    }
    return [
      { val: 'gpt-4o-mini', label: 'GPT-4o Mini' },
      { val: 'gpt-4o', label: 'GPT-4o' },
      { val: 'gpt-3.5-turbo', label: 'GPT-3.5 Turbo' }
    ];
  };

  // Format dates for list view
  const formatDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ', ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="ai-builder-layout">
      {/* -------------------------------------------------------------
          EMBEDDED VANILLA CSS STYLESHEET
          ------------------------------------------------------------- */}
      <style>{`
        .ai-builder-layout {
          display: flex;
          flex-direction: column;
          height: calc(100vh - 64px);
          width: 100%;
          background-color: var(--bg-main, #f4eee7);
          color: var(--text-main, #1e293b);
          overflow: hidden;
          position: relative;
        }

        .ai-builder-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 16px 24px;
          background: #ffffff;
          backdrop-filter: blur(12px);
          border-bottom: 1px solid #e2e8f0;
          z-index: 10;
        }

        .ai-header-left {
          display: flex;
          align-items: center;
          gap: 20px;
        }

        .ai-header-brand {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .ai-header-icon {
          padding: 8px;
          border-radius: 8px;
          background: linear-gradient(135deg, #8b5cf6 0%, #3b82f6 100%);
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 4px 12px rgba(139, 92, 246, 0.2);
          color: white;
        }

        .ai-header-title h1 {
          font-family: var(--font-display);
          font-size: 16px;
          font-weight: 700;
          color: #0f172a;
          margin: 0;
        }

        .ai-header-title p {
          font-size: 11px;
          color: #64748b;
          margin: 2px 0 0 0;
        }

        /* Tabs Switcher */
        .ai-tabs-container {
          display: flex;
          background: #f1f5f9;
          border: 1px solid #cbd5e1;
          padding: 3px;
          border-radius: 12px;
        }

        .ai-tab-btn {
          padding: 6px 16px;
          font-size: 11.5px;
          font-weight: 600;
          color: #64748b;
          border: none;
          background: transparent;
          cursor: pointer;
          border-radius: 9px;
          transition: all 0.2s ease;
          display: flex;
          align-items: center;
          gap: 6px;
        }

        .ai-tab-btn:hover {
          color: #0f172a;
        }

        .ai-tab-btn.active {
          background: #2563eb;
          color: white;
          box-shadow: 0 2px 8px rgba(37, 99, 235, 0.25);
        }

        .ai-header-actions {
          display: flex;
          align-items: center;
          gap: 16px;
        }

        .ai-status-toggle {
          display: flex;
          align-items: center;
          gap: 10px;
          background: #ffffff;
          border: 1px solid #cbd5e1;
          padding: 6px 12px;
          border-radius: 10px;
        }

        .ai-status-label {
          font-size: 11px;
          font-weight: 600;
          color: var(--text-muted);
        }

        .ai-toggle-switch {
          position: relative;
          display: inline-block;
          width: 40px;
          height: 22px;
          flex-shrink: 0;
        }

        .ai-toggle-switch input {
          opacity: 0;
          width: 0;
          height: 0;
        }

        .ai-toggle-slider {
          position: absolute;
          cursor: pointer;
          top: 0; left: 0; right: 0; bottom: 0;
          background-color: #cbd5e1;
          transition: .2s ease-in-out;
          border-radius: 20px;
          border: 1px solid #94a3b8;
          box-shadow: inset 0 1px 2px rgba(0,0,0,0.08);
        }

        .ai-toggle-slider:before {
          position: absolute;
          content: "";
          height: 16px;
          width: 16px;
          left: 2px;
          bottom: 2px;
          background-color: #ffffff;
          box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
          transition: .2s ease-in-out;
          border-radius: 50%;
        }

        .ai-toggle-switch input:checked + .ai-toggle-slider {
          background-color: #10b981;
          border-color: #059669;
        }

        .ai-toggle-switch input:checked + .ai-toggle-slider:before {
          transform: translateX(18px);
          background-color: #ffffff;
        }

        .ai-status-value {
          font-size: 11px;
          font-weight: 700;
          margin-left: 2px;
        }

        .ai-status-value.active {
          color: var(--success);
        }

        .ai-status-value.inactive {
          color: var(--text-muted);
        }

        .ai-btn {
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 8px 16px;
          font-size: 12px;
          font-weight: 600;
          border-radius: 10px;
          cursor: pointer;
          transition: all 0.2s ease;
          border: 1px solid transparent;
        }

        .ai-btn-reset {
          background: transparent;
          color: var(--text-main);
          border: 1px solid var(--border-color);
        }

        .ai-btn-reset:hover {
          background: rgba(255, 255, 255, 0.05);
          border-color: rgba(255, 255, 255, 0.15);
        }

        .ai-btn-save {
          background: linear-gradient(135deg, #8b5cf6 0%, #3b82f6 100%);
          color: white;
          box-shadow: 0 4px 12px rgba(139, 92, 246, 0.15);
        }

        .ai-btn-save:hover {
          opacity: 0.95;
          transform: translateY(-1px);
        }

        .ai-workspace {
          display: flex;
          flex-direction: row;
          flex: 1;
          width: 100%;
          height: calc(100% - 68px);
          position: relative;
        }

        .ai-canvas-container {
          flex: 1;
          height: 100%;
          width: 100%;
          background-color: #f8fafc;
          position: relative;
        }

        .ai-sidebar {
          width: 380px;
          height: 100%;
          background: #ffffff;
          backdrop-filter: blur(20px);
          border-left: 1px solid #e2e8f0;
          display: flex;
          flex-direction: column;
          z-index: 10;
          overflow-y: auto;
        }

        .ai-side-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 16px 20px;
          border-bottom: 1px solid #e2e8f0;
        }

        .ai-side-header h2 {
          font-family: var(--font-display);
          font-size: 13px;
          font-weight: 700;
          color: #0f172a;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          margin: 0;
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .ai-side-header p {
          font-size: 9px;
          color: #64748b;
          font-family: monospace;
          margin: 2px 0 0 0;
        }

        .ai-side-close {
          background: transparent;
          border: none;
          color: #64748b;
          font-size: 20px;
          cursor: pointer;
          padding: 0 4px;
        }

        .ai-side-close:hover {
          color: #0f172a;
        }

        .ai-side-body {
          padding: 20px;
          display: flex;
          flex-direction: column;
          gap: 18px;
        }

        .ai-form-group {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .ai-label {
          font-size: 10px;
          font-weight: 700;
          color: #475569;
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }

        /* THEME MATCHED DROPDOWN AND INPUTS */
        .ai-input, .ai-select, .ai-textarea {
          width: 100%;
          background: #ffffff !important;
          border: 1px solid #cbd5e1 !important;
          border-radius: 8px !important;
          padding: 8px 12px !important;
          font-size: 12px !important;
          color: #0f172a !important;
          outline: none !important;
          transition: border-color 0.2s !important;
        }

        .ai-input:focus, .ai-select:focus, .ai-textarea:focus {
          border-color: #2563eb !important;
        }

        .ai-select option {
          background-color: #ffffff !important;
          color: #0f172a !important;
          padding: 8px !important;
        }

        .ai-input-key-container {
          position: relative;
          width: 100%;
        }

        .ai-key-toggle-btn {
          position: absolute;
          right: 12px;
          top: 50%;
          transform: translateY(-50%);
          background: transparent;
          border: none;
          color: #64748b;
          cursor: pointer;
          font-size: 10px;
          display: flex;
          align-items: center;
        }

        .ai-tip {
          font-size: 10px;
          color: #64748b;
          line-height: 1.4;
          margin-top: 2px;
        }

        /* React Flow Light Zoom Controls */
        .react-flow__controls {
          background: #ffffff !important;
          border: 1px solid #cbd5e1 !important;
          border-radius: 8px !important;
          box-shadow: 0 4px 16px rgba(0,0,0,0.08) !important;
          padding: 4px !important;
          display: flex !important;
          flex-direction: column !important;
          gap: 2px !important;
        }

        .react-flow__controls-button {
          background: transparent !important;
          border: none !important;
          color: #334155 !important;
          border-radius: 4px !important;
          width: 24px !important;
          height: 24px !important;
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          transition: all 0.2s !important;
        }

        .react-flow__controls-button:hover {
          background: #f1f5f9 !important;
          color: #2563eb !important;
        }

        .react-flow__controls-button svg {
          fill: currentColor !important;
          width: 12px !important;
          height: 12px !important;
        }

        /* Visual Nodes */
        .custom-ai-node {
          border-radius: 12px;
          background: #ffffff;
          backdrop-filter: blur(12px);
          border: 1px solid #cbd5e1;
          color: #0f172a;
          box-shadow: 0 4px 14px rgba(0,0,0,0.06);
          font-family: var(--font-family);
          overflow: hidden;
        }

        .custom-node-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 8px 12px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.06);
        }

        .custom-node-title {
          display: flex;
          align-items: center;
          gap: 8px;
          font-family: var(--font-display);
          font-size: 11px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }

        .custom-node-badge {
          font-size: 9px;
          padding: 2px 6px;
          border-radius: 20px;
          font-weight: 600;
        }

        .custom-node-body {
          padding: 12px;
          font-size: 11px;
        }

        .trigger-node {
          border-left: 3px solid var(--success);
          border-color: rgba(16, 185, 129, 0.25);
        }
        .trigger-node .custom-node-title { color: var(--success); }
        .trigger-node .custom-node-badge { background: rgba(16, 185, 129, 0.15); color: var(--success); }

        .ai-llm-node {
          border-left: 3px solid var(--accent-primary);
          border-color: rgba(168, 85, 247, 0.25);
        }
        .ai-llm-node .custom-node-title { color: var(--accent-primary); }
        .ai-llm-node .custom-node-badge { background: rgba(168, 85, 247, 0.15); color: var(--accent-primary); }

        .send-node {
          border-left: 3px solid #3b82f6;
          border-color: rgba(59, 130, 246, 0.25);
        }
        .send-node .custom-node-title { color: #3b82f6; }
        .send-node .custom-node-badge { background: rgba(59, 130, 246, 0.15); color: #3b82f6; }

        .memory-node-circle {
          border: 2px solid #a78bfa;
          box-shadow: 0 8px 24px rgba(167, 139, 250, 0.25);
          transition: all 0.2s;
        }
        .memory-node-circle:hover {
          box-shadow: 0 8px 28px rgba(167, 139, 250, 0.45);
          border-color: #c084fc;
        }

        .sheets-node {
          border-left: 3px solid #10b981;
          border-color: rgba(16, 185, 129, 0.25);
        }
        .sheets-node .custom-node-title { color: #10b981; }
        .sheets-node .custom-node-badge { background: rgba(16, 185, 129, 0.15); color: #10b981; }

        .badge-container {
          display: flex;
          flex-wrap: wrap;
          gap: 4px;
          margin-top: 8px;
        }

        .mono-badge {
          font-family: monospace;
          font-size: 9px;
          background: rgba(255,255,255,0.04);
          border: 1px solid rgba(255,255,255,0.06);
          padding: 2px 6px;
          border-radius: 4px;
          color: #c084fc;
        }

        .ai-info-block {
          display: flex;
          gap: 8px;
          padding: 10px;
          background: rgba(6, 182, 212, 0.05);
          border: 1px solid rgba(6, 182, 212, 0.1);
          border-radius: 8px;
          color: var(--text-main);
          font-size: 11px;
          line-height: 1.4;
        }

        .testing-console {
          margin-top: 14px;
          padding-top: 14px;
          border-top: 1px solid var(--border-color);
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .ai-test-btn {
          background: var(--accent-primary);
          color: white;
          width: 100%;
          border: 1px solid transparent;
        }

        .ai-test-btn:hover {
          background: #9333ea;
        }

        .test-output-box {
          background: #04060a;
          border: 1px solid rgba(139, 92, 246, 0.15);
          padding: 10px;
          border-radius: 8px;
          font-family: monospace;
          font-size: 11px;
          line-height: 1.4;
          max-height: 120px;
          overflow-y: auto;
          color: #e9d5ff;
        }

        .overlay-loading {
          position: absolute;
          inset: 0;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          background: #050508;
          z-index: 100;
        }

        .loader-spinner {
          width: 32px;
          height: 32px;
          border: 3px solid var(--accent-primary);
          border-top-color: transparent;
          border-radius: 50%;
          animation: spinner 0.8s linear infinite;
        }

        @keyframes spinner {
          to { transform: rotate(360deg); }
        }

        /* -------------------------------------------------------------
           HISTORY PANEL WORKSPACE STYLES
           ------------------------------------------------------------- */
        .ai-history-layout {
          display: flex;
          flex: 1;
          width: 100%;
          height: calc(100% - 68px);
          background-color: #fbf9f5;
          overflow: hidden;
        }

        .ai-history-list {
          width: 340px;
          height: 100%;
          border-right: 1px solid #e2e8f0;
          background: #fbf9f5;
          display: flex;
          flex-direction: column;
          overflow-y: auto;
          flex-shrink: 0;
        }

        .ai-history-list-header {
          padding: 16px 20px;
          border-bottom: 1px solid #e2e8f0;
          display: flex;
          justify-content: space-between;
          align-items: center;
          background: #ffffff;
        }

        .ai-history-list-header h3 {
          font-family: var(--font-display);
          font-size: 12px;
          font-weight: 700;
          color: #0f172a;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          margin: 0;
        }

        .ai-history-card {
          padding: 14px 20px;
          border-bottom: 1px solid #e2e8f0;
          cursor: pointer;
          transition: all 0.2s;
          display: flex;
          flex-direction: column;
          gap: 6px;
          background: #fbf9f5;
        }

        .ai-history-card:hover {
          background: #ffffff;
        }

        .ai-history-card.active {
          background: #ffffff;
          border-left: 3px solid #2563eb;
          padding-left: 17px;
          box-shadow: 0 2px 8px rgba(0,0,0,0.04);
        }

        .ai-history-card-top {
          display: flex;
          justify-content: space-between;
          align-items: center;
        }

        .ai-badge-success {
          background: #d1fae5;
          color: #059669;
          border: 1px solid #a7f3d0;
          font-size: 9px;
          padding: 2px 6px;
          border-radius: 4px;
          font-weight: 700;
        }

        .ai-badge-failed {
          background: #fee2e2;
          color: #dc2626;
          border: 1px solid #fca5a5;
          font-size: 9px;
          padding: 2px 6px;
          border-radius: 4px;
          font-weight: 700;
        }

        .ai-history-time {
          font-size: 10px;
          color: #64748b;
        }

        .ai-history-message {
          font-size: 11.5px;
          color: #0f172a;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          font-weight: 500;
        }

        .ai-history-meta {
          display: flex;
          justify-content: space-between;
          font-size: 10px;
          color: #64748b;
        }

        .ai-history-details {
          flex: 1;
          height: 100%;
          padding: 24px;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          gap: 20px;
          background: #ffffff;
        }

        .ai-history-empty {
          flex: 1;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          color: #64748b;
          gap: 12px;
          text-align: center;
        }

        .ai-details-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding-bottom: 20px;
          border-bottom: 1px solid #e2e8f0;
        }

        .ai-details-title h2 {
          font-family: var(--font-display);
          font-size: 18px;
          font-weight: 700;
          color: #0f172a;
          margin: 0;
        }

        .ai-details-title p {
          font-size: 12px;
          color: #64748b;
          margin: 4px 0 0 0;
        }

        .ai-details-stats {
          display: flex;
          gap: 12px;
          align-items: center;
        }

        .ai-stat-pill {
          background: #f8fafc;
          border: 1px solid #cbd5e1;
          padding: 6px 12px;
          border-radius: 8px;
          font-size: 11px;
        }

        .ai-stat-label {
          color: #64748b;
          margin-right: 4px;
        }

        .ai-stat-value {
          font-weight: 600;
          color: #0f172a;
        }

        .ai-visual-execution {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
          padding: 20px;
        }

        .ai-visual-title {
          font-size: 10.5px;
          font-weight: 700;
          color: #64748b;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          margin-bottom: 16px;
        }

        .ai-execution-flow {
          display: flex;
          align-items: center;
          justify-content: space-around;
          position: relative;
          max-width: 800px;
          margin: 0 auto;
        }

        /* CLICKABLE INTERACTIVE HISTORY NODES */
        .ai-execution-node {
          background: #ffffff;
          border: 1px solid #cbd5e1;
          border-radius: 10px;
          padding: 12px 18px;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 6px;
          min-width: 170px;
          position: relative;
          cursor: pointer;
          transition: all 0.2s ease;
          boxShadow: 0 1px 3px rgba(0,0,0,0.04);
        }

        .ai-execution-node:hover {
          transform: translateY(-2px);
          background: #f8fafc;
          border-color: #2563eb;
        }

        .ai-execution-node.selected {
          border-color: #2563eb !important;
          box-shadow: 0 0 12px rgba(37, 99, 235, 0.25) !important;
          background: #ffffff !important;
        }

        .ai-execution-node.success {
          border-color: #a7f3d0;
        }

        .ai-execution-node.failed {
          border-color: #fca5a5;
        }

        .ai-execution-node.skipped {
          opacity: 0.55;
        }

        .ai-node-type-label {
          font-size: 8.5px;
          font-weight: 700;
          text-transform: uppercase;
          color: #64748b;
        }

        .ai-node-name-label {
          font-size: 11.5px;
          font-weight: 700;
          color: #0f172a;
        }

        .ai-node-status-indicator {
          display: flex;
          align-items: center;
          gap: 4px;
          font-size: 9.5px;
          font-weight: 700;
          margin-top: 4px;
        }

        .status-success { color: #059669; }
        .status-failed { color: #dc2626; }
        .status-skipped { color: #64748b; }

        .ai-flow-connector {
          flex: 1;
          height: 2px;
          background: #cbd5e1;
          margin: 0 12px;
          position: relative;
        }

        .ai-flow-connector.active {
          background: #2563eb;
        }

        .ai-inspect-section {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 20px;
        }

        .ai-inspect-box {
          background: #f8fafc;
          border: 1px solid #cbd5e1;
          border-radius: 12px;
          padding: 16px;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .ai-inspect-title {
          font-size: 11px;
          font-weight: 700;
          color: #64748b;
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }

        .ai-inspect-content {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          padding: 12px;
          font-family: 'Fira Code', 'Courier New', monospace;
          font-size: 11.5px;
          line-height: 1.5;
          color: #0f172a;
          overflow-x: auto;
          white-space: pre-wrap;
          min-height: 80px;
        }

        /* n8n-style Node Editor Overlay */
        .n8n-node-editor-backdrop {
          position: absolute;
          inset: 0;
          background: rgba(15, 23, 42, 0.4);
          backdrop-filter: blur(4px);
          z-index: 999;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .n8n-node-editor {
          position: absolute;
          inset: 12px;
          background: #ffffff;
          z-index: 1000;
          display: flex;
          flex-direction: column;
          color: #0f172a;
          border-radius: 12px;
          border: 1px solid #cbd5e1;
          box-shadow: 0 20px 50px rgba(0,0,0,0.15);
          overflow: hidden;
          font-family: var(--font-family);
          animation: n8nSlideUp 0.2s cubic-bezier(0.16, 1, 0.3, 1);
        }

        @keyframes n8nSlideUp {
          from { transform: translateY(20px); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }

        .n8n-editor-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 12px 24px;
          background: #f8fafc;
          border-bottom: 1px solid #e2e8f0;
          flex-shrink: 0;
        }

        .n8n-header-left {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .n8n-node-icon {
          width: 32px;
          height: 32px;
          border-radius: 8px;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .n8n-node-icon.trigger { background: rgba(16, 185, 129, 0.15); color: #10b981; }
        .n8n-node-icon.ai { background: rgba(168, 85, 247, 0.15); color: #a855f7; }
        .n8n-node-icon.send { background: rgba(59, 130, 246, 0.15); color: #3b82f6; }
        .n8n-node-icon.memory { background: rgba(167, 139, 250, 0.15); color: #a78bfa; }
        .n8n-node-icon.sheets { background: rgba(16, 185, 129, 0.15); color: #10b981; }

        .n8n-node-title-area h2 {
          font-size: 14px;
          font-weight: 700;
          color: #0f172a;
          margin: 0;
          font-family: var(--font-display);
        }

        .n8n-node-title-area p {
          font-size: 10px;
          color: #64748b;
          margin: 2px 0 0 0;
          font-family: monospace;
        }

        .n8n-editor-columns {
          display: flex;
          flex: 1;
          overflow: hidden;
          height: calc(100% - 56px);
        }

        .n8n-column {
          display: flex;
          flex-direction: column;
          border-right: 1px solid #e2e8f0;
          height: 100%;
        }

        .n8n-column:last-child {
          border-right: none;
        }

        .n8n-column.io-col {
          background: #f8fafc;
          width: 320px;
          flex-shrink: 0;
        }

        .n8n-column.param-col {
          flex: 1;
          background: #ffffff;
          overflow-y: auto;
        }

        .n8n-col-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 12px 16px;
          border-bottom: 1px solid #e2e8f0;
          background: #f1f5f9;
          flex-shrink: 0;
        }

        .n8n-col-header h3 {
          font-size: 10.5px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          color: #475569;
          margin: 0;
        }

        .n8n-col-tabs {
          display: flex;
          gap: 4px;
        }

        .n8n-tab-btn {
          background: transparent;
          border: none;
          color: #64748b;
          font-size: 9px;
          font-weight: 700;
          padding: 3px 8px;
          border-radius: 4px;
          cursor: pointer;
          text-transform: uppercase;
        }

        .n8n-tab-btn.active {
          background: #e2e8f0;
          color: #0f172a;
        }

        .n8n-col-body {
          flex: 1;
          padding: 16px;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        .n8n-json-viewer {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          padding: 12px;
          font-family: 'Fira Code', 'Courier New', monospace;
          font-size: 11.5px;
          line-height: 1.5;
          color: #047857;
          overflow-x: auto;
          white-space: pre-wrap;
          flex: 1;
          margin: 0;
        }

        /* Execute Button Section */
        .n8n-execute-bar {
          display: flex;
          justify-content: center;
          padding: 12px 16px;
          border-bottom: 1px solid #e2e8f0;
          background: #f8fafc;
          flex-shrink: 0;
        }

        .n8n-execute-btn {
          background: #f43f5e; /* Rose red */
          color: white;
          font-weight: 700;
          font-size: 10.5px;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          padding: 8px 24px;
          border-radius: 6px;
          border: none;
          cursor: pointer;
          display: flex;
          align-items: center;
          gap: 8px;
          box-shadow: 0 4px 12px rgba(244, 63, 94, 0.2);
          transition: all 0.2s ease;
        }

        .n8n-execute-btn:hover {
          background: #e11d48;
          transform: translateY(-1px);
          box-shadow: 0 6px 16px rgba(244, 63, 94, 0.35);
        }

        .n8n-execute-btn:disabled {
          background: #cbd5e1;
          color: #94a3b8;
          cursor: not-allowed;
          box-shadow: none;
          transform: none;
        }

        .n8n-close-btn {
          background: transparent;
          border: none;
          color: #64748b;
          cursor: pointer;
          width: 32px;
          height: 32px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: all 0.2s;
        }

        .n8n-close-btn:hover {
          background: #e2e8f0;
          color: #0f172a;
        }

        @media (max-width: 768px) {
          .ai-builder-header {
            flex-direction: column !important;
            align-items: flex-start !important;
            padding: 12px !important;
            gap: 12px !important;
            height: auto !important;
          }

          .ai-header-left {
            width: 100% !important;
            justify-content: space-between !important;
            gap: 10px !important;
          }

          .ai-header-actions {
            width: 100% !important;
            justify-content: space-between !important;
            gap: 8px !important;
            flex-wrap: wrap !important;
          }

          .ai-tabs-container {
            width: 100% !important;
            justify-content: space-between !important;
          }

          .ai-tab-btn {
            flex: 1 !important;
            justify-content: center !important;
            padding: 6px 8px !important;
            font-size: 11px !important;
          }

          .ai-inspect-section {
            grid-template-columns: 1fr !important;
            gap: 12px !important;
          }

          .ai-execution-flow {
            flex-direction: column !important;
            gap: 12px !important;
          }

          .ai-flow-connector {
            width: 2px !important;
            height: 20px !important;
            margin: 4px 0 !important;
          }

          .n8n-node-editor-body {
            flex-direction: column !important;
          }

          .n8n-column.io-col {
            width: 100% !important;
            max-height: 200px !important;
          }
        }
      `}</style>

      {/* Top Header Controls bar */}
      <div className="ai-builder-header">
        <div className="ai-header-left">
          {activeView === 'editor' && viewMode === 'editor' && (
            <button
              onClick={() => {
                setViewMode('list');
                setSelectedNode(null);
                fetchFlowsList();
              }}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#94a3b8',
                cursor: 'pointer',
                marginRight: '12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '28px',
                height: '28px',
                borderRadius: '50%',
                transition: 'all 0.2s',
              }}
              className="back-btn-hover"
              title="Back to agents list"
            >
              <ArrowLeft size={16} />
            </button>
          )}

          <div className="ai-header-brand">
            <div className="ai-header-icon">
              <Cpu size={18} />
            </div>
            <div className="ai-header-title">
              {activeView === 'editor' && viewMode === 'editor' ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input
                    type="text"
                    value={tempFlowName}
                    onChange={(e) => setTempFlowName(e.target.value)}
                    onBlur={handleBlurRename}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      borderBottom: '1px solid rgba(255,255,255,0.15)',
                      color: '#0f382c',
                      fontSize: '15px',
                      fontWeight: 600,
                      padding: '2px 4px',
                      outline: 'none',
                      width: '200px'
                    }}
                    title="Click to rename flow agent"
                    placeholder="Unnamed Agent"
                  />
                  <span style={{ fontSize: '9px', padding: '1px 6px', borderRadius: '4px', textTransform: 'uppercase', fontWeight: 600, background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', border: '1px solid rgba(59, 130, 246, 0.3)' }}>AI Agent</span>
                </div>
              ) : (
                <>
                  <h1 style={{ fontSize: '18px', fontWeight: 700, color: '#0f382c', margin: 0 }}>
                    {activeView === 'history' ? 'AI Execution Logs' : 'WhatsApp AI Flows'}
                  </h1>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0 0' }}>
                    {activeView === 'history' ? 'Inspect and debug past executions' : 'Configure automated multi-tenant conversational chatbots and triggers.'}
                  </p>
                </>
              )}
            </div>
          </div>

          {/* Pill Selector Switcher between Canvas and Logs */}
          <div className="ai-tabs-container" style={{ marginLeft: '16px' }}>
            <button
              className={`ai-tab-btn ${activeView === 'editor' ? 'active' : ''}`}
              onClick={() => {
                setActiveView('editor');
                setViewMode('list');
                fetchFlowsList();
              }}
            >
              <Cpu size={12} />
              <span>Flow Editor</span>
            </button>
            <button
              className={`ai-tab-btn ${activeView === 'history' ? 'active' : ''}`}
              onClick={() => {
                setActiveView('history');
                fetchHistory();
              }}
            >
              <Clock size={12} />
              <span>Execution Logs</span>
            </button>
          </div>
        </div>

        {/* Action Controls for visual flow editor list view */}
        {activeView === 'editor' && viewMode === 'list' && (
          <div className="ai-header-actions" style={{ display: 'flex', gap: '8px' }}>
            <input
              type="file"
              ref={aiAgentFileInputRef}
              accept=".json"
              onChange={handleImportAiAgentFile}
              style={{ display: 'none' }}
            />
            <button
              onClick={() => aiAgentFileInputRef.current?.click()}
              className="ai-btn"
              style={{
                background: 'rgba(59, 130, 246, 0.08)',
                borderColor: 'rgba(59, 130, 246, 0.3)',
                color: '#2563eb',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 14px',
                borderRadius: '6px'
              }}
            >
              <Upload size={14} />
              <span>Import Agent JSON</span>
            </button>
            <button
              onClick={handleCreateNewAgent}
              className="ai-btn"
              style={{
                background: 'linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)',
                borderColor: 'transparent',
                color: '#fff',
                fontWeight: 600,
                boxShadow: '0 4px 12px rgba(59, 130, 246, 0.25)',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 16px',
                borderRadius: '6px'
              }}
            >
              <Plus size={14} />
              <span>Create AI Agent</span>
            </button>
          </div>
        )}

        {/* Action Controls for visual flow editor canvas view */}
        {activeView === 'editor' && viewMode === 'editor' && (
          <div className="ai-header-actions">
            {/* Active status Switch Toggle */}
            <div className="ai-status-toggle">
              <span className="ai-status-label">Flow Status:</span>
              <label className="ai-toggle-switch">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                />
                <span className="ai-toggle-slider"></span>
              </label>
              <span className={`ai-status-value ${isActive ? 'active' : 'inactive'}`}>
                {isActive ? 'Active' : 'Inactive'}
              </span>
            </div>

            <button
              onClick={handleReset}
              className="ai-btn ai-btn-reset"
              title="Reset canvas nodes to template values"
            >
              <RotateCcw size={13} />
              <span>Reset Canvas</span>
            </button>

            <button
              onClick={() => handleExportAiAgent()}
              className="ai-btn"
              title="Export AI Agent workflow as JSON file"
              style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <Download size={13} />
              <span>Export JSON</span>
            </button>

            <button
              onClick={handleSave}
              disabled={isSaving}
              className="ai-btn ai-btn-save"
              style={{ opacity: isSaving ? 0.7 : 1 }}
            >
              <Save size={13} />
              <span>{isSaving ? 'Saving...' : 'Save Flow'}</span>
            </button>
          </div>
        )}

        {/* Action Controls for history view */}
        {activeView === 'history' && (
          <div className="ai-header-actions">
            <button
              onClick={fetchHistory}
              disabled={isHistoryLoading}
              className="ai-btn ai-btn-reset"
            >
              <RotateCcw size={13} />
              <span>Refresh Logs</span>
            </button>
          </div>
        )}
      </div>

      {/* -------------------------------------------------------------
          VIEW 1: VISUAL CANVAS NODE EDITOR
          ------------------------------------------------------------- */}
      {activeView === 'editor' && (
        <>
          {isLoading && (
            <div className="overlay-loading" style={{ backgroundColor: 'rgba(251, 249, 245, 0.92)', backdropFilter: 'blur(8px)', zIndex: 9999, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
              <div className="loader-spinner" style={{ width: '36px', height: '36px', border: '3px solid #cbd5e1', borderTopColor: '#2563eb', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }}></div>
              <p style={{ fontSize: '13px', color: '#0f172a', fontWeight: 600, marginTop: '12px' }}>Loading AI workspace canvas...</p>
            </div>
          )}

          {/* A. AGENT GRID LISTING VIEW */}
          {viewMode === 'list' && (
            <div className="ai-list-container" style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 120px)', padding: '32px', overflowY: 'auto' }}>

              {/* Stats Bar */}
              <div className="stats-grid-flows" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '20px', marginBottom: '32px' }}>
                <div className="stat-card-flows glass-panel-flows" style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '12px', padding: '20px', display: 'flex', alignItems: 'center', gap: '16px', boxShadow: '0 2px 8px rgba(0,0,0,0.04)' }}>
                  <div className="stat-icon-flows" style={{ fontSize: '24px', background: '#eff6ff', border: '1px solid #bfdbfe', width: '48px', height: '48px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>🔀</div>
                  <div className="stat-details-flows">
                    <h3 style={{ margin: 0, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#64748b', fontWeight: 600 }}>Total Agents</h3>
                    <p style={{ margin: '4px 0 0 0', fontSize: '20px', fontWeight: 700, color: '#0f172a' }}>{flowsList.length}</p>
                  </div>
                </div>
                <div className="stat-card-flows glass-panel-flows" style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '12px', padding: '20px', display: 'flex', alignItems: 'center', gap: '16px', boxShadow: '0 2px 8px rgba(0,0,0,0.04)' }}>
                  <div className="stat-icon-flows" style={{ fontSize: '24px', background: '#ecfdf5', border: '1px solid #a7f3d0', width: '48px', height: '48px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>🟢</div>
                  <div className="stat-details-flows">
                    <h3 style={{ margin: 0, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#64748b', fontWeight: 600 }}>Active Agent</h3>
                    <p style={{ margin: '4px 0 0 0', fontSize: '20px', fontWeight: 700, color: '#0f172a' }}>{flowsList.find(f => f.isActive)?.name || 'None'}</p>
                  </div>
                </div>
                <div className="stat-card-flows glass-panel-flows" style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '12px', padding: '20px', display: 'flex', alignItems: 'center', gap: '16px', boxShadow: '0 2px 8px rgba(0,0,0,0.04)' }}>
                  <div className="stat-icon-flows" style={{ fontSize: '24px', background: '#f5f3ff', border: '1px solid #ddd6fe', width: '48px', height: '48px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>⚡</div>
                  <div className="stat-details-flows">
                    <h3 style={{ margin: 0, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#64748b', fontWeight: 600 }}>AI Pipeline</h3>
                    <p style={{ margin: '4px 0 0 0', fontSize: '16px', fontWeight: 700, color: '#059669' }}>Status: Active</p>
                  </div>
                </div>
              </div>

              {/* Filter Tabs */}
              <div className="ai-filter-tabs-container" style={{
                display: 'flex',
                gap: '8px',
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                padding: '4px',
                borderRadius: '8px',
                width: 'fit-content',
                marginBottom: '24px'
              }}>
                <button
                  onClick={() => setFlowFilter('all')}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontWeight: 600,
                    background: flowFilter === 'all' ? '#e2e8f0' : 'transparent',
                    color: flowFilter === 'all' ? '#0f172a' : '#64748b',
                    border: 'none',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                  }}
                >
                  📂 All ({flowsList.length})
                </button>
                <button
                  onClick={() => setFlowFilter('active')}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontWeight: 600,
                    background: flowFilter === 'active' ? '#d1fae5' : 'transparent',
                    color: flowFilter === 'active' ? '#059669' : '#64748b',
                    border: 'none',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                  }}
                >
                  🟢 Active ({flowsList.filter(f => f.isActive).length})
                </button>
                <button
                  onClick={() => setFlowFilter('inactive')}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontWeight: 600,
                    background: flowFilter === 'inactive' ? '#fee2e2' : 'transparent',
                    color: flowFilter === 'inactive' ? '#dc2626' : '#64748b',
                    border: 'none',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                  }}
                >
                  🔴 Inactive ({flowsList.filter(f => !f.isActive).length})
                </button>
              </div>

              {/* List Card Grid */}
              <div className="workflows-grid-flows" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '20px' }}>
                {flowsList.filter(f => {
                  if (flowFilter === 'active') return f.isActive;
                  if (flowFilter === 'inactive') return !f.isActive;
                  return true;
                }).map((wf) => (
                  <div
                    key={wf._id}
                    className="workflow-card-flows glass-panel-flows"
                    onClick={() => {
                      setCurrentFlowId(wf._id);
                      setTempFlowName(wf.name || '');
                      setNodes(wf.nodes || []);
                      setEdges(wf.edges || []);
                      setIsActive(wf.isActive || false);
                      setViewMode('editor');
                      // Auto fit view
                      setTimeout(() => {
                        if (reactFlowInstance) reactFlowInstance.fitView({ padding: 0.2 });
                      }, 150);
                    }}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderRadius: '12px',
                      padding: '20px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px',
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.04)'
                    }}
                  >
                    <div className="wf-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 700, color: '#0f172a' }}>{wf.name}</h3>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <span style={{ fontSize: '9px', padding: '1px 6px', borderRadius: '4px', textTransform: 'uppercase', fontWeight: 600, background: '#e0f2fe', color: '#0284c7', border: '1px solid #bae6fd' }}>AI Agent</span>
                        <span style={{ fontSize: '9px', padding: '1px 6px', borderRadius: '4px', textTransform: 'uppercase', fontWeight: 600, background: wf.isActive ? '#d1fae5' : '#f1f5f9', color: wf.isActive ? '#059669' : '#64748b', border: wf.isActive ? '1px solid #a7f3d0' : '1px solid #e2e8f0' }}>
                          {wf.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                    </div>

                    <div className="wf-card-body" style={{ flex: 1 }}>
                      <p style={{ margin: 0, fontSize: '11px', color: '#64748b' }}>Visual AI Workflow Integration</p>
                      <p style={{ margin: '4px 0 0 0', fontSize: '11px', color: '#0284c7', fontWeight: 600 }}>Total Nodes: <strong>{wf.nodes?.length || 0} blocks</strong></p>
                    </div>

                    <div className="wf-card-footer" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #e2e8f0', paddingTop: '10px' }}>
                      <div className="wf-card-footer-toggle" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '11px', color: '#64748b' }}>Run agent:</span>
                        <label className="ai-toggle-switch" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={wf.isActive}
                            onChange={(e) => handleToggleActive(wf._id, e)}
                          />
                          <span className="ai-toggle-slider"></span>
                        </label>
                      </div>
                      <div className="wf-card-footer-actions" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        <button
                          className="ai-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleExportAiAgent(wf);
                          }}
                          style={{
                            fontSize: '11px',
                            padding: '4px 8px',
                            height: '28px',
                            borderRadius: '4px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px',
                            borderColor: '#cbd5e1',
                            color: '#334155'
                          }}
                          title="Export AI Agent as JSON file"
                        >
                          <Download size={12} /> Export
                        </button>
                        <button
                          className="ai-btn"
                          onClick={(e) => handleDeleteFlowCard(wf._id, e)}
                          style={{
                            borderColor: '#fca5a5',
                            color: '#dc2626',
                            background: '#fee2e2',
                            fontSize: '11px',
                            padding: '4px 10px',
                            height: '28px',
                            borderRadius: '4px',
                            fontWeight: 600
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* B. VISUAL WORKSPACE EDITOR VIEW */}
          {viewMode === 'editor' && (
            <div className="ai-workspace" style={{ display: 'flex', flex: 1, height: 'calc(100vh - 120px)', position: 'relative', overflow: 'hidden' }}>

              {/* Left Column: Node Blocks Sidebar */}
              <div className="ai-node-blocks-sidebar" style={{ width: '240px', background: '#fbf9f5', borderRight: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
                <div style={{ padding: '16px', borderBottom: '1px solid #e2e8f0' }}>
                  <h3 style={{ margin: 0, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#64748b', fontWeight: 700 }}>Node Blocks</h3>
                  <p style={{ margin: '4px 0 0 0', fontSize: '10px', color: '#94a3b8' }}>Drag blocks onto the canvas to build your AI agent.</p>
                </div>
                <div style={{ flex: 1, padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px', overflowY: 'auto' }}>

                  {/* 1. WhatsApp Trigger */}
                  <div
                    className="draggable-node-block"
                    draggable
                    onDragStart={(e) => onDragStart(e, 'whatsapp_trigger')}
                    onClick={() => addNode('whatsapp_trigger')}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderLeft: '4px solid #10b981',
                      borderRadius: '8px',
                      padding: '10px 12px',
                      cursor: 'grab',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      transition: 'all 0.2s',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
                    }}
                  >
                    <div style={{ background: '#ecfdf5', color: '#059669', width: '32px', height: '32px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <MessageSquare size={16} />
                    </div>
                    <div>
                      <h4 style={{ margin: 0, fontSize: '11.5px', fontWeight: 700, color: '#0f172a' }}>WhatsApp Trigger</h4>
                      <p style={{ margin: '2px 0 0 0', fontSize: '9.5px', color: '#64748b' }}>Triggers on incoming messages</p>
                    </div>
                  </div>

                  {/* 2. AI / LLM Node */}
                  <div
                    className="draggable-node-block"
                    draggable
                    onDragStart={(e) => onDragStart(e, 'ai_llm')}
                    onClick={() => addNode('ai_llm')}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderLeft: '4px solid #8b5cf6',
                      borderRadius: '8px',
                      padding: '10px 12px',
                      cursor: 'grab',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      transition: 'all 0.2s',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
                    }}
                  >
                    <div style={{ background: '#f3e8ff', color: '#7c3aed', width: '32px', height: '32px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Sparkles size={16} />
                    </div>
                    <div>
                      <h4 style={{ margin: 0, fontSize: '11.5px', fontWeight: 700, color: '#0f172a' }}>AI / LLM Node</h4>
                      <p style={{ margin: '2px 0 0 0', fontSize: '9.5px', color: '#64748b' }}>Generates AI chat completions</p>
                    </div>
                  </div>

                  {/* 3. Send WhatsApp Message */}
                  <div
                    className="draggable-node-block"
                    draggable
                    onDragStart={(e) => onDragStart(e, 'whatsapp_send')}
                    onClick={() => addNode('whatsapp_send')}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderLeft: '4px solid #3b82f6',
                      borderRadius: '8px',
                      padding: '10px 12px',
                      cursor: 'grab',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      transition: 'all 0.2s',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
                    }}
                  >
                    <div style={{ background: '#eff6ff', color: '#2563eb', width: '32px', height: '32px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Send size={16} />
                    </div>
                    <div>
                      <h4 style={{ margin: 0, fontSize: '11.5px', fontWeight: 700, color: '#0f172a' }}>Send Message</h4>
                      <p style={{ margin: '2px 0 0 0', fontSize: '9.5px', color: '#64748b' }}>Delivers outbound messages</p>
                    </div>
                  </div>

                  {/* 4. Simple Memory */}
                  <div
                    className="draggable-node-block"
                    draggable
                    onDragStart={(e) => onDragStart(e, 'simple_memory')}
                    onClick={() => addNode('simple_memory')}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderLeft: '4px solid #a78bfa',
                      borderRadius: '8px',
                      padding: '10px 12px',
                      cursor: 'grab',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      transition: 'all 0.2s',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
                    }}
                  >
                    <div style={{ background: '#f5f3ff', color: '#7c3aed', width: '32px', height: '32px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Database size={16} />
                    </div>
                    <div>
                      <h4 style={{ margin: 0, fontSize: '11.5px', fontWeight: 700, color: '#0f172a' }}>Simple Memory</h4>
                      <p style={{ margin: '2px 0 0 0', fontSize: '9.5px', color: '#64748b' }}>Stores conversation context</p>
                    </div>
                  </div>

                  {/* 5. Google Sheets */}
                  <div
                    className="draggable-node-block"
                    draggable
                    onDragStart={(e) => onDragStart(e, 'google_sheets')}
                    onClick={() => addNode('google_sheets')}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderLeft: '4px solid #10b981',
                      borderRadius: '8px',
                      padding: '10px 12px',
                      cursor: 'grab',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      transition: 'all 0.2s',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
                    }}
                  >
                    <div style={{ background: '#ecfdf5', color: '#059669', width: '32px', height: '32px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <FileSpreadsheet size={16} />
                    </div>
                    <div>
                      <h4 style={{ margin: 0, fontSize: '11.5px', fontWeight: 700, color: '#0f172a' }}>Google Sheets</h4>
                      <p style={{ margin: '2px 0 0 0', fontSize: '9.5px', color: '#64748b' }}>Lookup & write data rows</p>
                    </div>
                  </div>

                  {/* 6. MongoDB Atlas */}
                  <div
                    className="draggable-node-block"
                    draggable
                    onDragStart={(e) => onDragStart(e, 'mongodb_atlas')}
                    onClick={() => addNode('mongodb_atlas')}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderLeft: '4px solid #10b981',
                      borderRadius: '8px',
                      padding: '10px 12px',
                      cursor: 'grab',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      transition: 'all 0.2s',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
                    }}
                  >
                    <div style={{ background: '#ecfdf5', color: '#10b981', width: '32px', height: '32px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Database size={16} />
                    </div>
                    <div>
                      <h4 style={{ margin: 0, fontSize: '11.5px', fontWeight: 700, color: '#0f172a' }}>MongoDB Atlas</h4>
                      <p style={{ margin: '2px 0 0 0', fontSize: '9.5px', color: '#64748b' }}>Vector store & data collections</p>
                    </div>
                  </div>

                  {/* 6. OpenAI Vision */}
                  <div
                    className="draggable-node-block"
                    draggable
                    onDragStart={(e) => onDragStart(e, 'openai_vision')}
                    onClick={() => addNode('openai_vision')}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderLeft: '4px solid #a855f7',
                      borderRadius: '8px',
                      padding: '10px 12px',
                      cursor: 'grab',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      transition: 'all 0.2s',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
                    }}
                  >
                    <div style={{ background: '#f3e8ff', color: '#9333ea', width: '32px', height: '32px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Eye size={16} />
                    </div>
                    <div>
                      <h4 style={{ margin: 0, fontSize: '11.5px', fontWeight: 700, color: '#0f172a' }}>OpenAI Vision</h4>
                      <p style={{ margin: '2px 0 0 0', fontSize: '9.5px', color: '#64748b' }}>Analyze WhatsApp images</p>
                    </div>
                  </div>

                  {/* 7. If / Else Condition Node */}
                  <div
                    className="draggable-node-block"
                    draggable
                    onDragStart={(e) => onDragStart(e, 'if_else')}
                    onClick={() => addNode('if_else')}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderLeft: '4px solid #f59e0b',
                      borderRadius: '8px',
                      padding: '10px 12px',
                      cursor: 'grab',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      transition: 'all 0.2s',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
                    }}
                  >
                    <div style={{ background: '#fffbeb', color: '#d97706', width: '32px', height: '32px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <GitFork size={16} />
                    </div>
                    <div>
                      <h4 style={{ margin: 0, fontSize: '11.5px', fontWeight: 700, color: '#0f172a' }}>If / Else Node</h4>
                      <p style={{ margin: '2px 0 0 0', fontSize: '9.5px', color: '#64748b' }}>Conditional branch evaluation</p>
                    </div>
                  </div>

                  {/* 8. Voice STT (Whisper) Node */}
                  <div
                    className="draggable-node-block"
                    draggable
                    onDragStart={(e) => onDragStart(e, 'voice_stt')}
                    onClick={() => addNode('voice_stt')}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderLeft: '4px solid #06b6d4',
                      borderRadius: '8px',
                      padding: '10px 12px',
                      cursor: 'grab',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      transition: 'all 0.2s',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
                    }}
                  >
                    <div style={{ background: '#ecfeff', color: '#0891b2', width: '32px', height: '32px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Mic size={16} />
                    </div>
                    <div>
                      <h4 style={{ margin: 0, fontSize: '11.5px', fontWeight: 700, color: '#0f172a' }}>Voice STT (Whisper)</h4>
                      <p style={{ margin: '2px 0 0 0', fontSize: '9.5px', color: '#64748b' }}>Transcribe voice to text</p>
                    </div>
                  </div>

                  {/* 9. Text-to-Speech (TTS) Node */}
                  <div
                    className="draggable-node-block"
                    draggable
                    onDragStart={(e) => onDragStart(e, 'voice_tts')}
                    onClick={() => addNode('voice_tts')}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderLeft: '4px solid #ec4899',
                      borderRadius: '8px',
                      padding: '10px 12px',
                      cursor: 'grab',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      transition: 'all 0.2s',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
                    }}
                  >
                    <div style={{ background: '#fdf2f8', color: '#db2777', width: '32px', height: '32px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Volume2 size={16} />
                    </div>
                    <div>
                      <h4 style={{ margin: 0, fontSize: '11.5px', fontWeight: 700, color: '#0f172a' }}>Text-to-Speech (TTS)</h4>
                      <p style={{ margin: '2px 0 0 0', fontSize: '9.5px', color: '#64748b' }}>Convert text to voice note</p>
                    </div>
                  </div>

                </div>
              </div>

              {/* Middle: Canvas Editor */}
              <div
                className="ai-canvas-container"
                style={{ flex: 1, height: '100%', position: 'relative', outline: 'none' }}
                onDragOver={onDragOver}
                onDrop={onDrop}
                tabIndex={0}
                onKeyDown={handleKeyDown}
              >
                <ReactFlow
                  nodes={nodes}
                  edges={edges}
                  onNodesChange={onNodesChange}
                  onEdgesChange={onEdgesChange}
                  onConnect={onConnect}
                  onNodeClick={onNodeClick}
                  onPaneClick={onPaneClick}
                  onEdgeClick={onEdgeClick}
                  nodeTypes={nodeTypes}
                  onInit={setReactFlowInstance}
                  fitView
                  style={{ width: '100%', height: '100%' }}
                >
                  <Background color="#cbd5e1" gap={16} size={1} />
                  <Controls style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '8px', color: '#0f172a' }} />
                </ReactFlow>
              </div>

              {/* Right Column: Split Properties Sidebar */}
              {selectedNode && (
                <div className="ai-properties-sidebar" style={{ width: '380px', background: '#ffffff', borderLeft: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', flexShrink: 0, height: '100%', position: 'relative' }}>
                  {(() => {
                    // Define JSON input/output schemas
                    const triggerInputJson = copiedLogData ? {
                      event: "messages",
                      platform: "whatsapp",
                      phone_number_id: "1178079175384793",
                      metadata: {
                        display_phone_number: "15556549046",
                        phone_number_id: "1178079175384793"
                      }
                    } : {
                      object: "whatsapp_business_account",
                      entry: [
                        {
                          id: "1443564547538811",
                          changes: [
                            {
                              value: {
                                messaging_product: "whatsapp",
                                metadata: {
                                  display_phone_number: "15556549046",
                                  phone_number_id: "1178079175384793"
                                },
                                contacts: [
                                  {
                                    profile: { name: "Dhruvin Patel" },
                                    wa_id: "919876543210"
                                  }
                                ],
                                messages: [
                                  {
                                    from: "919876543210",
                                    id: "wamid.HBgLOTE2MzUzNTgwODU1FQIAEhgWM0VCMDlDRENBOTkwMTM4QkQ4MkM1OAA=",
                                    timestamp: "1724683072",
                                    text: { body: simMessage || "Hello, CRM testing AI flow!" },
                                    type: "text"
                                  }
                                ]
                              },
                              field: "messages"
                            }
                          ]
                        }
                      ]
                    };

                    const outputKey = selectedNode.data.outputKey || 'ai_response';

                    const triggerOutputJson = copiedLogData ? {
                      wa_id: copiedLogData.contactPhone,
                      name: copiedLogData.contactName?.trim(),
                      message: copiedLogData.incomingMessage
                    } : {
                      wa_id: "919876543210",
                      name: "Dhruvin Patel",
                      message: simMessage || "Hello, CRM testing AI flow!"
                    };

                    const aiInputJson = copiedLogData ? {
                      wa_id: copiedLogData.contactPhone,
                      name: copiedLogData.contactName?.trim(),
                      message: copiedLogData.incomingMessage
                    } : {
                      wa_id: "919876543210",
                      name: "Dhruvin Patel",
                      message: testMessage || "Hello, tell me a quick joke!"
                    };

                    let aiOutputJson: any = { status: "pending_execution" };
                    if (isTesting) {
                      aiOutputJson = { status: "generating_ai_completion..." };
                    } else if (testOutput) {
                      aiOutputJson = { [outputKey]: testOutput };
                    } else if (copiedLogData) {
                      aiOutputJson = {
                        status: copiedLogData.status,
                        [outputKey]: copiedLogData.response,
                        error: copiedLogData.error || undefined
                      };
                    }

                    const resolvedAiResponse = testOutput || (copiedLogData ? copiedLogData.response : testBody);

                    const sendInputJson = copiedLogData ? {
                      wa_id: copiedLogData.contactPhone,
                      name: copiedLogData.contactName?.trim(),
                      message: copiedLogData.incomingMessage,
                      [outputKey]: resolvedAiResponse
                    } : {
                      wa_id: testPhone || "919876543210",
                      name: "Dhruvin Patel",
                      message: testMessage || "Hello, tell me a quick joke!",
                      [outputKey]: resolvedAiResponse || "Hello from visual send node!"
                    };

                    let sendOutputJson: any = { status: "pending_execution" };
                    if (isSendingTest) {
                      sendOutputJson = { status: "delivering_test_message..." };
                    } else if (sendTestOutput) {
                      if (sendTestOutput.startsWith('Succeeded!')) {
                        sendOutputJson = {
                          messaging_product: "whatsapp",
                          contacts: [
                            {
                              input: testPhone || "919876543210",
                              wa_id: testPhone || "919876543210"
                            }
                          ],
                          messages: [
                            {
                              id: sendTestOutput.replace('Succeeded! Meta Message ID: ', '')
                            }
                          ]
                        };
                      } else {
                        sendOutputJson = {
                          error: sendTestOutput
                        };
                      }
                    } else if (copiedLogData) {
                      sendOutputJson = {
                        status: copiedLogData.status,
                        meta_api: copiedLogData.status === 'success' ? "Message sent successfully" : "Failed",
                        recipient_phone: copiedLogData.contactPhone,
                        sent_body: copiedLogData.response,
                        error: copiedLogData.error || undefined
                      };
                    }

                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>

                        {/* Properties Header */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px', borderBottom: '1px solid var(--border-color, #e2e8f0)' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <div className={`n8n-node-icon ${selectedNode.type === 'whatsapp_trigger' ? 'trigger' : selectedNode.type === 'ai_llm' ? 'ai' : selectedNode.type === 'simple_memory' ? 'memory' : selectedNode.type === 'google_sheets' ? 'sheets' : selectedNode.type === 'mongodb_atlas' ? 'mongodb' : 'send'}`} style={{ width: '28px', height: '28px', borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: selectedNode.type === 'mongodb_atlas' ? 'rgba(16, 185, 129, 0.15)' : undefined }}>
                              {selectedNode.type === 'whatsapp_trigger' && <MessageSquare size={14} />}
                              {selectedNode.type === 'ai_llm' && <Sparkles size={14} />}
                              {selectedNode.type === 'whatsapp_send' && <Send size={14} />}
                              {selectedNode.type === 'simple_memory' && <Database size={14} />}
                              {selectedNode.type === 'google_sheets' && <FileSpreadsheet size={14} />}
                              {selectedNode.type === 'mongodb_atlas' && <Database size={14} style={{ color: '#10b981' }} />}
                              {selectedNode.type === 'openai_vision' && <Eye size={14} />}
                              {selectedNode.type === 'if_else' && <GitFork size={14} />}
                              {selectedNode.type === 'voice_stt' && <Mic size={14} />}
                              {selectedNode.type === 'voice_tts' && <Volume2 size={14} />}
                            </div>
                            <div>
                              <h3 style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main, #0f172a)', margin: 0 }}>
                                {selectedNode.type === 'mongodb_atlas' ? (selectedNode.data?.label || 'MongoDB Atlas') : (selectedNode.data?.label || selectedNode.id)}
                              </h3>
                              <span style={{ fontSize: '10px', color: 'var(--text-muted, #64748b)' }}>ID: {selectedNode.id}</span>
                            </div>
                          </div>
                          <button onClick={() => setSelectedNode(null)} style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer', fontSize: '20px', fontWeight: 300 }} title="Close parameters panel">&times;</button>
                        </div>

                        {/* Tab buttons */}
                        <div style={{ display: 'flex', gap: '6px', background: 'var(--bg-subtle, rgba(0,0,0,0.03))', borderBottom: '1px solid var(--border-color, #e2e8f0)', padding: '6px 12px' }}>
                          {[
                            { id: 'parameters', label: 'Parameters' },
                            { id: 'input', label: 'Input' },
                            { id: 'output', label: 'Output' }
                          ].map(tab => {
                            const isActive = activePropertyTab === tab.id;
                            return (
                              <button
                                key={tab.id}
                                onClick={() => setActivePropertyTab(tab.id as any)}
                                style={{
                                  flex: 1,
                                  padding: '7px 10px',
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  borderRadius: '6px',
                                  border: isActive ? '1px solid #10b981' : '1px solid transparent',
                                  cursor: 'pointer',
                                  background: isActive ? '#10b981' : 'transparent',
                                  color: isActive ? '#ffffff' : 'var(--text-muted, #64748b)',
                                  textTransform: 'uppercase',
                                  letterSpacing: '0.5px',
                                  transition: 'all 0.15s ease',
                                  boxShadow: isActive ? '0 2px 4px rgba(16, 185, 129, 0.25)' : 'none'
                                }}
                              >
                                {tab.label}
                              </button>
                            );
                          })}
                        </div>

                        {/* Content panel */}
                        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', padding: '16px' }}>

                          {/* A. Parameters Tab */}
                          {activePropertyTab === 'parameters' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

                              {/* Execute bar */}
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.04)', paddingBottom: '12px' }}>
                                {selectedNode.type === 'whatsapp_trigger' && (
                                  <button
                                    onClick={simulateWebhookTrigger}
                                    disabled={isSimulating}
                                    className="n8n-execute-btn"
                                    style={{ padding: '6px 12px', fontSize: '10px' }}
                                  >
                                    <Play size={10} fill="white" style={{ marginRight: '4px' }} />
                                    <span>{isSimulating ? 'Running...' : 'Execute'}</span>
                                  </button>
                                )}
                                {selectedNode.type === 'ai_llm' && (
                                  <button
                                    onClick={testAiCompletion}
                                    disabled={isTesting}
                                    className="n8n-execute-btn"
                                    style={{ padding: '6px 12px', fontSize: '10px' }}
                                  >
                                    <Play size={10} fill="white" style={{ marginRight: '4px' }} />
                                    <span>{isTesting ? 'Running...' : 'Execute'}</span>
                                  </button>
                                )}
                                {selectedNode.type === 'whatsapp_send' && (
                                  <button
                                    onClick={testSendNodeDispatch}
                                    disabled={isSendingTest}
                                    className="n8n-execute-btn"
                                    style={{ padding: '6px 12px', fontSize: '10px' }}
                                  >
                                    <Play size={10} fill="white" style={{ marginRight: '4px' }} />
                                    <span>{isSendingTest ? 'Running...' : 'Execute'}</span>
                                  </button>
                                )}

                                <button
                                  onClick={() => {
                                    showConfirmModal(
                                      'Delete Node',
                                      `Are you sure you want to delete node "${selectedNode.data?.label || selectedNode.id}"? This will delete all its linked edges.`,
                                      () => {
                                        setNodes((nds) => nds.filter((n) => n.id !== selectedNode.id));
                                        setEdges((eds) => eds.filter((e) => e.source !== selectedNode.id && e.target !== selectedNode.id));
                                        setSelectedNode(null);
                                        showToastMsg('Node deleted successfully from canvas.', 'info');
                                      }
                                    );
                                  }}
                                  className="ai-btn"
                                  style={{
                                    borderColor: '#ef4444',
                                    color: '#f87171',
                                    background: 'rgba(239, 68, 68, 0.1)',
                                    fontSize: '10px',
                                    padding: '4px 10px',
                                    height: '26px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    borderRadius: '4px'
                                  }}
                                >
                                  <Trash2 size={10} />
                                  <span>Delete Node</span>
                                </button>
                              </div>

                              {/* Trigger inputs */}
                              {selectedNode.type === 'whatsapp_trigger' && (
                                <>
                                  <div className="ai-info-block" style={{ borderLeftColor: '#10b981' }}>
                                    <Info size={14} style={{ color: '#10b981', flexShrink: 0, marginTop: '2px' }} />
                                    <p style={{ margin: 0, fontSize: '11px', color: '#94a3b8' }}>
                                      This Trigger simulations sends incoming webhook events to resolve upstream flows.
                                    </p>
                                  </div>
                                  <div className="ai-form-group">
                                    <label className="ai-label">Trigger Test Message Body</label>
                                    <input
                                      type="text"
                                      value={simMessage}
                                      onChange={(e) => setSimMessage(e.target.value)}
                                      className="ai-input"
                                      placeholder="Simulate user message body..."
                                    />
                                  </div>
                                </>
                              )}

                              {/* AI Node inputs */}
                              {selectedNode.type === 'ai_llm' && (
                                <>
                                  <div className="ai-form-group">
                                    <label className="ai-label">AI Model Provider</label>
                                    <select
                                      value={selectedNode.data.provider || 'gemini'}
                                      onChange={(e) => {
                                        const prov = e.target.value;
                                        const defaultModel = prov === 'gemini' ? 'gemini-1.5-flash' : 'gpt-4o-mini';
                                        handleNodeDataChange('provider', prov);
                                        handleNodeDataChange('model', defaultModel);
                                      }}
                                      className="ai-select"
                                    >
                                      <option value="gemini">Google Gemini</option>
                                      <option value="openai">OpenAI ChatGPT</option>
                                    </select>
                                  </div>

                                  <div className="ai-form-group">
                                    <label className="ai-label">Model</label>
                                    <select
                                      value={selectedNode.data.model || 'gemini-1.5-flash'}
                                      onChange={(e) => handleNodeDataChange('model', e.target.value)}
                                      className="ai-select"
                                    >
                                      {getProviderModels(selectedNode.data.provider || 'gemini').map((m) => (
                                        <option key={m.val} value={m.val}>{m.label}</option>
                                      ))}
                                    </select>
                                  </div>

                                  <div className="ai-form-group">
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                      <label className="ai-label">API key credentials</label>
                                      <button
                                        onClick={() => setShowApiKey(!showApiKey)}
                                        style={{ background: 'transparent', border: 'none', color: '#3b82f6', fontSize: '9px', cursor: 'pointer' }}
                                      >
                                        {showApiKey ? 'Hide Key' : 'Reveal'}
                                      </button>
                                    </div>
                                    <input
                                      type={showApiKey ? 'text' : 'password'}
                                      value={selectedNode.data.apiKey || ''}
                                      onChange={(e) => handleNodeDataChange('apiKey', e.target.value)}
                                      className="ai-input"
                                      placeholder={selectedNode.data.provider === 'gemini' ? 'AIzaSy...' : 'sk-proj-...'}
                                    />
                                  </div>

                                  <div className="ai-form-group">
                                    <label className="ai-label">System instructions</label>
                                    <textarea
                                      rows={3}
                                      value={selectedNode.data.systemPrompt || ''}
                                      onChange={(e) => handleNodeDataChange('systemPrompt', e.target.value)}
                                      className="ai-textarea"
                                    />
                                  </div>

                                  <div className="ai-form-group">
                                    <label className="ai-label">User Prompt Template</label>
                                    <textarea
                                      rows={2}
                                      value={selectedNode.data.userPrompt || '{{message}}'}
                                      onChange={(e) => handleNodeDataChange('userPrompt', e.target.value)}
                                      className="ai-textarea"
                                    />
                                  </div>

                                  <div className="ai-form-group">
                                    <label className="ai-label">Prompt Message (Test Input)</label>
                                    <input
                                      type="text"
                                      value={testMessage}
                                      onChange={(e) => setTestMessage(e.target.value)}
                                      className="ai-input"
                                    />
                                  </div>

                                  <div className="ai-form-group">
                                    <label className="ai-label">Output Variable Key</label>
                                    <input
                                      type="text"
                                      value={selectedNode.data.outputKey || 'ai_response'}
                                      onChange={(e) => handleNodeDataChange('outputKey', e.target.value)}
                                      className="ai-input"
                                      style={{ color: '#c084fc', fontWeight: 'bold' }}
                                    />
                                  </div>
                                </>
                              )}

                              {/* Send Node inputs */}
                              {selectedNode.type === 'whatsapp_send' && (
                                <>
                                  <div className="ai-form-group">
                                    <label className="ai-label">Recipient's Phone Number</label>
                                    <input
                                      type="text"
                                      value={selectedNode.data.phone || '{{wa_id}}'}
                                      onChange={(e) => handleNodeDataChange('phone', e.target.value)}
                                      className="ai-input"
                                    />
                                  </div>

                                  <div className="ai-form-group">
                                    <label className="ai-label">Message Text Template</label>
                                    <textarea
                                      rows={3}
                                      value={selectedNode.data.body || ''}
                                      onChange={(e) => handleNodeDataChange('body', e.target.value)}
                                      className="ai-textarea"
                                    />
                                  </div>

                                  <div className="ai-form-group">
                                    <label className="ai-label">Test Recipient Phone</label>
                                    <input
                                      type="text"
                                      value={testPhone}
                                      onChange={(e) => setTestPhone(e.target.value)}
                                      className="ai-input"
                                    />
                                  </div>

                                  <div className="ai-form-group">
                                    <label className="ai-label">Test Text Body</label>
                                    <textarea
                                      rows={2}
                                      value={testBody}
                                      onChange={(e) => setTestBody(e.target.value)}
                                      className="ai-textarea"
                                    />
                                  </div>
                                </>
                              )}

                              {/* Simple Memory inputs */}
                              {selectedNode.type === 'simple_memory' && (
                                <>
                                  <div className="ai-info-block" style={{ borderLeftColor: '#a78bfa', background: 'rgba(167, 139, 250, 0.05)', border: '1px solid rgba(167, 139, 250, 0.1)' }}>
                                    <Info size={14} style={{ color: '#a78bfa', flexShrink: 0, marginTop: '2px' }} />
                                    <p style={{ margin: 0, fontSize: '11px', color: '#94a3b8' }}>
                                      This node stores memory locally in the CRM to temporarily store and retrieve past user conversation.
                                    </p>
                                  </div>

                                  <div className="ai-form-group">
                                    <label className="ai-label">Session ID</label>
                                    <select
                                      value={selectedNode.data.sessionIdType || 'Connected Chat Trigger Node'}
                                      onChange={(e) => handleNodeDataChange('sessionIdType', e.target.value)}
                                      className="ai-select"
                                    >
                                      <option value="Connected Chat Trigger Node">Connected Chat Trigger Node</option>
                                    </select>
                                  </div>

                                  <div className="ai-form-group">
                                    <label className="ai-label">Session Key From Previous Node</label>
                                    <input
                                      type="text"
                                      value={selectedNode.data.sessionKey || '{{wa_id}}'}
                                      onChange={(e) => handleNodeDataChange('sessionKey', e.target.value)}
                                      className="ai-input"
                                      placeholder="{{wa_id}}"
                                    />
                                  </div>

                                  <div className="ai-form-group">
                                    <label className="ai-label">Context Window Length</label>
                                    <input
                                      type="number"
                                      min={1}
                                      max={20}
                                      value={selectedNode.data.contextWindowLength !== undefined ? selectedNode.data.contextWindowLength : 5}
                                      onChange={(e) => handleNodeDataChange('contextWindowLength', parseInt(e.target.value) || 5)}
                                      className="ai-input"
                                      placeholder="5"
                                    />
                                    <span style={{ fontSize: '9.5px', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                                      How many past interactions the model receives as context.
                                    </span>
                                  </div>
                                </>
                              )}

                              {/* Google Sheets inputs */}
                              {selectedNode.type === 'google_sheets' && (
                                <>
                                  <div className="ai-info-block" style={{ borderLeftColor: '#10b981', background: 'rgba(16, 185, 129, 0.05)', border: '1px solid rgba(16, 185, 129, 0.15)' }}>
                                    <Info size={14} style={{ color: '#10b981', flexShrink: 0, marginTop: '2px' }} />
                                    <p style={{ margin: 0, fontSize: '11px', color: '#94a3b8' }}>
                                      Connect Google Sheets to allow AI to query product catalogs, prices, inventory, and append lead rows automatically.
                                    </p>
                                  </div>
                                </>
                              )}

                              {/* OpenAI Vision inputs */}
                              {selectedNode.type === 'openai_vision' && (
                                <>
                                  <div className="ai-info-block" style={{ borderLeftColor: '#a855f7', background: 'rgba(168, 85, 247, 0.05)', border: '1px solid rgba(168, 85, 247, 0.15)' }}>
                                    <Info size={14} style={{ color: '#c084fc', flexShrink: 0, marginTop: '2px' }} />
                                    <p style={{ margin: 0, fontSize: '11px', color: '#94a3b8' }}>
                                      OpenAI Vision receives incoming WhatsApp images, sends them to OpenAI Vision models (GPT-4o / GPT-4o-mini), and returns AI image analysis text.
                                    </p>
                                  </div>

                                  <div className="ai-form-group">
                                    <label className="ai-label">Vision Model</label>
                                    <select
                                      value={selectedNode.data.model || 'gpt-4o-mini'}
                                      onChange={(e) => handleNodeDataChange('model', e.target.value)}
                                      className="ai-select"
                                    >
                                      <option value="gpt-4o-mini">GPT-4o Mini (Fast & Cost Effective)</option>
                                      <option value="gpt-4o">GPT-4o (High Accuracy Vision)</option>
                                      <option value="gpt-4-turbo">GPT-4 Turbo (Vision Supported)</option>
                                    </select>
                                  </div>

                                  <div className="ai-form-group">
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                      <label className="ai-label">OpenAI API Key</label>
                                      <button
                                        onClick={() => setShowApiKey(!showApiKey)}
                                        style={{ background: 'transparent', border: 'none', color: '#a855f7', fontSize: '9px', cursor: 'pointer' }}
                                      >
                                        {showApiKey ? 'Hide Key' : 'Reveal'}
                                      </button>
                                    </div>
                                    <input
                                      type={showApiKey ? 'text' : 'password'}
                                      value={selectedNode.data.apiKey || ''}
                                      onChange={(e) => handleNodeDataChange('apiKey', e.target.value)}
                                      className="ai-input"
                                      placeholder="sk-proj-..."
                                    />
                                    <span style={{ fontSize: '9px', color: '#64748b', marginTop: '2px' }}>Leave blank to use system OpenAI API key</span>
                                  </div>

                                  <div className="ai-form-group">
                                    <label className="ai-label">Vision Prompt</label>
                                    <textarea
                                      rows={4}
                                      value={selectedNode.data.prompt || 'Analyze this image and describe what you see in detail.'}
                                      onChange={(e) => handleNodeDataChange('prompt', e.target.value)}
                                      className="ai-textarea"
                                      placeholder="Describe product specs, invoice total, document text, etc..."
                                    />
                                    <span style={{ fontSize: '9px', color: '#64748b', marginTop: '2px' }}>Supports variables: {"{{name}}"}, {"{{message}}"}, {"{{wa_id}}"}</span>
                                  </div>

                                  <div className="ai-form-group">
                                    <label className="ai-label">Image Source</label>
                                    <select
                                      value={selectedNode.data.imageUrlSource || 'auto_whatsapp'}
                                      onChange={(e) => handleNodeDataChange('imageUrlSource', e.target.value)}
                                      className="ai-select"
                                    >
                                      <option value="auto_whatsapp">Auto WhatsApp Incoming Image</option>
                                      <option value="custom_url">Custom Image URL Variable</option>
                                    </select>
                                  </div>

                                  {selectedNode.data.imageUrlSource === 'custom_url' && (
                                    <div className="ai-form-group">
                                      <label className="ai-label">Custom Image URL</label>
                                      <input
                                        type="text"
                                        value={selectedNode.data.customImageUrl || '{{image_url}}'}
                                        onChange={(e) => handleNodeDataChange('customImageUrl', e.target.value)}
                                        className="ai-input"
                                        placeholder="{{image_url}} or https://..."
                                      />
                                    </div>
                                  )}

                                  <div className="ai-form-group">
                                    <label className="ai-label">Output Variable Key</label>
                                    <input
                                      type="text"
                                      value={selectedNode.data.outputKey || 'vision_response'}
                                      onChange={(e) => handleNodeDataChange('outputKey', e.target.value)}
                                      className="ai-input"
                                      style={{ color: '#c084fc', fontWeight: 'bold' }}
                                    />
                                    <span style={{ fontSize: '9px', color: '#64748b', marginTop: '2px' }}>Connect this key to WhatsApp Send Message node body: {"{{vision_response}}"}</span>
                                  </div>
                                </>
                              )}

                              {/* If / Else Node inputs */}
                              {selectedNode.type === 'if_else' && (
                                <>
                                  <div className="ai-info-block" style={{ borderLeftColor: '#f59e0b', background: 'rgba(245, 158, 11, 0.05)', border: '1px solid rgba(245, 158, 11, 0.15)' }}>
                                    <Info size={14} style={{ color: '#fbbf24', flexShrink: 0, marginTop: '2px' }} />
                                    <p style={{ margin: 0, fontSize: '11px', color: '#94a3b8' }}>
                                      If / Else Node routes execution flow based on variable comparison. Select quick presets for message content or incoming media type (audio, image, text, video).
                                    </p>
                                  </div>

                                  <div className="ai-form-group">
                                    <label className="ai-label">Variable to Test</label>
                                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '8px' }}>
                                      {[
                                        { label: 'Media Type', value: '{{media_type}}' },
                                        { label: 'Message Text', value: '{{message}}' },
                                        { label: 'Sender Phone', value: '{{wa_id}}' },
                                        { label: 'Contact Name', value: '{{name}}' },
                                        { label: 'AI Output', value: '{{ai_response}}' }
                                      ].map(preset => (
                                        <button
                                          key={preset.value}
                                          type="button"
                                          onClick={() => handleNodeDataChange('variable', preset.value)}
                                          style={{
                                            fontSize: '10px',
                                            padding: '3px 8px',
                                            borderRadius: '4px',
                                            border: (selectedNode.data.variable || '{{message}}') === preset.value ? '1px solid #f59e0b' : '1px solid var(--border-color, #334155)',
                                            background: (selectedNode.data.variable || '{{message}}') === preset.value ? 'rgba(245, 158, 11, 0.2)' : 'transparent',
                                            color: (selectedNode.data.variable || '{{message}}') === preset.value ? '#fbbf24' : '#94a3b8',
                                            cursor: 'pointer'
                                          }}
                                        >
                                          {preset.label}
                                        </button>
                                      ))}
                                    </div>
                                    <input
                                      type="text"
                                      value={selectedNode.data.variable || '{{message}}'}
                                      onChange={(e) => handleNodeDataChange('variable', e.target.value)}
                                      className="ai-input"
                                      placeholder="{{message}} or {{media_type}}"
                                    />
                                  </div>

                                  <div className="ai-form-group">
                                    <label className="ai-label">Condition Operator</label>
                                    <select
                                      value={selectedNode.data.conditionType || 'contains'}
                                      onChange={(e) => handleNodeDataChange('conditionType', e.target.value)}
                                      className="ai-select"
                                    >
                                      <option value="contains">Contains (Contains Text)</option>
                                      <option value="equals">isEqual (Equals Exactly)</option>
                                      <option value="not_equals">isNotEqual (Does Not Equal)</option>
                                      <option value="not_contains">doesNotContain (Does Not Contain)</option>
                                      <option value="starts_with">startsWith (Starts With)</option>
                                      <option value="ends_with">endsWith (Ends With)</option>
                                      <option value="is_empty">isEmpty (Is Empty)</option>
                                      <option value="is_not_empty">isNotEmpty (Is Not Empty)</option>
                                      <option value="greater_than">greaterThan (Greater Than &gt;)</option>
                                      <option value="less_than">lessThan (Less Than &lt;)</option>
                                    </select>
                                  </div>

                                  {selectedNode.data.conditionType !== 'is_empty' && selectedNode.data.conditionType !== 'is_not_empty' && (
                                    <div className="ai-form-group">
                                      <label className="ai-label">Compare Value</label>

                                      {(selectedNode.data.variable === '{{media_type}}' || selectedNode.data.variable === 'media_type') && (
                                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '8px' }}>
                                          {[
                                            { label: '🎵 Audio / Voice', value: 'audio' },
                                            { label: '💬 Text', value: 'text' },
                                            { label: '🖼️ Image', value: 'image' },
                                            { label: '🎥 Video', value: 'video' },
                                            { label: '📄 Document', value: 'document' }
                                          ].map(media => (
                                            <button
                                              key={media.value}
                                              type="button"
                                              onClick={() => handleNodeDataChange('value', media.value)}
                                              style={{
                                                fontSize: '10px',
                                                padding: '3px 8px',
                                                borderRadius: '4px',
                                                border: selectedNode.data.value === media.value ? '1px solid #38bdf8' : '1px solid var(--border-color, #334155)',
                                                background: selectedNode.data.value === media.value ? 'rgba(56, 189, 248, 0.2)' : 'transparent',
                                                color: selectedNode.data.value === media.value ? '#38bdf8' : '#94a3b8',
                                                cursor: 'pointer'
                                              }}
                                            >
                                              {media.label}
                                            </button>
                                          ))}
                                        </div>
                                      )}

                                      <input
                                        type="text"
                                        value={selectedNode.data.value || ''}
                                        onChange={(e) => handleNodeDataChange('value', e.target.value)}
                                        className="ai-input"
                                        placeholder="e.g. audio, text, image, video, price..."
                                      />
                                    </div>
                                  )}
                                </>
                              )}

                              {/* Google Sheets */}
                              {selectedNode.type === 'google_sheets' && (
                                <>
                                  <div className="ai-form-group">
                                      <label className="ai-label" style={{ fontWeight: 600, color: 'var(--text-main, #0f172a)' }}>Operation Mode</label>
                                      <CustomDropdownSelect
                                        value={selectedNode.data.mongoDbAtlas?.operation || 'read'}
                                        onChange={(val) => {
                                          const ma = { ...(selectedNode.data.mongoDbAtlas || {}) };
                                          ma.operation = val;
                                          handleNodeDataChange('mongoDbAtlas', ma);
                                        }}
                                        options={[
                                          { value: 'read', label: '📖 Retrieve Documents (As Tool for AI Agent)', description: 'Allows AI Agent to search vector embeddings and fetch records' },
                                          { value: 'write', label: '✍️ Save / Insert Documents (As Tool for AI Agent)', description: 'Allows AI Agent to insert new leads or documents into MongoDB' },
                                          { value: 'both', label: '🔄 Both (Read / Search & Write Documents)', description: 'Full access: search existing data & insert new documents' }
                                        ]}
                                      />
                                    </div>

                                  <div className="ai-form-group">
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                                      <label className="ai-label">Spreadsheet ID</label>
                                      <button
                                        type="button"
                                        onClick={() => handleFetchSheets(selectedNode.data.googleSheets?.spreadsheetId || '')}
                                        style={{ background: 'transparent', border: 'none', color: '#10b981', fontSize: '9px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px' }}
                                      >
                                        {isLoadingTabs ? <RefreshCw size={10} className="animate-spin" /> : <RefreshCw size={10} />}
                                        <span>Load Tabs</span>
                                      </button>
                                    </div>
                                    <input
                                      type="text"
                                      value={selectedNode.data.googleSheets?.spreadsheetId || ''}
                                      onChange={(e) => {
                                        const gs = { ...(selectedNode.data.googleSheets || { spreadsheetId: '', sheetName: '', mappings: {} }) };
                                        gs.spreadsheetId = e.target.value;
                                        handleNodeDataChange('googleSheets', gs);
                                      }}
                                      className="ai-input"
                                      placeholder="Enter Spreadsheet ID..."
                                    />
                                  </div>

                                  <div className="ai-form-group">
                                    <label className="ai-label">Sheet Tab Name</label>
                                    {sheetTabs.length > 0 ? (
                                      <select
                                        value={selectedNode.data.googleSheets?.sheetName || ''}
                                        onChange={(e) => {
                                          const sheetName = e.target.value;
                                          const gs = { ...(selectedNode.data.googleSheets || { spreadsheetId: '', sheetName: '', mappings: {} }) };
                                          gs.sheetName = sheetName;
                                          handleNodeDataChange('googleSheets', gs);
                                          handleFetchColumns(gs.spreadsheetId, sheetName);
                                        }}
                                        className="ai-select"
                                      >
                                        <option value="">-- Select Tab --</option>
                                        {sheetTabs.map(t => (
                                          <option key={t} value={t}>{t}</option>
                                        ))}
                                      </select>
                                    ) : (
                                      <div style={{ display: 'flex', gap: '6px' }}>
                                        <input
                                          type="text"
                                          value={selectedNode.data.googleSheets?.sheetName || ''}
                                          onChange={(e) => {
                                            const gs = { ...(selectedNode.data.googleSheets || { spreadsheetId: '', sheetName: '', mappings: {} }) };
                                            gs.sheetName = e.target.value;
                                            handleNodeDataChange('googleSheets', gs);
                                          }}
                                          className="ai-input"
                                          placeholder="e.g. Sheet1"
                                          style={{ flex: 1 }}
                                        />
                                        <button
                                          type="button"
                                          onClick={() => handleFetchColumns(selectedNode.data.googleSheets?.spreadsheetId || '', selectedNode.data.googleSheets?.sheetName || '')}
                                          className="ai-select"
                                          style={{ width: 'auto', padding: '0 10px', fontSize: '9px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px' }}
                                        >
                                          {isLoadingColumns ? <RefreshCw size={10} className="animate-spin" /> : <RefreshCw size={10} />}
                                          <span>Load Columns</span>
                                        </button>
                                      </div>
                                    )}
                                  </div>

                                  {/* Read Mode Description & Preview */}
                                  {selectedNode.data.googleSheets?.operation !== 'write' && (
                                    <div style={{ marginTop: '14px', borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '12px' }}>
                                      <div className="ai-form-group">
                                        <label className="ai-label">Sheet Description for AI Agent</label>
                                        <textarea
                                          rows={2}
                                          value={selectedNode.data.googleSheets?.description || ''}
                                          onChange={(e) => {
                                            const gs = { ...(selectedNode.data.googleSheets || {}) };
                                            gs.description = e.target.value;
                                            handleNodeDataChange('googleSheets', gs);
                                          }}
                                          className="ai-textarea"
                                          placeholder="e.g. Contains product pricing, shoe sizes, colors, and stock availability."
                                        />
                                        <span style={{ fontSize: '9.5px', color: 'var(--text-muted)', marginTop: '3px', display: 'block' }}>
                                          Describe what is in this sheet so the AI Agent knows when to look up prices and product details.
                                        </span>
                                      </div>

                                      <div className="ai-form-group" style={{ marginTop: '10px' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                                          <label className="ai-label" style={{ margin: 0, fontWeight: 'bold', color: '#10b981' }}>Live Sheet Data</label>
                                          <button
                                            type="button"
                                            onClick={() => handleFetchSheetData(selectedNode.data.googleSheets?.spreadsheetId || '', selectedNode.data.googleSheets?.sheetName || '')}
                                            className="ai-select"
                                            style={{ width: 'auto', padding: '3px 10px', fontSize: '10px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', border: '1px solid rgba(16, 185, 129, 0.3)' }}
                                          >
                                            {isLoadingSheetData ? <RefreshCw size={11} className="animate-spin" /> : <Eye size={11} />}
                                            <span>{isLoadingSheetData ? 'Loading...' : 'Preview Sheet Data'}</span>
                                          </button>
                                        </div>

                                        {previewSheetData && (
                                          <div style={{ background: 'rgba(0,0,0,0.1)', border: '1px solid rgba(0, 0, 0, 0.08)', borderRadius: '6px', padding: '8px', maxHeight: '180px', overflowY: 'auto', overflowX: 'auto' }}>
                                            <div style={{ fontSize: '10px', color: '#b97210ff', fontWeight: 'bold', marginBottom: '6px' }}>
                                              {previewSheetData.totalRows || 0} rows found in {selectedNode.data.googleSheets?.sheetName || 'sheet'}
                                            </div>
                                            <table style={{ width: '100%', fontSize: '10px', borderCollapse: 'collapse', color: '#111' }}>
                                              <thead>
                                                <tr style={{ borderBottom: '1px solid rgba(0, 0, 0, 0.4)', textAlign: 'left' }}>
                                                  {previewSheetData.headers?.map((h: string) => (
                                                    <th key={h} style={{ padding: '4px 6px', color: '#0f382c', fontWeight: 600, whiteSpace: 'nowrap' }}>{h}</th>
                                                  ))}
                                                </tr>
                                              </thead>
                                              <tbody>
                                                {previewSheetData.rows?.slice(0, 10).map((row: any, rIdx: number) => (
                                                  <tr key={rIdx} style={{ borderBottom: '1px solid rgba(0, 0, 0, 0.1)' }}>
                                                    {previewSheetData.headers?.map((h: string) => (
                                                      <td key={h} style={{ padding: '4px 6px', whiteSpace: 'nowrap' }}>{row[h] || '-'}</td>
                                                    ))}
                                                  </tr>
                                                ))}
                                              </tbody>
                                            </table>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  )}

                                  {/* Write Mode Values to Send */}
                                  {selectedNode.data.googleSheets?.operation !== 'read' && (
                                    <div style={{ marginTop: '14px', borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '14px' }}>
                                      <label className="ai-label" style={{ fontWeight: 'bold', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                        <span>Values to Send (Row Data)</span>
                                        {sheetColumns.length > 0 && (
                                          <button
                                            type="button"
                                            onClick={() => handleFetchColumns(selectedNode.data.googleSheets?.spreadsheetId || '', selectedNode.data.googleSheets?.sheetName || '')}
                                            style={{ background: 'transparent', border: 'none', color: '#a3a3a3', fontSize: '9px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '2px' }}
                                            title="Refresh columns headers from Sheet row 1"
                                          >
                                            <RefreshCw size={8} />
                                            <span>Refresh Columns</span>
                                          </button>
                                        )}
                                      </label>
                                      {sheetColumns.length === 0 ? (
                                        <p style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontStyle: 'italic', margin: '6px 0 0 0' }}>
                                          No columns loaded. Set Spreadsheet ID and Tab Name to load sheet headers.
                                        </p>
                                      ) : (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '10px' }}>
                                          {sheetColumns.map((col) => {
                                            const isAiField = !!selectedNode.data.googleSheets?.aiFields?.[col];
                                            return (
                                              <div key={col} className="ai-form-group" style={{ margin: 0 }}>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2px' }}>
                                                  <span style={{ fontSize: '10.5px', color: '#a78bfa', fontWeight: 600 }}>{col}</span>
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      const gs = { ...(selectedNode.data.googleSheets || { spreadsheetId: '', sheetName: '', mappings: {}, aiFields: {} }) };
                                                      gs.aiFields = { ...(gs.aiFields || {}) };
                                                      if (gs.aiFields[col]) {
                                                        delete gs.aiFields[col];
                                                      } else {
                                                        gs.aiFields[col] = 'Extract this value from the conversation';
                                                      }
                                                      handleNodeDataChange('googleSheets', gs);
                                                    }}
                                                    style={{
                                                      border: 'none',
                                                      color: isAiField ? '#a78bfa' : '#64748b',
                                                      cursor: 'pointer',
                                                      display: 'flex',
                                                      alignItems: 'center',
                                                      gap: '3px',
                                                      fontSize: '9px',
                                                      padding: '2px 4px',
                                                      borderRadius: '4px',
                                                      background: isAiField ? 'rgba(167, 139, 250, 0.1)' : 'transparent',
                                                      transition: 'all 0.2s'
                                                    }}
                                                    title="Let the AI Agent define this value"
                                                  >
                                                    <Sparkles size={10} />
                                                    <span>{isAiField ? 'Defined by AI' : 'Let AI Define'}</span>
                                                  </button>
                                                </div>
                                                {isAiField ? (
                                                  <textarea
                                                    value={selectedNode.data.googleSheets?.aiFields?.[col] || ''}
                                                    onChange={(e) => {
                                                      const gs = { ...(selectedNode.data.googleSheets || { spreadsheetId: '', sheetName: '', mappings: {}, aiFields: {} }) };
                                                      gs.aiFields = { ...(gs.aiFields || {}), [col]: e.target.value };
                                                      handleNodeDataChange('googleSheets', gs);
                                                    }}
                                                    className="ai-input"
                                                    rows={2}
                                                    style={{ resize: 'vertical', fontSize: '11px', fontFamily: 'inherit' }}
                                                    placeholder="Describe what the AI Agent should extract (e.g. Extract the date mentioned)..."
                                                  />
                                                ) : (
                                                  <input
                                                    type="text"
                                                    value={selectedNode.data.googleSheets?.mappings?.[col] || ''}
                                                    onChange={(e) => {
                                                      const gs = { ...(selectedNode.data.googleSheets || { spreadsheetId: '', sheetName: '', mappings: {}, aiFields: {} }) };
                                                      gs.mappings = { ...gs.mappings, [col]: e.target.value };
                                                      handleNodeDataChange('googleSheets', gs);
                                                    }}
                                                    className="ai-input"
                                                    placeholder="Enter value or {{variable}}..."
                                                  />
                                                )}
                                              </div>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </>
                              )}

                            </div>
                          )}

                               {/* Voice STT (Whisper) */}
                               {/* MongoDB Atlas inputs */}
                               {selectedNode.type === 'mongodb_atlas' && (
                                 <>
                                   <div className="ai-info-block" style={{ borderLeftColor: '#10b981', background: 'rgba(16, 185, 129, 0.05)', border: '1px solid rgba(16, 185, 129, 0.15)' }}>
                                     <Info size={14} style={{ color: '#10b981', flexShrink: 0, marginTop: '2px' }} />
                                     <p style={{ margin: 0, fontSize: '11px', color: '#94a3b8' }}>
                                       Connect MongoDB Atlas to retrieve vector embeddings, context documents, catalog items, and store extracted lead data dynamically.
                                     </p>
                                   </div>

                                   <div className="ai-form-group">
                                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                                        <label className="ai-label" style={{ fontWeight: 600, color: 'var(--text-main, #0f172a)', margin: 0 }}>Credential / Connection</label>
                                        <button
                                          type="button"
                                          onClick={() => setShowMongoModal(true)}
                                          style={{
                                            background: '#10b981',
                                            border: 'none',
                                            color: '#ffffff',
                                            borderRadius: '6px',
                                            padding: '6px 12px',
                                            fontSize: '11px',
                                            cursor: 'pointer',
                                            fontWeight: 600,
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '4px',
                                            boxShadow: '0 2px 4px rgba(16, 185, 129, 0.25)',
                                            transition: 'all 0.15s ease'
                                          }}
                                        >
                                          <span>{selectedNode.data.mongoDbAtlas?.host || selectedNode.data.mongoDbAtlas?.uri ? '⚙️ Edit Connection' : '+ Connect MongoDB'}</span>
                                        </button>
                                      </div>
                                      <div style={{ fontSize: '11px', background: 'rgba(16, 185, 129, 0.08)', padding: '8px 12px', borderRadius: '6px', border: '1px solid rgba(16, 185, 129, 0.25)', color: '#059669', fontFamily: 'monospace', fontWeight: 500 }}>
                                        {selectedNode.data.mongoDbAtlas?.host ? `${selectedNode.data.mongoDbAtlas.host}:${selectedNode.data.mongoDbAtlas.port || 27017} (${selectedNode.data.mongoDbAtlas.database || 'db'})` : (selectedNode.data.mongoDbAtlas?.uri ? 'Custom Connection URI configured' : 'No connection configured (Click button above)')}
                                      </div>
                                    </div>

                                   <div className="ai-form-group">
                                     <label className="ai-label" style={{ fontWeight: 600, color: 'var(--text-main, #0f172a)' }}>Operation Mode</label>
                                     <CustomDropdownSelect
                                       value={selectedNode.data.mongoDbAtlas?.operation || 'read'}
                                       onChange={(val) => {
                                         const ma = { ...(selectedNode.data.mongoDbAtlas || {}) };
                                         ma.operation = val;
                                         handleNodeDataChange('mongoDbAtlas', ma);
                                       }}
                                       options={[
                                         { value: 'read', label: '📖 Retrieve Documents (As Tool for AI Agent)', description: 'Allows AI Agent to search vector embeddings and fetch records' },
                                         { value: 'write', label: '✍️ Save / Insert Documents (As Tool for AI Agent)', description: 'Allows AI Agent to insert new leads or documents into MongoDB' },
                                         { value: 'both', label: '🔄 Both (Read / Search & Write Documents)', description: 'Full access: search existing data & insert new documents' }
                                       ]}
                                     />
                                   </div>

                                   <div className="ai-form-group">
                                     <label className="ai-label">Description / AI Instructions</label>
                                     <textarea
                                       rows={2}
                                       value={selectedNode.data.mongoDbAtlas?.description || 'Work with your data in MongoDB Atlas Vector Store'}
                                       onChange={(e) => {
                                         const ma = { ...(selectedNode.data.mongoDbAtlas || {}) };
                                         ma.description = e.target.value;
                                         handleNodeDataChange('mongoDbAtlas', ma);
                                       }}
                                       className="ai-textarea"
                                       placeholder="e.g. Work with your data in MongoDB Atlas Vector Store..."
                                     />
                                   </div>

                                   <div className="ai-form-group">
                                     <label className="ai-label">MongoDB Collection</label>
                                     <input
                                       type="text"
                                       value={selectedNode.data.mongoDbAtlas?.collection || ''}
                                       onChange={(e) => {
                                         const ma = { ...(selectedNode.data.mongoDbAtlas || {}) };
                                         ma.collection = e.target.value;
                                         handleNodeDataChange('mongoDbAtlas', ma);
                                       }}
                                       className="ai-input"
                                       placeholder="e.g. products, knowledge_base, leads"
                                     />
                                   </div>

                                   <div className="ai-form-group">
                                     <label className="ai-label">Embedding / Text Field Key</label>
                                     <input
                                       type="text"
                                       value={selectedNode.data.mongoDbAtlas?.embeddingField || 'embedding'}
                                       onChange={(e) => {
                                         const ma = { ...(selectedNode.data.mongoDbAtlas || {}) };
                                         ma.embeddingField = e.target.value;
                                         handleNodeDataChange('mongoDbAtlas', ma);
                                       }}
                                       className="ai-input"
                                       placeholder="embedding"
                                     />
                                   </div>

                                   <div className="ai-form-group">
                                     <label className="ai-label">Metadata Field Key</label>
                                     <input
                                       type="text"
                                       value={selectedNode.data.mongoDbAtlas?.metadataField || 'text'}
                                       onChange={(e) => {
                                         const ma = { ...(selectedNode.data.mongoDbAtlas || {}) };
                                         ma.metadataField = e.target.value;
                                         handleNodeDataChange('mongoDbAtlas', ma);
                                       }}
                                       className="ai-input"
                                       placeholder="text"
                                     />
                                   </div>

                                   <div className="ai-form-group">
                                     <label className="ai-label">Vector Index Name</label>
                                     <input
                                       type="text"
                                       value={selectedNode.data.mongoDbAtlas?.vectorIndexName || ''}
                                       onChange={(e) => {
                                         const ma = { ...(selectedNode.data.mongoDbAtlas || {}) };
                                         ma.vectorIndexName = e.target.value;
                                         handleNodeDataChange('mongoDbAtlas', ma);
                                       }}
                                       className="ai-input"
                                       placeholder="default or vector_index"
                                     />
                                   </div>

                                   <div className="ai-form-group">
                                     <label className="ai-label">Search Limit</label>
                                     <input
                                       type="number"
                                       min={1}
                                       max={20}
                                       value={selectedNode.data.mongoDbAtlas?.limit || 4}
                                       onChange={(e) => {
                                         const ma = { ...(selectedNode.data.mongoDbAtlas || {}) };
                                         ma.limit = parseInt(e.target.value, 10) || 4;
                                         handleNodeDataChange('mongoDbAtlas', ma);
                                       }}
                                       className="ai-input"
                                     />
                                   </div>

                                   <div className="ai-form-group" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                     <label className="ai-label" style={{ margin: 0 }}>Include Metadata</label>
                                     <input
                                       type="checkbox"
                                       checked={selectedNode.data.mongoDbAtlas?.includeMetadata !== false}
                                       onChange={(e) => {
                                         const ma = { ...(selectedNode.data.mongoDbAtlas || {}) };
                                         ma.includeMetadata = e.target.checked;
                                         handleNodeDataChange('mongoDbAtlas', ma);
                                       }}
                                       style={{ width: '16px', height: '16px', accentColor: '#10b981', cursor: 'pointer' }}
                                     />
                                   </div>

                                   <div className="ai-form-group" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                     <label className="ai-label" style={{ margin: 0 }}>Rerank Results</label>
                                     <input
                                       type="checkbox"
                                       checked={!!selectedNode.data.mongoDbAtlas?.rerankResults}
                                       onChange={(e) => {
                                         const ma = { ...(selectedNode.data.mongoDbAtlas || {}) };
                                         ma.rerankResults = e.target.checked;
                                         handleNodeDataChange('mongoDbAtlas', ma);
                                       }}
                                       style={{ width: '16px', height: '16px', accentColor: '#10b981', cursor: 'pointer' }}
                                     />
                                   </div>
                                 </>
                               )}

                               {selectedNode.type === 'voice_stt' && (
                                 <>
                                   <div className="ai-info-block" style={{ borderLeftColor: '#06b6d4', background: 'rgba(6, 182, 212, 0.05)', border: '1px solid rgba(6, 182, 212, 0.15)' }}>
                                     <Info size={14} style={{ color: '#22d3ee', flexShrink: 0, marginTop: '2px' }} />
                                     <p style={{ margin: 0, fontSize: '11px', color: '#94a3b8' }}>
                                       Voice STT (Speech-to-Text) transcribes incoming WhatsApp voice notes using OpenAI Whisper models, converting speech into text variables for AI LLM processing.
                                     </p>
                                   </div>

                                   <div className="ai-form-group">
                                     <label className="ai-label">STT Model</label>
                                     <select
                                       value={selectedNode.data.model || 'whisper-1'}
                                       onChange={(e) => handleNodeDataChange('model', e.target.value)}
                                       className="ai-select"
                                     >
                                       <option value="whisper-1">Whisper-1 (OpenAI Standard STT)</option>
                                     </select>
                                   </div>

                                   <div className="ai-form-group">
                                     <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                       <label className="ai-label">OpenAI API Key</label>
                                       <button
                                         onClick={() => setShowApiKey(!showApiKey)}
                                         style={{ background: 'transparent', border: 'none', color: '#22d3ee', fontSize: '9px', cursor: 'pointer' }}
                                       >
                                         {showApiKey ? 'Hide Key' : 'Reveal'}
                                       </button>
                                     </div>
                                     <input
                                       type={showApiKey ? 'text' : 'password'}
                                       value={selectedNode.data.apiKey || ''}
                                       onChange={(e) => handleNodeDataChange('apiKey', e.target.value)}
                                       className="ai-input"
                                       placeholder="sk-proj-..."
                                     />
                                     <span style={{ fontSize: '9px', color: '#64748b', marginTop: '2px' }}>Leave blank to use workspace system OpenAI key</span>
                                   </div>

                                   <div className="ai-form-group">
                                     <label className="ai-label">Language Hint (Optional)</label>
                                     <input
                                       type="text"
                                       value={selectedNode.data.language || ''}
                                       onChange={(e) => handleNodeDataChange('language', e.target.value)}
                                       className="ai-input"
                                       placeholder="e.g. en, es, hi, fr (Default: Auto Detect)"
                                     />
                                     <span style={{ fontSize: '9px', color: '#64748b', marginTop: '2px' }}>ISO-639-1 language code to improve accuracy</span>
                                   </div>

                                   <div className="ai-form-group">
                                     <label className="ai-label">Whisper Prompt Guide (Optional)</label>
                                     <textarea
                                       rows={2}
                                       value={selectedNode.data.prompt || ''}
                                       onChange={(e) => handleNodeDataChange('prompt', e.target.value)}
                                       className="ai-textarea"
                                       placeholder="e.g. Technical jargon, brand names, product terms..."
                                     />
                                   </div>

                                   <div className="ai-form-group">
                                     <label className="ai-label">Output Variable Key</label>
                                     <input
                                       type="text"
                                       value={selectedNode.data.outputKey || 'transcribed_text'}
                                       onChange={(e) => handleNodeDataChange('outputKey', e.target.value)}
                                       className="ai-input"
                                       style={{ color: '#22d3ee', fontWeight: 'bold' }}
                                     />
                                     <span style={{ fontSize: '9px', color: '#64748b', marginTop: '2px' }}>Access in downstream nodes: {"{{transcribed_text}}"} or {"{{message}}"}</span>
                                   </div>
                                 </>
                               )}

                               {/* Text-to-Speech (TTS) */}
                               {selectedNode.type === 'voice_tts' && (
                                 <>
                                   <div className="ai-info-block" style={{ borderLeftColor: '#ec4899', background: 'rgba(236, 72, 153, 0.05)', border: '1px solid rgba(236, 72, 153, 0.15)' }}>
                                     <Info size={14} style={{ color: '#f472b6', flexShrink: 0, marginTop: '2px' }} />
                                     <p style={{ margin: 0, fontSize: '11px', color: '#94a3b8' }}>
                                       Text-to-Speech (TTS) synthesizes natural AI voice notes from text prompts and delivers them directly as audio/voice notes to the customer on WhatsApp.
                                     </p>
                                   </div>

                                   <div className="ai-form-group">
                                     <label className="ai-label">TTS Model</label>
                                     <select
                                       value={selectedNode.data.model || 'tts-1'}
                                       onChange={(e) => handleNodeDataChange('model', e.target.value)}
                                       className="ai-select"
                                     >
                                       <option value="tts-1">TTS-1 (Optimized Real-time Latency)</option>
                                       <option value="tts-1-hd">TTS-1-HD (High Definition Quality)</option>
                                     </select>
                                   </div>

                                   <div className="ai-form-group">
                                     <label className="ai-label">Voice Persona</label>
                                     <select
                                       value={selectedNode.data.voice || 'alloy'}
                                       onChange={(e) => handleNodeDataChange('voice', e.target.value)}
                                       className="ai-select"
                                       style={{ textTransform: 'capitalize' }}
                                     >
                                       <option value="alloy">Alloy (Neutral, Balanced)</option>
                                       <option value="echo">Echo (Warm, Conversational)</option>
                                       <option value="fable">Fable (Expressive Storytelling)</option>
                                       <option value="onyx">Onyx (Deep, Professional Male)</option>
                                       <option value="nova">Nova (Energetic, Friendly Female)</option>
                                       <option value="shimmer">Shimmer (Clear, Polite Female)</option>
                                     </select>
                                   </div>

                                   <div className="ai-form-group">
                                     <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                       <label className="ai-label">Speech Speed ({selectedNode.data.speed || 1.0}x)</label>
                                     </div>
                                     <input
                                       type="range"
                                       min="0.5"
                                       max="2.0"
                                       step="0.05"
                                       value={selectedNode.data.speed || 1.0}
                                       onChange={(e) => handleNodeDataChange('speed', parseFloat(e.target.value))}
                                       style={{ width: '100%', accentColor: '#ec4899' }}
                                     />
                                   </div>

                                   <div className="ai-form-group">
                                     <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                       <label className="ai-label">OpenAI API Key</label>
                                       <button
                                         onClick={() => setShowApiKey(!showApiKey)}
                                         style={{ background: 'transparent', border: 'none', color: '#f472b6', fontSize: '9px', cursor: 'pointer' }}
                                       >
                                         {showApiKey ? 'Hide Key' : 'Reveal'}
                                       </button>
                                     </div>
                                     <input
                                       type={showApiKey ? 'text' : 'password'}
                                       value={selectedNode.data.apiKey || ''}
                                       onChange={(e) => handleNodeDataChange('apiKey', e.target.value)}
                                       className="ai-input"
                                       placeholder="sk-proj-..."
                                     />
                                     <span style={{ fontSize: '9px', color: '#64748b', marginTop: '2px' }}>Leave blank to use workspace system OpenAI key</span>
                                   </div>

                                   <div className="ai-form-group">
                                     <label className="ai-label">Source Text Template</label>
                                     <textarea
                                       rows={4}
                                       value={selectedNode.data.sourceText || '{{ai_response}}'}
                                       onChange={(e) => handleNodeDataChange('sourceText', e.target.value)}
                                       className="ai-textarea"
                                       placeholder="{{ai_response}} or Hi {{name}}, your order is ready."
                                     />
                                     <span style={{ fontSize: '9px', color: '#64748b', marginTop: '2px' }}>Supports variables: {"{{ai_response}}"}, {"{{name}}"}, {"{{message}}"}</span>
                                   </div>

                                   <div className="ai-form-group">
                                     <label className="ai-label">Target WhatsApp Phone</label>
                                     <input
                                       type="text"
                                       value={selectedNode.data.phone || '{{wa_id}}'}
                                       onChange={(e) => handleNodeDataChange('phone', e.target.value)}
                                       className="ai-input"
                                       placeholder="{{wa_id}}"
                                     />
                                   </div>
                                 </>
                               )}

                          {/* B. Input Tab */}
                          {activePropertyTab === 'input' && (
                            <pre className="n8n-json-viewer" style={{ color: '#818cf8', flex: 1, margin: 0 }}>
                              {selectedNode.type === 'whatsapp_trigger' && JSON.stringify(triggerInputJson, null, 2)}
                              {selectedNode.type === 'ai_llm' && JSON.stringify(aiInputJson, null, 2)}
                              {selectedNode.type === 'whatsapp_send' && JSON.stringify(sendInputJson, null, 2)}
                              {selectedNode.type === 'simple_memory' && JSON.stringify({
                                sessionId: selectedNode.data.sessionIdType || "Connected Chat Trigger Node",
                                sessionKey: selectedNode.data.sessionKey || "{{wa_id}}",
                                contextWindowLength: selectedNode.data.contextWindowLength || 5
                              }, null, 2)}
                              {selectedNode.type === 'google_sheets' && JSON.stringify({
                                spreadsheetId: selectedNode.data.googleSheets?.spreadsheetId || "",
                                sheetName: selectedNode.data.googleSheets?.sheetName || "",
                                mappings: selectedNode.data.googleSheets?.mappings || {},
                                aiFields: selectedNode.data.googleSheets?.aiFields || {}
                              }, null, 2)}
                              {selectedNode.type === 'mongodb_atlas' && JSON.stringify({
                                collection: selectedNode.data.mongoDbAtlas?.collection || "",
                                operation: selectedNode.data.mongoDbAtlas?.operation || "read",
                                host: selectedNode.data.mongoDbAtlas?.host || "localhost",
                                database: selectedNode.data.mongoDbAtlas?.database || "",
                                embeddingField: selectedNode.data.mongoDbAtlas?.embeddingField || "embedding",
                                metadataField: selectedNode.data.mongoDbAtlas?.metadataField || "text",
                                limit: selectedNode.data.mongoDbAtlas?.limit || 4
                              }, null, 2)}
                            </pre>
                          )}

                          {/* C. Output Tab */}
                          {activePropertyTab === 'output' && (
                            <pre className="n8n-json-viewer" style={{ color: '#34d399', flex: 1, margin: 0 }}>
                              {selectedNode.type === 'whatsapp_trigger' && JSON.stringify(triggerOutputJson, null, 2)}
                              {selectedNode.type === 'ai_llm' && JSON.stringify(aiOutputJson, null, 2)}
                              {selectedNode.type === 'whatsapp_send' && JSON.stringify(sendOutputJson, null, 2)}
                              {selectedNode.type === 'simple_memory' && JSON.stringify({
                                success: true,
                                historyRetrieved: true,
                                messagesLoadedCount: selectedNode.data.contextWindowLength || 5
                              }, null, 2)}
                              {selectedNode.type === 'google_sheets' && JSON.stringify({
                                success: true,
                                rowAppended: true,
                                appendedValuesCount: Object.keys(selectedNode.data.googleSheets?.mappings || {}).length
                              }, null, 2)}
                              {selectedNode.type === 'mongodb_atlas' && JSON.stringify({
                                success: true,
                                collection: selectedNode.data.mongoDbAtlas?.collection || "",
                                operation: selectedNode.data.mongoDbAtlas?.operation || "read",
                                status: "connected"
                              }, null, 2)}
                            </pre>
                          )}

                        </div>

                      </div>
                    );
                  })()}
                </div>
              )}

            </div>
          )}
        </>
      )}

      {/* -------------------------------------------------------------
          VIEW 2: VISUAL EXECUTION HISTORY LOGS
          ------------------------------------------------------------- */}
      {activeView === 'history' && (
        <div className="ai-history-layout">
          {/* Left panel: List of executions */}
          <div className={`ai-history-list ${selectedLog ? 'has-selected' : ''}`}>
            <div className="ai-history-list-header">
              <h3>Executions History</h3>
              <ListFilter size={14} style={{ color: 'var(--text-muted)' }} />
            </div>

            {isHistoryLoading && history.length === 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 20px' }}>
                <div className="loader-spinner" style={{ width: '24px', height: '24px', borderWidth: '2px' }}></div>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '12px' }}>Loading logs...</p>
              </div>
            ) : history.length === 0 ? (
              <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
                No execution logs found. Sent messages will appear here.
              </div>
            ) : (
              history.map((log) => (
                <div
                  key={log._id}
                  onClick={() => setSelectedLog(log)}
                  className={`ai-history-card ${selectedLog?._id === log._id ? 'active' : ''}`}
                >
                  <div className="ai-history-card-top">
                    <span className={log.status === 'success' ? 'ai-badge-success' : 'ai-badge-failed'}>
                      {log.status === 'success' ? 'Succeeded' : 'Failed'}
                    </span>
                    <span className="ai-history-time">{formatDate(log.createdAt)}</span>
                  </div>
                  <div className="ai-history-message">
                    "{log.incomingMessage || 'No Message'}"
                  </div>
                  <div className="ai-history-meta">
                    <span>Contact: {log.contactName || log.contactPhone}</span>
                    <span>{(log.executionTimeMs / 1000).toFixed(2)}s</span>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Right panel: Execution Details & Visual flow diagram */}
          {selectedLog ? (() => {
            const orderedLogNodes = (() => {
              if (!selectedLog.nodes) return [];
              const list: any[] = [];
              const trigger = selectedLog.nodes.find((n: any) => n.type === 'whatsapp_trigger');
              const seqPath: any[] = [];
              if (trigger) {
                seqPath.push(trigger);
                let curr = trigger;
                let nextEdge = selectedLog.edges?.find((e: any) => e.source === curr.id && e.sourceHandle !== 'tool' && e.targetHandle !== 'tool' && e.targetHandle !== 'memory');
                while (nextEdge) {
                  const nextNode = selectedLog.nodes.find((n: any) => n.id === nextEdge.target);
                  if (nextNode && !seqPath.includes(nextNode)) {
                    seqPath.push(nextNode);
                    curr = nextNode;
                    nextEdge = selectedLog.edges?.find((e: any) => e.source === curr.id && e.sourceHandle !== 'tool' && e.targetHandle !== 'tool' && e.targetHandle !== 'memory');
                  } else {
                    break;
                  }
                }
              }
              seqPath.forEach((node: any) => {
                const incomingEdges = selectedLog.edges?.filter((e: any) => e.target === node.id && (e.targetHandle === 'tool' || e.targetHandle === 'memory')) || [];
                incomingEdges.forEach((edge: any) => {
                  const srcNode = selectedLog.nodes.find((n: any) => n.id === edge.source);
                  if (srcNode && !list.includes(srcNode) && !seqPath.includes(srcNode)) {
                    list.push(srcNode);
                  }
                });
                if (!list.includes(node)) {
                  list.push(node);
                }
              });
              selectedLog.nodes.forEach((n: any) => {
                if (!list.includes(n)) {
                  list.push(n);
                }
              });
              return list;
            })();

            const getNodeStatus = (node: any) => {
              if (node.type === 'whatsapp_trigger') return 'success';
              if (selectedLog.status === 'success') return 'success';
              const error = selectedLog.error || '';
              if (error.includes(node.id)) return 'failed';
              if (node.type === 'ai_llm' && (error.includes('AI') || error.includes('API key') || error.includes('completion'))) {
                return 'failed';
              }
              if (node.type === 'whatsapp_send' && (error.includes('send') || error.includes('outbound') || error.includes('phone or body'))) {
                return 'failed';
              }
              if (node.type === 'google_sheets' && (error.includes('Sheets') || error.includes('Spreadsheet ID') || error.includes('Service Account'))) {
                return 'failed';
              }
              const nodeIndex = orderedLogNodes.findIndex((n: any) => n.id === node.id);
              const failedNodeIndex = orderedLogNodes.findIndex((n: any) => {
                if (error.includes(n.id)) return true;
                if (n.type === 'ai_llm' && (error.includes('AI') || error.includes('API key') || error.includes('completion'))) return true;
                if (n.type === 'whatsapp_send' && (error.includes('send') || error.includes('outbound') || error.includes('phone or body'))) return true;
                if (n.type === 'google_sheets' && (error.includes('Sheets') || error.includes('Spreadsheet ID') || error.includes('Service Account'))) return true;
                return false;
              });
              if (failedNodeIndex === -1) return 'skipped';
              if (nodeIndex < failedNodeIndex) return 'success';
              if (nodeIndex === failedNodeIndex) return 'failed';
              return 'skipped';
            };

            const activeHistoryNodeObj = selectedLog.nodes?.find((n: any) => n.id === activeHistoryNodeId) || selectedLog.nodes?.find((n: any) => {
              if (activeHistoryNode === 'trigger' && n.type === 'whatsapp_trigger') return true;
              if (activeHistoryNode === 'ai_llm' && n.type === 'ai_llm') return true;
              if (activeHistoryNode === 'whatsapp_send' && n.type === 'whatsapp_send') return true;
              return false;
            });

            return (
              <div className="ai-history-details">
                <button
                  className="ai-history-back-btn"
                  onClick={() => setSelectedLog(null)}
                >
                  <ArrowLeft size={14} /> Back to Executions List
                </button>
                <div className="ai-details-header">
                  <div className="ai-details-title">
                    <h2>Execution RUN Details</h2>
                    <p>ID: {selectedLog._id} &bull; Executed on {formatDate(selectedLog.createdAt)}</p>
                  </div>

                  <div className="ai-details-stats">
                    <div className="ai-stat-pill">
                      <span className="ai-stat-label">Contact:</span>
                      <span className="ai-stat-value">{selectedLog.contactName || 'Unknown'} ({selectedLog.contactPhone})</span>
                    </div>
                    <div className="ai-stat-pill">
                      <span className="ai-stat-label">Duration:</span>
                      <span className="ai-stat-value">{(selectedLog.executionTimeMs / 1000).toFixed(2)}s</span>
                    </div>

                    {/* COPY TO FLOW EDITOR BUTTON (n8n style) */}
                    <button
                      onClick={() => {
                        if (selectedLog && selectedLog.nodes && selectedLog.nodes.length > 0) {
                          // Mark as loaded from history to preserve test variables
                          setHasCopiedFromLog(true);

                          setNodes(selectedLog.nodes);
                          setEdges(selectedLog.edges || []);

                          // Load exact runtime parameters into node testing fields
                          setSimMessage(selectedLog.incomingMessage || '');
                          setTestMessage(selectedLog.incomingMessage || '');
                          setTestPhone(selectedLog.contactPhone || '919876543210');
                          setTestBody(selectedLog.response || '');
                          setSendTestOutput('');
                          setTestOutput('');

                          // Save actual log payload references for split columns rendering
                          setCopiedLogData(selectedLog);

                          setActiveView('editor');
                          setViewMode('editor');
                          setSelectedNode(null);
                          showToastMsg('Loaded flow configurations & pasted execution variables into node testing states successfully.', 'success');
                          setTimeout(() => {
                            if (reactFlowInstance) {
                              reactFlowInstance.fitView({ padding: 0.2 });
                            }
                          }, 100);
                        } else {
                          showToastMsg('This log record does not contain visual node configurations (old record).', 'error');
                        }
                      }}
                      className="ai-btn ai-btn-save"
                      title="Load this execution's visual flow into the builder editor to debug/re-run"
                    >
                      <Cpu size={12} />
                      <span>Copy to Flow Editor</span>
                    </button>
                  </div>
                </div>

                {/* Visual Execution Flow (n8n style - CLICKABLE NODES!) */}
                <div className="ai-visual-execution">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                    <div className="ai-visual-title">Visual Node Path</div>
                    <span style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                      Tip: Click any node below to inspect its inputs/outputs
                    </span>
                  </div>
                  <div className="ai-execution-flow" style={{ display: 'flex', alignItems: 'center', gap: '8px', overflowX: 'auto', paddingBottom: '8px' }}>
                    {orderedLogNodes.map((node, index) => {
                      const nodeStatus = getNodeStatus(node);
                      const isSelected = activeHistoryNodeId === node.id || (!activeHistoryNodeId && activeHistoryNodeObj?.id === node.id);

                      let nodeTypeLabel = "Node";
                      let nodeNameLabel = node.data?.label || "Node";
                      let badgeClass = "skipped";
                      let iconElement = <Clock size={12} />;
                      let statusLabel = "Skipped";

                      if (node.type === 'whatsapp_trigger') {
                        nodeTypeLabel = "WhatsApp Trigger";
                        nodeNameLabel = "Incoming Message";
                      } else if (node.type === 'ai_llm') {
                        nodeTypeLabel = "AI / LLM Node";
                        nodeNameLabel = node.data?.label || "LLM Completion";
                      } else if (node.type === 'whatsapp_send') {
                        nodeTypeLabel = "Send Message";
                        nodeNameLabel = node.data?.label || "Outbound WhatsApp";
                      } else if (node.type === 'google_sheets') {
                        nodeTypeLabel = "Google Sheets";
                        nodeNameLabel = node.data?.label || "Sheets Row Append";
                      } else if (node.type === 'simple_memory') {
                        nodeTypeLabel = "Simple Memory";
                        nodeNameLabel = node.data?.label || "Session History";
                      } else if (node.type === 'voice_stt') {
                        nodeTypeLabel = "Voice STT (Whisper)";
                        nodeNameLabel = node.data?.label || "Speech Transcriber";
                      } else if (node.type === 'voice_tts') {
                        nodeTypeLabel = "Text-to-Speech (TTS)";
                        nodeNameLabel = node.data?.label || "Voice Synthesizer";
                      }

                      if (nodeStatus === 'success') {
                        badgeClass = "success";
                        iconElement = <CheckCircle2 size={12} />;
                        statusLabel = "Succeeded";
                      } else if (nodeStatus === 'failed') {
                        badgeClass = "failed";
                        iconElement = <XCircle size={12} />;
                        statusLabel = "Failed";
                      }

                      return (
                        <React.Fragment key={node.id}>
                          {index > 0 && (
                            <div className={`ai-flow-connector ${nodeStatus === 'success' || nodeStatus === 'failed' ? 'active' : ''}`}></div>
                          )}
                          <div
                            onClick={() => {
                              if (nodeStatus !== 'skipped') {
                                setActiveHistoryNodeId(node.id);
                                if (node.type === 'whatsapp_trigger') setActiveHistoryNode('trigger');
                                else if (node.type === 'ai_llm') setActiveHistoryNode('ai_llm');
                                else if (node.type === 'whatsapp_send') setActiveHistoryNode('whatsapp_send');
                                else setActiveHistoryNode(node.type);
                              }
                            }}
                            className={`ai-execution-node ${nodeStatus} ${isSelected ? 'selected' : ''}`}
                            style={{ cursor: nodeStatus === 'skipped' ? 'not-allowed' : 'pointer' }}
                          >
                            <span className="ai-node-type-label">{nodeTypeLabel}</span>
                            <span className="ai-node-name-label">{nodeNameLabel}</span>
                            <div className={`ai-node-status-indicator status-${badgeClass}`}>
                              {iconElement}
                              <span>{statusLabel}</span>
                            </div>
                          </div>
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>

                {/* Dynamic node detail inspector block */}
                <div className="ai-inspect-section-wrapper" style={{ marginTop: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 'bold', color: 'var(--accent-primary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                      Node Inspector:
                    </span>
                    <span style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-main)' }}>
                      {activeHistoryNodeObj?.type === 'whatsapp_trigger' && 'WhatsApp Trigger Node (Incoming Event)'}
                      {activeHistoryNodeObj?.type === 'ai_llm' && 'AI / LLM Node (Model Query)'}
                      {activeHistoryNodeObj?.type === 'whatsapp_send' && 'Send Message Node (Meta Outbox API)'}
                      {activeHistoryNodeObj?.type === 'google_sheets' && (
                        activeHistoryNodeObj.data?.googleSheets?.operation === 'read' ? 'Google Sheets Node (Knowledge & Catalog Lookup Tool)' :
                          activeHistoryNodeObj.data?.googleSheets?.operation === 'write' ? 'Google Sheets Node (Row Append API)' :
                            'Google Sheets Node (Read & Write Tool)'
                      )}
                      {activeHistoryNodeObj?.type === 'simple_memory' && 'Simple Memory Node (Chat History Context)'}
                    </span>
                  </div>

                  <div className="ai-inspect-section">
                    {/* Left Box: Node Input */}
                    <div className="ai-inspect-box">
                      <div className="ai-inspect-title">Node Input Data</div>
                      <div className="ai-inspect-content" style={{ color: '#0284c7' }}>
                        {activeHistoryNodeObj?.type === 'whatsapp_trigger' && JSON.stringify({
                          event: "messages",
                          platform: "whatsapp",
                          phone_number_id: "1178079175384793"
                        }, null, 2)}

                        {activeHistoryNodeObj?.type === 'ai_llm' && JSON.stringify({
                          provider: activeHistoryNodeObj.data?.provider || "openai / gemini",
                          model: activeHistoryNodeObj.data?.model || "gpt-4o-mini / gemini-1.5-flash",
                          systemPrompt: activeHistoryNodeObj.data?.systemPrompt || "You are a helpful assistant.",
                          userPrompt: selectedLog.incomingMessage
                        }, null, 2)}

                        {activeHistoryNodeObj?.type === 'whatsapp_send' && (selectedLog.error && !selectedLog.response ? JSON.stringify({
                          status: "skipped",
                          reason: "Previous LLM node execution failed"
                        }, null, 2) : JSON.stringify({
                          to: selectedLog.contactPhone,
                          body_template: activeHistoryNodeObj.data?.body || "{{ai_response}}",
                          resolved_body: selectedLog.response
                        }, null, 2))}

                        {activeHistoryNodeObj?.type === 'google_sheets' && JSON.stringify({
                          spreadsheetId: activeHistoryNodeObj.data?.googleSheets?.spreadsheetId || "",
                          sheetName: activeHistoryNodeObj.data?.googleSheets?.sheetName || "Sheet1",
                          operation: activeHistoryNodeObj.data?.googleSheets?.operation || "both",
                          description: activeHistoryNodeObj.data?.googleSheets?.description || "Product catalog & prices",
                          mappings: activeHistoryNodeObj.data?.googleSheets?.mappings || {},
                          aiFields: activeHistoryNodeObj.data?.googleSheets?.aiFields || {}
                        }, null, 2)}

                        {activeHistoryNodeObj?.type === 'simple_memory' && JSON.stringify({
                          sessionKey: activeHistoryNodeObj.data?.sessionKey || "{{wa_id}}",
                          contextWindowLength: activeHistoryNodeObj.data?.contextWindowLength || 5
                        }, null, 2)}
                      </div>
                    </div>

                    {/* Right Box: Node Output */}
                    <div className="ai-inspect-box">
                      <div className="ai-inspect-title">Node Output Data</div>
                      <div className="ai-inspect-content" style={{ color: '#059669' }}>
                        {activeHistoryNodeObj?.type === 'whatsapp_trigger' && JSON.stringify({
                          wa_id: selectedLog.contactPhone,
                          name: selectedLog.contactName?.trim(),
                          message: selectedLog.incomingMessage
                        }, null, 2)}

                        {activeHistoryNodeObj?.type === 'ai_llm' && (selectedLog.error && selectedLog.error.toLowerCase().includes('ai') ? JSON.stringify({
                          status: "failed",
                          error: selectedLog.error
                        }, null, 2) : JSON.stringify({
                          status: "success",
                          ai_response: selectedLog.response
                        }, null, 2))}

                        {activeHistoryNodeObj?.type === 'whatsapp_send' && (selectedLog.status === 'success' ? JSON.stringify({
                          status: "success",
                          meta_api: "Message sent successfully",
                          recipient_phone: selectedLog.contactPhone,
                          sent_body: selectedLog.response
                        }, null, 2) : selectedLog.error && !selectedLog.response ? JSON.stringify({
                          status: "skipped",
                          reason: "Previous node failed, skipping Meta API dispatch"
                        }, null, 2) : JSON.stringify({
                          status: "failed",
                          error: selectedLog.error
                        }, null, 2))}

                        {activeHistoryNodeObj?.type === 'google_sheets' && (getNodeStatus(activeHistoryNodeObj) === 'success' ? JSON.stringify({
                          status: "success",
                          mode: activeHistoryNodeObj.data?.googleSheets?.operation || 'both',
                          toolsEnabled: activeHistoryNodeObj.data?.googleSheets?.operation === 'read' ? ['read_from_google_sheets'] :
                            activeHistoryNodeObj.data?.googleSheets?.operation === 'write' ? ['write_to_google_sheets'] :
                              ['read_from_google_sheets', 'write_to_google_sheets'],
                          sheetName: activeHistoryNodeObj.data?.googleSheets?.sheetName || "Sheet1",
                          spreadsheetId: activeHistoryNodeObj.data?.googleSheets?.spreadsheetId || ""
                        }, null, 2) : getNodeStatus(activeHistoryNodeObj) === 'skipped' ? JSON.stringify({
                          status: "skipped",
                          reason: "Previous node failed, skipping Sheets API dispatch"
                        }, null, 2) : JSON.stringify({
                          status: "failed",
                          error: selectedLog.error
                        }, null, 2))}

                        {activeHistoryNodeObj?.type === 'simple_memory' && JSON.stringify({
                          success: true,
                          historyRetrieved: true,
                          messagesLoadedCount: activeHistoryNodeObj.data?.contextWindowLength || 5
                        }, null, 2)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()
            : (
              <div className="ai-history-empty">
                <AlertCircle size={28} />
                <p>Select an execution log from the list to view visual paths and variables.</p>
              </div>
            )}
        </div>
      )}

      {/* Visual Premium Custom Dialog Modal */}
      {customModal && customModal.isOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(15, 23, 42, 0.4)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          animation: 'fadeIn 0.2s ease-out'
        }} onClick={() => customModal.onCancel?.()}>
          <div style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '16px',
            width: '420px',
            padding: '24px',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px'
          }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#0f172a' }}>{customModal.title}</h3>
            <p style={{ margin: 0, fontSize: '12px', color: '#64748b', lineHeight: 1.5 }}>{customModal.message}</p>

            {customModal.type === 'prompt' && (
              <input
                type="text"
                value={customModal.inputValue || ''}
                onChange={(e) => setCustomModal({ ...customModal, inputValue: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    customModal.onConfirm(customModal.inputValue);
                  }
                }}
                style={{
                  background: '#090d16',
                  color: '#fff',
                  border: '1px solid var(--border-color)',
                  borderRadius: '6px',
                  padding: '8px 12px',
                  fontSize: '12px',
                  outline: 'none',
                  width: '100%'
                }}
                autoFocus
              />
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
              {customModal.type !== 'alert' && (
                <button
                  onClick={() => {
                    customModal.onCancel?.();
                    setCustomModal(null);
                  }}
                  className="ai-btn"
                  style={{ fontSize: '11px', padding: '6px 14px', borderRadius: '6px', border: '1px solid var(--border-color)' }}
                >
                  Cancel
                </button>
              )}
              <button
                onClick={() => customModal.onConfirm(customModal.inputValue)}
                className="ai-btn"
                style={{
                  background: 'linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)',
                  borderColor: 'transparent',
                  color: '#fff',
                  fontSize: '11px',
                  padding: '6px 16px',
                  borderRadius: '6px',
                  fontWeight: 600
                }}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* -------------------------------------------------------------
          MONGODB ATLAS CONNECTION MODAL (Images 2 & 3 reference)
          ------------------------------------------------------------- */}
      {showMongoModal && selectedNode && selectedNode.type === 'mongodb_atlas' && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0, 0, 0, 0.75)',
          zIndex: 9999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backdropFilter: 'blur(4px)'
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: '12px',
            width: '650px',
            maxWidth: '92vw',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
            border: '1px solid #e2e8f0',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column'
          }}>
            {/* Modal Header */}
            <div style={{
              padding: '16px 20px',
              borderBottom: '1px solid #f1f5f9',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              background: '#fafafa'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ background: '#ecfdf5', color: '#10b981', padding: '6px', borderRadius: '8px' }}>
                  <Database size={20} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#0f172a' }}>MongoDB account</h3>
                  <p style={{ margin: 0, fontSize: '11px', color: '#64748b' }}>MongoDB Atlas / Self-Hosted credentials</p>
                </div>
              </div>
              <button
                onClick={() => setShowMongoModal(false)}
                style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '4px' }}
              >
                ✕
              </button>
            </div>

            {/* Modal Body with Left Navigation & Right Content */}
            <div style={{ display: 'flex', minHeight: '380px' }}>
              {/* Left Tab List */}
              <div style={{ width: '150px', borderRight: '1px solid #f1f5f9', background: '#f8fafc', padding: '12px' }}>
                <div style={{
                  padding: '8px 12px',
                  borderRadius: '6px',
                  background: '#ffffff',
                  color: '#0f172a',
                  fontWeight: 600,
                  fontSize: '12px',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
                  marginBottom: '4px',
                  cursor: 'pointer'
                }}>
                  Connection
                </div>
                <div style={{ padding: '8px 12px', borderRadius: '6px', color: '#64748b', fontSize: '12px', cursor: 'pointer' }}>
                  Sharing
                </div>
                <div style={{ padding: '8px 12px', borderRadius: '6px', color: '#64748b', fontSize: '12px', cursor: 'pointer' }}>
                  Details
                </div>
              </div>

              {/* Right Connection Form */}
              <div style={{ flex: 1, padding: '20px', overflowY: 'auto', color: '#1e293b' }}>
                <div style={{ marginBottom: '14px' }}>
                  <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>
                    Configuration Type
                  </label>
                  <select
                    value={selectedNode.data.mongoDbAtlas?.connectionType || 'values'}
                    onChange={(e) => {
                      const ma = { ...(selectedNode.data.mongoDbAtlas || {}) };
                      ma.connectionType = e.target.value as 'values' | 'uri';
                      handleNodeDataChange('mongoDbAtlas', ma);
                    }}
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', color: '#0f172a' }}
                  >
                    <option value="values">Values (Host, Database, User, Password)</option>
                    <option value="uri">Connection String (URI)</option>
                  </select>
                </div>

                {selectedNode.data.mongoDbAtlas?.connectionType === 'uri' ? (
                  <div style={{ marginBottom: '14px' }}>
                    <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>
                      MongoDB Connection URI
                    </label>
                    <input
                      type="text"
                      value={selectedNode.data.mongoDbAtlas?.uri || ''}
                      onChange={(e) => {
                        const ma = { ...(selectedNode.data.mongoDbAtlas || {}) };
                        ma.uri = e.target.value;
                        handleNodeDataChange('mongoDbAtlas', ma);
                      }}
                      placeholder="mongodb+srv://username:password@cluster.mongodb.net/dbname"
                      style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', color: '#0f172a' }}
                    />
                  </div>
                ) : (
                  <>
                    <div style={{ marginBottom: '12px' }}>
                      <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Host</label>
                      <input
                        type="text"
                        value={selectedNode.data.mongoDbAtlas?.host || 'localhost'}
                        onChange={(e) => {
                          const ma = { ...(selectedNode.data.mongoDbAtlas || {}) };
                          ma.host = e.target.value;
                          handleNodeDataChange('mongoDbAtlas', ma);
                        }}
                        style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', color: '#0f172a' }}
                      />
                    </div>

                    <div style={{ marginBottom: '12px' }}>
                      <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Database</label>
                      <input
                        type="text"
                        value={selectedNode.data.mongoDbAtlas?.database || ''}
                        onChange={(e) => {
                          const ma = { ...(selectedNode.data.mongoDbAtlas || {}) };
                          ma.database = e.target.value;
                          handleNodeDataChange('mongoDbAtlas', ma);
                        }}
                        placeholder="e.g. whatsapp_crm"
                        style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', color: '#0f172a' }}
                      />
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>User</label>
                        <input
                          type="text"
                          value={selectedNode.data.mongoDbAtlas?.user || ''}
                          onChange={(e) => {
                            const ma = { ...(selectedNode.data.mongoDbAtlas || {}) };
                            ma.user = e.target.value;
                            handleNodeDataChange('mongoDbAtlas', ma);
                          }}
                          style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', color: '#0f172a' }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Password</label>
                        <input
                          type="password"
                          value={selectedNode.data.mongoDbAtlas?.password || ''}
                          onChange={(e) => {
                            const ma = { ...(selectedNode.data.mongoDbAtlas || {}) };
                            ma.password = e.target.value;
                            handleNodeDataChange('mongoDbAtlas', ma);
                          }}
                          style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', color: '#0f172a' }}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Port</label>
                        <input
                          type="number"
                          value={selectedNode.data.mongoDbAtlas?.port || 27017}
                          onChange={(e) => {
                            const ma = { ...(selectedNode.data.mongoDbAtlas || {}) };
                            ma.port = parseInt(e.target.value, 10) || 27017;
                            handleNodeDataChange('mongoDbAtlas', ma);
                          }}
                          style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', color: '#0f172a' }}
                        />
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                        <label style={{ fontSize: '11.5px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Use TLS</label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '12px' }}>
                          <input
                            type="checkbox"
                            checked={!!selectedNode.data.mongoDbAtlas?.useTls}
                            onChange={(e) => {
                              const ma = { ...(selectedNode.data.mongoDbAtlas || {}) };
                              ma.useTls = e.target.checked;
                              handleNodeDataChange('mongoDbAtlas', ma);
                            }}
                            style={{ width: '16px', height: '16px', accentColor: '#ef4444' }}
                          />
                          <span>{selectedNode.data.mongoDbAtlas?.useTls ? 'TLS Enabled' : 'Disabled'}</span>
                        </label>
                      </div>
                    </div>
                  </>
                )}

                <div style={{ fontSize: '10.5px', color: '#64748b', marginTop: '8px' }}>
                  Enterprise plan users can pull credentials from external vaults. <a href="#" onClick={(e) => e.preventDefault()} style={{ color: '#ef4444' }}>More info</a>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div style={{
              padding: '12px 20px',
              borderTop: '1px solid #f1f5f9',
              background: '#fafafa',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <button
                type="button"
                onClick={async () => {
                  if (!selectedNode || selectedNode.type !== 'mongodb_atlas') return;
                  setIsTestingMongo(true);
                  try {
                    const config = selectedNode.data?.mongoDbAtlas || {};
                    const res = await fetch(`${API_BASE}/flows/mongodb/test-connection`, {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                      },
                      body: JSON.stringify(config)
                    });
                    const json = await res.json();
                    if (res.ok && json.success) {
                      showToastMsg('MongoDB connection test succeeded! Database pinged OK.', 'success');
                    } else {
                      showToastMsg(`MongoDB connection failed: ${json.error || 'Check host, port, credentials'}`, 'error');
                    }
                  } catch (err: any) {
                    showToastMsg(`Connection error: ${err.message}`, 'error');
                  } finally {
                    setIsTestingMongo(false);
                  }
                }}
                disabled={isTestingMongo}
                style={{
                  background: 'transparent',
                  border: '1px solid #cbd5e1',
                  color: '#475569',
                  padding: '6px 14px',
                  borderRadius: '6px',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                {isTestingMongo ? <RefreshCw size={12} className="animate-spin" /> : <Database size={12} />}
                <span>{isTestingMongo ? 'Testing...' : 'Test Connection'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowMongoModal(false);
                  showToastMsg('MongoDB Atlas connection settings updated.', 'success');
                }}
                style={{
                  background: '#ef4444',
                  border: 'none',
                  color: '#ffffff',
                  padding: '7px 20px',
                  borderRadius: '6px',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Selection outline CSS for React Flow edges */}
      <style>{`
        .react-flow__edge.selected .react-flow__edge-path {
          stroke: #ef4444 !important;
          stroke-width: 3px !important;
          filter: drop-shadow(0 0 6px rgba(239, 68, 68, 0.6));
        }
      `}</style>

    </div>
  );
};
