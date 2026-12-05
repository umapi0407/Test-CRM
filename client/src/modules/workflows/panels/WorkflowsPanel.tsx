import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { fetchJsonWithCache } from '../../../utils/clientCache';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  addEdge,
  MarkerType,
  Handle,
  Position,
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type EdgeProps,
  useReactFlow
} from '@xyflow/react';
import type {
  ReactFlowInstance,
  Edge,
  Node,
  Connection
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Play,
  Settings,
  Plus,
  Trash2,
  ArrowLeft,
  Save,
  Database,
  HelpCircle,
  X,
  MessageSquare,
  Send,
  Image,
  Video,
  Music,
  File,
  CheckCircle2,
  RefreshCw,
  FolderOpen,
  ChevronDown,
  Clock,
  Copy,
  Undo2,
  Redo2,
  Calendar,
  Users,
  Sparkles,
  Download,
  Upload,
  ShoppingBag,
  Globe,
  Layers,
  Link2,
  Eye,
  Tag,
  Bookmark,
  SlidersHorizontal
} from 'lucide-react';
import { workflowApi } from '../services/workflowApi';
import type { Workflow, WorkflowNode, FlowSettings, TriggerRule } from '../types';
import '../styles/workflows.css';
import { CustomDropdown } from '../../../components/CustomDropdown';
import {
  exportWhatsAppWorkflowAsJson,
  validateAndReadWorkflowJson
} from '../../../utils/workflowJsonHandler';
import {
  evaluateMultipleTriggerRules
} from '../../../utils/triggerMatcher';

// -------------------------------------------------------------
// 1. CUSTOM REACT FLOW NODE COMPONENTS
// -------------------------------------------------------------

const TextNodeComponent = ({ id, data }: any) => {
  return (
    <div className={`custom-node-flows node-text ${id === 'start' ? 'node-start' : ''}`}>
      {id !== 'start' && <Handle type="target" position={Position.Top} />}
      <div className="custom-node-header">
        <MessageSquare size={14} style={{ color: '#3b82f6' }} />
        <span>{id === 'start' ? 'Start Node (Text)' : 'Text Message'}</span>
      </div>
      <div className="custom-node-body">{data.text || 'Type message here...'}</div>
      {data.saveToVariable && (
        <div style={{ fontSize: '10px', color: '#a78bfa', marginTop: '6px' }}>
          💾 Save to: <strong>{data.saveToVariable}</strong>
        </div>
      )}
      <Handle type="source" position={Position.Bottom} id="next" />
    </div>
  );
};

const CaptureNodeComponent = ({ data }: any) => {
  return (
    <div className="custom-node-flows node-capture">
      <Handle type="target" position={Position.Top} />
      <div className="custom-node-header" style={{ color: '#06b6d4' }}>
        <MessageSquare size={14} />
        <span>Capture User Input</span>
      </div>
      <div className="custom-node-body">{data.text || 'Ask the customer a question...'}</div>
      <div style={{ fontSize: '10px', color: '#67e8f9', marginTop: '6px' }}>
        Save as: <strong>{data.inputVariable || 'user_input'}</strong>
      </div>
      <Handle type="source" position={Position.Bottom} id="next" />
    </div>
  );
};

const ButtonNodeComponent = ({ id, data }: any) => {
  return (
    <div className={`custom-node-flows node-button ${id === 'start' ? 'node-start' : ''}`}>
      {id !== 'start' && <Handle type="target" position={Position.Top} />}
      <div className="custom-node-header">
        <Settings size={14} style={{ color: '#7c3aed' }} />
        <span>{id === 'start' ? 'Start Node (Buttons)' : 'Buttons Options'}</span>
      </div>
      <div className="custom-node-body">{data.text || 'Please choose an option below:'}</div>
      <div style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
        {(data.buttons || []).map((btn: any) => (
          <div
            key={btn.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: 'rgba(124, 58, 237, 0.06)',
              border: '1px solid rgba(124, 58, 237, 0.15)',
              padding: '6px 10px',
              borderRadius: '6px',
              fontSize: '11px',
              color: '#4c1d95',
              fontWeight: 500,
              position: 'relative'
            }}
          >
            <span>{btn.title}</span>
            <Handle
              type="source"
              position={Position.Right}
              id={btn.id}
              style={{ right: '-20px', background: '#7c3aed' }}
            />
          </div>
        ))}
      </div>
    </div>
  );
};

const ActionButtonNodeComponent = ({ data }: any) => {
  const actionButtons = data.actionButtons || [];
  return (
    <div className="custom-node-flows node-action_button">
      <Handle type="target" position={Position.Top} />
      <div className="custom-node-header" style={{ color: '#2563eb', borderBottom: '1px solid rgba(37, 99, 235, 0.15)', paddingBottom: '4px', marginBottom: '6px' }}>
        <Link2 size={14} style={{ color: '#2563eb' }} />
        <span>Action Buttons</span>
      </div>
      {data.headerText && (
        <div style={{ fontSize: '10px', fontWeight: 700, color: '#1d4ed8', marginBottom: '2px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          {data.headerText}
        </div>
      )}
      <div className="custom-node-body">{data.text || 'Click an action button below...'}</div>
      {data.footerText && (
        <div style={{ fontSize: '10px', color: '#64748b', fontStyle: 'italic', marginTop: '4px' }}>
          {data.footerText}
        </div>
      )}
      <div style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
        {actionButtons.map((btn: any) => {
          const typeIcon = btn.type === 'url' ? '🌐' : btn.type === 'call' ? '📞' : btn.type === 'copy_code' ? '📋' : '💬';
          const typeColor = btn.type === 'url' ? '#2563eb' : btn.type === 'call' ? '#16a34a' : btn.type === 'copy_code' ? '#d97706' : '#7c3aed';
          const bgColor = btn.type === 'url' ? 'rgba(37, 99, 235, 0.08)' : btn.type === 'call' ? 'rgba(22, 163, 74, 0.08)' : btn.type === 'copy_code' ? 'rgba(217, 119, 6, 0.08)' : 'rgba(124, 58, 237, 0.08)';
          
          return (
            <div
              key={btn.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: bgColor,
                border: `1px solid ${typeColor}30`,
                padding: '5px 8px',
                borderRadius: '6px',
                fontSize: '11px',
                color: typeColor,
                fontWeight: 600,
                position: 'relative'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden' }}>
                <span>{typeIcon}</span>
                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{btn.label || 'Button'}</span>
              </div>
              {btn.type === 'quick_reply' && (
                <Handle
                  type="source"
                  position={Position.Right}
                  id={btn.id}
                  style={{ right: '-16px', background: '#7c3aed' }}
                />
              )}
            </div>
          );
        })}
      </div>
      <Handle type="source" position={Position.Bottom} id="next" />
    </div>
  );
};

const MediaNodeComponent = ({ data }: any) => {
  const icon = data.mediaType === 'image' ? <Image size={14} /> :
    data.mediaType === 'video' ? <Video size={14} /> :
      data.mediaType === 'audio' ? <Music size={14} /> : <File size={14} />;
  return (
    <div className="custom-node-flows node-media">
      <Handle type="target" position={Position.Top} />
      <div className="custom-node-header" style={{ color: '#ec4899' }}>
        {icon}
        <span>Media ({data.mediaType || 'image'})</span>
      </div>
      <div className="custom-node-body">
        {data.caption ? <span style={{ fontStyle: 'italic' }}>"{data.caption}"</span> : (data.mediaUrl ? 'Media Attachment' : 'No media configured')}
      </div>
      <Handle type="source" position={Position.Bottom} id="next" />
    </div>
  );
};

const ConditionNodeComponent = ({ data }: any) => {
  const condType = data.conditionType || (data.customFieldKey ? 'custom_field' : (data.variable ? 'variable' : 'custom_field'));
  const op = data.operator || 'equals';

  const getOpLabel = (operator: string) => {
    switch (operator) {
      case 'equals': return 'equals';
      case 'not_equals': return 'does not equal';
      case 'contains': return 'contains';
      case 'not_contains': return 'does not contain';
      case 'starts_with': return 'starts with';
      case 'is_empty': return 'is empty';
      case 'is_not_empty': return 'is not empty';
      default: return operator;
    }
  };

  return (
    <div className="custom-node-flows node-condition" style={{ minWidth: '200px' }}>
      <Handle type="target" position={Position.Top} />
      <div className="custom-node-header" style={{ color: '#f59e0b', display: 'flex', alignItems: 'center', gap: '6px' }}>
        <HelpCircle size={14} />
        <span>Condition (If / Else)</span>
      </div>
      <div className="custom-node-body" style={{ fontSize: '11px', padding: '8px 10px' }}>
        {condType === 'custom_field' ? (
          <div>
            <div style={{ fontSize: '10px', color: '#6366f1', fontWeight: 600, marginBottom: '2px' }}>
              🔖 Custom Field Check:
            </div>
            <div>
              Key <strong>[{data.customFieldKey || 'label'}]</strong> {getOpLabel(op)}
              {op !== 'is_empty' && op !== 'is_not_empty' && (
                <span> <strong>"{data.value || ''}"</strong></span>
              )}
            </div>
          </div>
        ) : condType === 'contact_tag' ? (
          <div>
            <div style={{ fontSize: '10px', color: '#0d9488', fontWeight: 600, marginBottom: '2px' }}>
              🏷️ Contact Tag Check:
            </div>
            <div>
              Tag {op === 'not_contains' ? 'does not have' : 'has'} <strong>"{data.value || ''}"</strong>
            </div>
          </div>
        ) : (
          <div>
            <div style={{ fontSize: '10px', color: '#64748b', fontWeight: 600, marginBottom: '2px' }}>
              💬 Variable Check:
            </div>
            <div>
              If <strong>{data.variable || '?'}</strong> {getOpLabel(op)}
              {op !== 'is_empty' && op !== 'is_not_empty' && (
                <span> <strong>"{data.value || ''}"</strong></span>
              )}
            </div>
          </div>
        )}
      </div>
      <div style={{ marginTop: '10px', display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: '#9ca3af', padding: '0 4px' }}>
        <div style={{ position: 'relative' }}>
          <span style={{ color: '#10b981', fontWeight: 600 }}>True</span>
          <Handle type="source" position={Position.Bottom} id="true" style={{ left: '10px', background: '#10b981' }} />
        </div>
        <div style={{ position: 'relative' }}>
          <span style={{ color: '#ef4444', fontWeight: 600 }}>False</span>
          <Handle type="source" position={Position.Bottom} id="false" style={{ left: '20px', background: '#ef4444' }} />
        </div>
      </div>
    </div>
  );
};

const SheetsNodeComponent = ({ data }: any) => {
  return (
    <div className="custom-node-flows node-sheets">
      <Handle type="target" position={Position.Top} />
      <div className="custom-node-header" style={{ color: '#10b981' }}>
        <Database size={14} />
        <span>Google Sheets</span>
      </div>
      <div className="custom-node-body" style={{ fontSize: '11px' }}>
        Log lead to:<br />
        <span style={{ color: '#10b981', fontWeight: 600 }}>{data.googleSheets?.sheetName || 'Not configured'}</span>
      </div>
      <Handle type="source" position={Position.Bottom} id="next" />
    </div>
  );
};

const ListNodeComponent = ({ id, data }: any) => {
  return (
    <div className={`custom-node-flows node-list ${id === 'start' ? 'node-start' : ''}`}>
      {id !== 'start' && <Handle type="target" position={Position.Top} />}
      <div className="custom-node-header" style={{ color: '#059669' }}>
        <Database size={14} style={{ color: '#059669' }} />
        <span>{id === 'start' ? 'Start Node (List)' : 'List Menu'}</span>
      </div>
      <div className="custom-node-body">
        <div style={{ fontWeight: 600, fontSize: '11px', color: '#059669', marginBottom: '4px' }}>
          🔘 Button: {data.buttonText || 'Select Option'}
        </div>
        <div style={{ color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {data.text || 'Type prompt message...'}
        </div>
      </div>
      <div style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
        {(data.sections || []).map((sec: any) => (
          <div key={sec.id} style={{ borderTop: '1px dashed rgba(5, 150, 105, 0.2)', paddingTop: '4px', marginTop: '4px' }}>
            <span style={{ fontSize: '9px', fontWeight: 700, color: '#059669', textTransform: 'uppercase', display: 'block', marginBottom: '2px', letterSpacing: '0.5px' }}>
              {sec.title}
            </span>
            {(sec.rows || []).map((row: any) => (
              <div
                key={row.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  background: 'rgba(5, 150, 105, 0.06)',
                  border: '1px solid rgba(5, 150, 105, 0.15)',
                  padding: '5px 8px',
                  borderRadius: '5px',
                  fontSize: '10px',
                  color: '#065f46',
                  fontWeight: 500,
                  position: 'relative',
                  marginBottom: '2px'
                }}
              >
                <span>{row.title}</span>
                <Handle
                  type="source"
                  position={Position.Right}
                  id={row.id}
                  style={{ right: '-16px', background: '#10b981' }}
                />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};

const DelayNodeComponent = ({ data }: any) => {
  return (
    <div className="custom-node-flows node-delay">
      <Handle type="target" position={Position.Top} />
      <div className="custom-node-header" style={{ color: '#f59e0b' }}>
        <Clock size={14} />
        <span>Delay / Wait</span>
      </div>
      <div className="custom-node-body" style={{ fontSize: '11px' }}>
        Pause for:<br />
        <span style={{ color: '#f59e0b', fontWeight: 600 }}>{data.duration || 3} seconds</span>
      </div>
      <Handle type="source" position={Position.Bottom} id="next" />
    </div>
  );
};

const ScheduleNodeComponent = ({ data }: any) => {
  const schedule = data.schedule || { frequency: 'daily', time: '09:00' };
  let label = 'Not configured';

  if (schedule.frequency === 'relative') {
    const amount = schedule.relativeAmount || 2;
    const unit = schedule.relativeUnit || 'hours';
    const event = schedule.relativeEvent === 'campaign_sent' ? 'Campaign' : 'Last Message';
    label = `⏱️ ${amount} ${unit} after ${event}`;
  } else if (schedule.frequency === 'once') {
    const isDone = schedule.isExecuted === true || schedule.status === 'COMPLETED';
    label = `${isDone ? '✅ Executed' : '⏳ Once'}: ${schedule.onceDate || ''} at ${schedule.time || ''}`;
  } else if (schedule.frequency === 'daily') {
    label = `Daily at ${schedule.time}`;
  } else if (schedule.frequency === 'weekly') {
    const daysMap = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const days = (schedule.days || []).map((d: number) => daysMap[d]).join(', ');
    label = `Weekly on [${days}] at ${schedule.time}`;
  } else if (schedule.frequency === 'monthly') {
    const dates = (schedule.dates || []).join(', ');
    label = `Monthly on day [${dates}] at ${schedule.time}`;
  }

  const tz = schedule.timezone ? schedule.timezone.split('/').pop()?.replace('_', ' ') : '';

  return (
    <div className="custom-node-flows node-schedule">
      <div className="custom-node-header" style={{ color: '#8b5cf6', display: 'flex', alignItems: 'center', gap: '6px' }}>
        <Calendar size={14} />
        <span>Schedule Time</span>
      </div>
      <div className="custom-node-body" style={{ fontSize: '11px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
        <span style={{ color: '#8b5cf6', fontWeight: 600 }}>{label}</span>
        {tz && <span style={{ color: '#a78bfa', fontSize: '9px' }}>🌐 {tz}</span>}
      </div>
      <Handle type="source" position={Position.Bottom} id="next" />
    </div>
  );
};

const SelectLeadsNodeComponent = ({ data }: any) => {
  const filter = data.leadsFilter || { field: 'status', operator: 'equals', value: 'Initial' };
  return (
    <div className="custom-node-flows node-select_leads">
      <Handle type="target" position={Position.Top} />
      <div className="custom-node-header" style={{ color: '#ec4899', display: 'flex', alignItems: 'center', gap: '6px' }}>
        <Users size={14} />
        <span>Select Leads</span>
      </div>
      <div className="custom-node-body" style={{ fontSize: '11px' }}>
        Filter: <span style={{ color: '#ec4899', fontWeight: 600 }}>{filter.field} {filter.operator.replace('_', ' ')} "{filter.value}"</span>
      </div>
      <Handle type="source" position={Position.Bottom} id="next" />
    </div>
  );
};

const TemplateNodeComponent = ({ data }: any) => {
  return (
    <div className="custom-node-flows node-template">
      <Handle type="target" position={Position.Top} />
      <div className="custom-node-header" style={{ color: '#3b82f6', display: 'flex', alignItems: 'center', gap: '6px' }}>
        <FolderOpen size={14} />
        <span>Send Template</span>
      </div>
      <div className="custom-node-body" style={{ fontSize: '11px' }}>
        Template: <span style={{ color: '#3b82f6', fontWeight: 600 }}>{data.templateName || 'None selected'}</span>
      </div>
      <Handle type="source" position={Position.Bottom} id="next" />
    </div>
  );
};

const AiLlmNodeComponent = ({ data }: any) => {
  return (
    <div className="custom-node-flows node-ai_llm" style={{ borderColor: '#8b5cf6', background: 'rgba(30, 27, 75, 0.95)', border: '1px solid #8b5cf6', borderRadius: '10px', minWidth: '180px' }}>
      <Handle type="target" position={Position.Top} />
      <div className="custom-node-header" style={{ color: '#a78bfa', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, padding: '8px 10px', borderBottom: '1px solid rgba(139, 92, 246, 0.3)' }}>
        <Sparkles size={14} />
        <span>AI / LLM Node</span>
      </div>
      <div className="custom-node-body" style={{ fontSize: '11px', padding: '8px 10px', color: '#e2e8f0' }}>
        <div style={{ fontSize: '10px', color: '#c084fc', marginBottom: '4px', fontWeight: 600 }}>
          Model: {data.model || 'gpt-4o-mini'}
        </div>
        <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '170px', color: '#94a3b8' }}>
          Prompt: <em>{data.userPrompt || data.systemPrompt || 'Not configured'}</em>
        </div>
        {data.saveToVariable && (
          <div style={{ marginTop: '6px', fontSize: '10px', background: 'rgba(139, 92, 246, 0.25)', padding: '2px 6px', borderRadius: '4px', color: '#d8b4fe', width: 'fit-content' }}>
            💾 Save: <strong>{data.saveToVariable}</strong>
          </div>
        )}
      </div>
      <Handle type="source" position={Position.Bottom} id="next" />
    </div>
  );
};

const CatalogNodeComponent = ({ data }: any) => {
  const catalogType = data.catalogType || 'SINGLE';
  let badgeLabel = 'Single Product (SPM)';
  let infoText = 'No product selected';

  if (catalogType === 'SINGLE') {
    badgeLabel = 'Single Product (SPM)';
    if (data.catalogProduct?.name) {
      infoText = `${data.catalogProduct.name} (${data.catalogProduct.price || ''})`;
    }
  } else if (catalogType === 'MULTI') {
    badgeLabel = 'Multi-Product List (MPM)';
    const count = (data.catalogProducts || []).length;
    infoText = count > 0 ? `${count} products in list` : 'No products selected';
  } else if (catalogType === 'CAROUSEL') {
    badgeLabel = 'Product Carousel';
    const count = (data.catalogProducts || []).length;
    infoText = count > 0 ? `${count} cards in carousel` : 'No products selected';
  }

  return (
    <div className="custom-node-flows node-catalog" style={{ borderColor: '#10b981', background: 'rgba(6, 78, 59, 0.95)', border: '1px solid #10b981', borderRadius: '10px', minWidth: '190px' }}>
      <Handle type="target" position={Position.Top} />
      <div className="custom-node-header" style={{ color: '#6ee7b7', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, padding: '8px 10px', borderBottom: '1px solid rgba(16, 185, 129, 0.3)' }}>
        <ShoppingBag size={14} />
        <span>Catalog ({badgeLabel})</span>
      </div>
      <div className="custom-node-body" style={{ fontSize: '11px', padding: '8px 10px', color: '#e2e8f0' }}>
        <div style={{ fontSize: '10px', color: '#a7f3d0', marginBottom: '4px', fontWeight: 600 }}>
          📦 {badgeLabel}
        </div>
        <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '175px', color: '#cbd5e1' }}>
          {infoText}
        </div>
        {data.headerText && (
          <div style={{ marginTop: '4px', fontSize: '10px', color: '#94a3b8' }}>
            Header: "{data.headerText}"
          </div>
        )}
      </div>
      <Handle type="source" position={Position.Bottom} id="next" />
    </div>
  );
};

const ProductSetNodeComponent = ({ data }: any) => {
  const setName = data.productSetName || 'Select Product Set';
  return (
    <div className="custom-node-flows node-product_set" style={{ borderColor: '#059669', background: 'rgba(6, 95, 70, 0.95)', border: '1px solid #059669', borderRadius: '10px', minWidth: '190px' }}>
      <Handle type="target" position={Position.Top} />
      <div className="custom-node-header" style={{ color: '#34d399', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, padding: '8px 10px', borderBottom: '1px solid rgba(5, 150, 105, 0.3)' }}>
        <Layers size={14} />
        <span>Send Product Set</span>
      </div>
      <div className="custom-node-body" style={{ fontSize: '11px', padding: '8px 10px', color: '#e2e8f0' }}>
        <div style={{ fontSize: '10px', color: '#6ee7b7', marginBottom: '4px', fontWeight: 600 }}>
          📦 Set: {setName}
        </div>
        <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '175px', color: '#cbd5e1' }}>
          {data.headerText || 'Collection Items'}
        </div>
      </div>
      <Handle type="source" position={Position.Bottom} id="next" />
    </div>
  );
};

const HttpRequestNodeComponent = ({ data }: any) => {
  const method = (data.httpMethod || 'GET').toUpperCase();
  const methodColor = method === 'GET' ? '#3b82f6' : method === 'POST' ? '#10b981' : method === 'PUT' ? '#f59e0b' : method === 'DELETE' ? '#ef4444' : '#8b5cf6';
  return (
    <div className="custom-node-flows node-http_request" style={{ borderColor: '#3b82f6', background: 'rgba(15, 23, 42, 0.95)', border: '1px solid #3b82f6', borderRadius: '10px', minWidth: '200px' }}>
      <Handle type="target" position={Position.Top} />
      <div className="custom-node-header" style={{ color: '#60a5fa', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, padding: '8px 10px', borderBottom: '1px solid rgba(59, 130, 246, 0.3)' }}>
        <Globe size={14} />
        <span>HTTP Request</span>
      </div>
      <div className="custom-node-body" style={{ fontSize: '11px', padding: '8px 10px', color: '#e2e8f0' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
          <span style={{ fontSize: '9px', fontWeight: 700, padding: '2px 5px', borderRadius: '4px', background: methodColor, color: '#ffffff' }}>
            {method}
          </span>
          <span style={{ fontSize: '10px', color: '#93c5fd', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '140px' }}>
            {data.httpUrl || 'https://...'}
          </span>
        </div>
        {data.saveToVariable && (
          <div style={{ fontSize: '9px', color: '#a78bfa', marginTop: '4px' }}>
            💾 Save to: <strong>{data.saveToVariable}</strong>
          </div>
        )}
      </div>
      <Handle type="source" position={Position.Bottom} id="next" />
    </div>
  );
};

const ExecuteSubflowNodeComponent = ({ data }: any) => {
  const mode = data.subflowExecutionMode || 'sync';
  return (
    <div className="custom-node-flows node-execute_subflow" style={{ borderColor: '#8b5cf6', background: 'rgba(30, 27, 75, 0.95)', border: '1px solid #8b5cf6', borderRadius: '10px', minWidth: '200px' }}>
      <Handle type="target" position={Position.Top} />
      <div className="custom-node-header" style={{ color: '#c084fc', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, padding: '8px 10px', borderBottom: '1px solid rgba(139, 92, 246, 0.3)' }}>
        <RefreshCw size={14} />
        <span>Execute Sub-Workflow</span>
      </div>
      <div className="custom-node-body" style={{ fontSize: '11px', padding: '8px 10px', color: '#e2e8f0' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
          <span style={{ fontSize: '9px', fontWeight: 700, padding: '2px 5px', borderRadius: '4px', background: mode === 'sync' ? '#8b5cf6' : '#d97706', color: '#ffffff' }}>
            {mode.toUpperCase()}
          </span>
          <span style={{ fontSize: '10px', color: '#ddd6fe', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '130px' }}>
            {data.targetWorkflowName || data.targetWorkflowId || 'Select Sub-Workflow'}
          </span>
        </div>
        {data.subflowReturnVariable && (
          <div style={{ fontSize: '9px', color: '#a78bfa', marginTop: '4px' }}>
            💾 Output: <strong>{data.subflowReturnVariable}</strong>
          </div>
        )}
      </div>
      <Handle type="source" position={Position.Bottom} id="next" />
    </div>
  );
};

const SubflowTriggerNodeComponent = () => {
  return (
    <div className="custom-node-flows node-subflow_trigger" style={{ borderColor: '#ec4899', background: 'rgba(88, 28, 135, 0.95)', border: '1px solid #ec4899', borderRadius: '10px', minWidth: '180px' }}>
      <div className="custom-node-header" style={{ color: '#f472b6', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, padding: '8px 10px', borderBottom: '1px solid rgba(236, 72, 153, 0.3)' }}>
        <Play size={14} />
        <span>Sub-Workflow Trigger</span>
      </div>
      <div className="custom-node-body" style={{ fontSize: '10px', padding: '8px 10px', color: '#fbcfe8' }}>
        📥 Receives parent session & variables
      </div>
      <Handle type="source" position={Position.Bottom} id="next" />
    </div>
  );
};

const SubflowReturnNodeComponent = () => {
  return (
    <div className="custom-node-flows node-subflow_return" style={{ borderColor: '#10b981', background: 'rgba(6, 78, 59, 0.95)', border: '1px solid #10b981', borderRadius: '10px', minWidth: '180px' }}>
      <Handle type="target" position={Position.Top} />
      <div className="custom-node-header" style={{ color: '#34d399', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, padding: '8px 10px', borderBottom: '1px solid rgba(16, 185, 129, 0.3)' }}>
        <CheckCircle2 size={14} />
        <span>Sub-Workflow Return</span>
      </div>
      <div className="custom-node-body" style={{ fontSize: '10px', padding: '8px 10px', color: '#a7f3d0' }}>
        📤 Returns result to parent workflow
      </div>
    </div>
  );
};

const SheetsLookupNodeComponent = ({ data }: any) => {
  return (
    <div className="custom-node-flows node-sheets_lookup" style={{ borderColor: '#10b981', background: 'rgba(6, 78, 59, 0.95)', border: '1px solid #10b981', borderRadius: '10px', minWidth: '220px' }}>
      <Handle type="target" position={Position.Top} />
      <div className="custom-node-header" style={{ color: '#34d399', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, padding: '8px 10px', borderBottom: '1px solid rgba(16, 185, 129, 0.3)' }}>
        <Database size={14} />
        <span>Get Row(s) in Sheet</span>
      </div>
      <div className="custom-node-body" style={{ fontSize: '11px', padding: '8px 10px', color: '#e2e8f0' }}>
        <div style={{ fontSize: '10px', color: '#a7f3d0', marginBottom: '4px' }}>
          🔍 <strong>{data.lookupColumn || 'number'}</strong> = {data.lookupValue || '{{wa_phone}}'}
        </div>
        <div style={{ fontSize: '9px', color: '#94a3b8' }}>
          Tab: "{data.sheetName || 'Sheet1'}"
        </div>
        {data.saveToVariable && (
          <div style={{ fontSize: '9px', color: '#a78bfa', marginTop: '4px' }}>
            💾 Save to: <strong>{data.saveToVariable}</strong>
          </div>
        )}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 14px 10px 14px', fontSize: '10px', fontWeight: 700, borderTop: '1px solid rgba(16, 185, 129, 0.2)' }}>
        <div style={{ color: '#4ade80', position: 'relative' }}>
          <span>Found</span>
          <Handle type="source" position={Position.Bottom} id="found" style={{ left: '15px', background: '#22c55e' }} />
        </div>
        <div style={{ color: '#f87171', position: 'relative' }}>
          <span>Not Found</span>
          <Handle type="source" position={Position.Bottom} id="not_found" style={{ right: '22px', background: '#ef4444' }} />
        </div>
      </div>
    </div>
  );
};

const UpdateContactTagNodeComponent = ({ data }: any) => {
  const tagName = data.tagValue || 'Interested';
  const mode = data.tagAction || 'replace';
  return (
    <div
      className="custom-node-flows node-update_contact_tag"
      style={{
        borderColor: '#0d9488',
        background: '#ffffff',
        border: '1px solid #0d9488',
        borderRadius: '10px',
        minWidth: '190px',
        boxShadow: '0 4px 12px rgba(13, 148, 136, 0.1)'
      }}
    >
      <Handle type="target" position={Position.Top} />
      <div
        className="custom-node-header"
        style={{
          color: '#0f766e',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          fontWeight: 600,
          padding: '8px 10px',
          borderBottom: '1px solid rgba(13, 148, 136, 0.2)',
          background: 'rgba(13, 148, 136, 0.06)'
        }}
      >
        <Tag size={14} style={{ color: '#0d9488' }} />
        <span>Change Contact Tag</span>
      </div>
      <div className="custom-node-body" style={{ fontSize: '11px', padding: '10px', color: '#1e293b' }}>
        <div style={{ fontSize: '10px', color: '#64748b', marginBottom: '6px' }}>
          {mode === 'replace' ? '🔄 Replace tag with:' : '➕ Add tag:'}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '3px 8px',
              borderRadius: '6px',
              background: 'rgba(13, 148, 136, 0.12)',
              color: '#0f766e',
              fontWeight: 700,
              fontSize: '11px',
              border: '1px solid rgba(13, 148, 136, 0.3)'
            }}
          >
            🏷️ {tagName}
          </span>
        </div>
      </div>
      <Handle type="source" position={Position.Bottom} id="next" />
    </div>
  );
};

const UpdateCustomFieldNodeComponent = ({ data }: any) => {
  const fieldKey = data.customFieldKey ?? 'label';
  const fieldVal = data.customFieldValue ?? 'new customer';
  const mode = data.customFieldAction || 'replace';
  return (
    <div
      className="custom-node-flows node-update_custom_field"
      style={{
        borderColor: '#6366f1',
        background: '#ffffff',
        border: '1px solid #6366f1',
        borderRadius: '10px',
        minWidth: '200px',
        boxShadow: '0 4px 12px rgba(99, 102, 241, 0.1)'
      }}
    >
      <Handle type="target" position={Position.Top} />
      <div
        className="custom-node-header"
        style={{
          color: '#4338ca',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          fontWeight: 600,
          padding: '8px 10px',
          borderBottom: '1px solid rgba(99, 102, 241, 0.2)',
          background: 'rgba(99, 102, 241, 0.06)'
        }}
      >
        <Bookmark size={14} style={{ color: '#6366f1' }} />
        <span>Set Custom Field</span>
      </div>
      <div className="custom-node-body" style={{ fontSize: '11px', padding: '10px', color: '#1e293b' }}>
        <div style={{ fontSize: '10px', color: '#64748b', marginBottom: '6px' }}>
          {mode === 'replace' ? '🔄 Set / Replace attribute:' : '❓ Set if empty:'}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(99, 102, 241, 0.08)', padding: '3px 8px', borderRadius: '6px', border: '1px solid rgba(99, 102, 241, 0.2)' }}>
            <span style={{ color: '#64748b', fontWeight: 600, fontSize: '10px' }}>Key:</span>
            <span style={{ color: '#4338ca', fontWeight: 700, fontSize: '11px' }}>{fieldKey}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(99, 102, 241, 0.08)', padding: '3px 8px', borderRadius: '6px', border: '1px solid rgba(99, 102, 241, 0.2)' }}>
            <span style={{ color: '#64748b', fontWeight: 600, fontSize: '10px' }}>Value:</span>
            <span style={{ color: '#4338ca', fontWeight: 700, fontSize: '11px' }}>{fieldVal}</span>
          </div>
        </div>
      </div>
      <Handle type="source" position={Position.Bottom} id="next" />
    </div>
  );
};

const NativeFlowNodeComponent = ({ data }: any) => {
  const title = data.flowTitle || data.flowHeaderText || data.flowName || 'Select WhatsApp Form';
  const cta = data.flowCtaText || 'Open Form';
  const waitForSubmit = data.flowWaitForSubmission !== false;

  return (
    <div
      className="custom-node-flows node-native_flow"
      style={{
        borderColor: '#00a884',
        background: '#ffffff',
        border: '1.5px solid #00a884',
        borderRadius: '12px',
        minWidth: '200px',
        boxShadow: '0 4px 14px rgba(0, 168, 132, 0.15)'
      }}
    >
      <Handle type="target" position={Position.Top} />
      <div
        className="custom-node-header"
        style={{
          color: '#065f46',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          fontWeight: 700,
          padding: '8px 10px',
          background: 'rgba(0, 168, 132, 0.1)',
          borderBottom: '1px solid rgba(0, 168, 132, 0.2)',
          borderRadius: '10px 10px 0 0'
        }}
      >
        <span style={{ fontSize: '14px' }}>📋</span>
        <span>WhatsApp Native Form</span>
      </div>
      <div className="custom-node-body" style={{ fontSize: '11px', padding: '10px', color: '#1e293b' }}>
        <div style={{ fontWeight: 700, fontSize: '12.5px', color: '#0f172a', marginBottom: '4px' }}>
          {title}
        </div>
        {data.flowBodyText && (
          <div style={{ color: '#64748b', fontSize: '11px', marginBottom: '8px', overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
            {data.flowBodyText}
          </div>
        )}
        <div style={{
          background: 'rgba(0, 168, 132, 0.08)',
          border: '1px dashed #00a884',
          borderRadius: '6px',
          padding: '4px 8px',
          fontSize: '11px',
          fontWeight: 600,
          color: '#00a884',
          textAlign: 'center',
          marginBottom: '6px'
        }}>
          🔘 Button: {cta}
        </div>
        <div style={{ fontSize: '10px', color: waitForSubmit ? '#d97706' : '#64748b', fontWeight: 600 }}>
          {waitForSubmit ? '⏳ Waits for submission' : '⏩ Continues immediately'}
        </div>
      </div>
      <Handle type="source" position={Position.Bottom} id="next" />
    </div>
  );
};

const nodeTypes = {
  text: TextNodeComponent,
  capture: CaptureNodeComponent,
  button: ButtonNodeComponent,
  action_button: ActionButtonNodeComponent,
  media: MediaNodeComponent,
  condition: ConditionNodeComponent,
  sheets: SheetsNodeComponent,
  sheets_lookup: SheetsLookupNodeComponent,
  list: ListNodeComponent,
  delay: DelayNodeComponent,
  schedule: ScheduleNodeComponent,
  select_leads: SelectLeadsNodeComponent,
  template: TemplateNodeComponent,
  ai_llm: AiLlmNodeComponent,
  catalog: CatalogNodeComponent,
  product_set: ProductSetNodeComponent,
  http_request: HttpRequestNodeComponent,
  execute_subflow: ExecuteSubflowNodeComponent,
  subflow_trigger: SubflowTriggerNodeComponent,
  subflow_return: SubflowReturnNodeComponent,
  update_contact_tag: UpdateContactTagNodeComponent,
  update_custom_field: UpdateCustomFieldNodeComponent,
  native_flow: NativeFlowNodeComponent
};

const ButtonEdge = ({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style = {},
  markerEnd,
  selected,
  data
}: EdgeProps) => {
  const { setEdges } = useReactFlow();

  const modifyLinesEnabled = data?.modifyLinesEnabled === true;

  const controlX: number = typeof data?.controlX === 'number' ? data.controlX : (sourceX + targetX) / 2;
  const controlY: number = typeof data?.controlY === 'number' ? data.controlY : (sourceY + targetY) / 2;

  let edgePath = '';
  let labelX = 0;
  let labelY = 0;

  if (modifyLinesEnabled) {
    edgePath = `M ${sourceX},${sourceY} Q ${controlX},${controlY} ${targetX},${targetY}`;
    labelX = controlX;
    labelY = controlY;
  } else {
    const [path, lx, ly] = getBezierPath({
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
    });
    edgePath = path;
    labelX = lx;
    labelY = ly;
  }

  const onEdgeClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setEdges((eds) => eds.filter((edge) => edge.id !== id));
  };

  const onHandleMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();

    const startX = e.clientX;
    const startY = e.clientY;
    const initialCtrlX: number = controlX;
    const initialCtrlY: number = controlY;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = moveEvent.clientX - startX;
      const deltaY = moveEvent.clientY - startY;

      setEdges((eds) =>
        eds.map((edge) => {
          if (edge.id === id) {
            return {
              ...edge,
              data: {
                ...edge.data,
                controlX: initialCtrlX + deltaX,
                controlY: initialCtrlY + deltaY,
              },
            };
          }
          return edge;
        })
      );
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  return (
    <>
      <BaseEdge path={edgePath} markerEnd={markerEnd} style={style} />
      {modifyLinesEnabled && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all',
              zIndex: 1001,
              cursor: 'grab'
            }}
            className="nodrag nopan"
            onMouseDown={onHandleMouseDown}
          >
            <div
              style={{
                width: '12px',
                height: '12px',
                borderRadius: '50%',
                background: '#a78bfa',
                border: '2px solid white',
                boxShadow: '0 0 8px rgba(167, 139, 250, 0.6)'
              }}
              title="Drag to bend connection line"
            />
          </div>
        </EdgeLabelRenderer>
      )}
      {selected && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, ${modifyLinesEnabled ? '-170%' : '-50%'}) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all',
              zIndex: 1000
            }}
            className="nodrag nopan"
          >
            <div className="edge-tooltip-flows animate-fade-in">
              <span className="edge-tooltip-title">WIRE CONNECTION</span>
              <button className="edge-tooltip-btn" onClick={onEdgeClick}>
                🗑️ Delete Connection
              </button>
            </div>
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
};

const edgeTypes = {
  buttonedge: ButtonEdge
};

export default function WorkflowsPanel() {
  // Navigation & view states
  const [view, setView] = useState<'list' | 'editor' | 'settings'>('list');
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [flowFilter, setFlowFilter] = useState<'all' | 'bot' | 'schedule'>('all');
  const [selectedWorkflow, setSelectedWorkflow] = useState<Workflow | null>(null);
  const [nodeTypeDropdownOpen, setNodeTypeDropdownOpen] = useState(false);

  // Create workflow modal states
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newFlowName, setNewFlowName] = useState('');
  const [newFlowTrigger, setNewFlowTrigger] = useState('hi, start');
  const [newFlowType, setNewFlowType] = useState<'bot' | 'schedule'>('bot');
  const [templates, setTemplates] = useState<any[]>([]);

  // Google sheets settings states
  const [settings, setSettings] = useState<FlowSettings>({
    googleSheetsUrl: '',
    googleSheetsApiKey: '',
    googleSheetsServiceAccountEmail: '',
    googleSheetsServiceAccountPrivateKey: ''
  });

  // Flow canvas states
  const [nodes, setNodes, onNodesChange] = useNodesState<any>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<any>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [flowTriggers, setFlowTriggers] = useState('');
  const [triggerRules, setTriggerRules] = useState<TriggerRule[]>([]);
  const [isTriggerModalOpen, setIsTriggerModalOpen] = useState(false);
  const [modalRules, setModalRules] = useState<TriggerRule[]>([]);
  const [testTriggerInput, setTestTriggerInput] = useState('');
  const [flowName, setFlowName] = useState('');
  const [modifyLinesEnabled, setModifyLinesEnabled] = useState(false);

  // Undo/Redo History States
  const [history, setHistory] = useState<Array<{ nodes: Node[]; edges: Edge[] }>>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const isUndoRedoRef = useRef<boolean>(false);
  const debounceTimeoutRef = useRef<any>(null);

  // Simulator sandbox states
  const [showSimulator, setShowSimulator] = useState(false);
  const [simMessages, setSimMessages] = useState<Array<{ sender: 'bot' | 'user'; text: string; buttons?: any[]; media?: any; listMenu?: { buttonText: string; sections: any[]; edges: Record<string, string> } }>>([]);
  const [simInput, setSimInput] = useState('');
  const [simSession, setSimSession] = useState<{ currentNodeId: string; variables: Record<string, string> } | null>(null);

  // Sheets options loading states
  const [sheetTabs, setSheetTabs] = useState<string[]>([]);
  const [sheetColumns, setSheetColumns] = useState<string[]>([]);
  const [isLoadingTabs, setIsLoadingTabs] = useState(false);
  const [isLoadingColumns, setIsLoadingColumns] = useState(false);
  const [previewSheetData, setPreviewSheetData] = useState<{ headers: string[]; rows: any[]; totalRows: number; sheetName: string } | null>(null);
  const [isPreviewingSheetData, setIsPreviewingSheetData] = useState(false);

  // Catalog products for Catalog Node
  const [syncedProducts, setSyncedProducts] = useState<any[]>([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState(false);

  // Catalog Product Sets for Product Set Node
  const [syncedProductSets, setSyncedProductSets] = useState<any[]>([]);
  const [isLoadingProductSets, setIsLoadingProductSets] = useState(false);

  // WhatsApp Native Forms (Meta Flows)
  const [publishedNativeFlows, setPublishedNativeFlows] = useState<any[]>([]);
  const [isLoadingNativeFlows, setIsLoadingNativeFlows] = useState(false);

  // HTTP Request test state
  const [isTestingHttp, setIsTestingHttp] = useState(false);
  const [httpTestResult, setHttpTestResult] = useState<any | null>(null);

  useEffect(() => {
    const fetchCatalogProducts = async () => {
      try {
        setIsLoadingProducts(true);
        const prods = await workflowApi.getCatalogProducts();
        setSyncedProducts(prods);
      } catch (err) {
        console.error('Error loading catalog products for workflow:', err);
      } finally {
        setIsLoadingProducts(false);
      }
    };

    const fetchProductSets = async () => {
      try {
        setIsLoadingProductSets(true);
        const sets = await workflowApi.getProductSets();
        setSyncedProductSets(sets);
      } catch (err) {
        console.error('Error loading product sets for workflow:', err);
      } finally {
        setIsLoadingProductSets(false);
      }
    };

    const fetchNativeFlows = async () => {
      try {
        setIsLoadingNativeFlows(true);
        const token = localStorage.getItem('token');
        const res = await fetch('/api/flows/native', {
          headers: {
            Authorization: `Bearer ${token}`
          }
        });
        const data = await res.json();
        if (data.success && Array.isArray(data.flows)) {
          const published = data.flows.filter((f: any) => f.status === 'PUBLISHED');
          setPublishedNativeFlows(published);
        }
      } catch (err) {
        console.error('Error loading native flows for workflow canvas:', err);
      } finally {
        setIsLoadingNativeFlows(false);
      }
    };

    fetchCatalogProducts();
    fetchProductSets();
    fetchNativeFlows();
  }, []);

  const handleRunTestHttp = async (nodeData: WorkflowNode) => {
    setIsTestingHttp(true);
    setHttpTestResult(null);
    try {
      const res = await workflowApi.testHttpRequest({
        method: nodeData.httpMethod || 'GET',
        url: nodeData.httpUrl || '',
        authType: nodeData.httpAuthType || 'none',
        authUsername: nodeData.httpAuthUsername,
        authPassword: nodeData.httpAuthPassword,
        authToken: nodeData.httpAuthToken,
        customHeaderName: nodeData.httpCustomHeaderName,
        customHeaderValue: nodeData.httpCustomHeaderValue,
        sendQueryParams: nodeData.httpSendQueryParams,
        queryParams: nodeData.httpQueryParams || [],
        sendHeaders: nodeData.httpSendHeaders,
        headers: nodeData.httpHeaders || [],
        sendBody: nodeData.httpSendBody,
        contentType: nodeData.httpContentType || 'JSON',
        specifyBody: nodeData.httpSpecifyBody || 'JSON',
        bodyJson: nodeData.httpBodyJson,
        bodyFields: nodeData.httpBodyFields || []
      });
      setHttpTestResult(res);
      showToast('HTTP Request executed successfully!', 'success');
    } catch (err: any) {
      setHttpTestResult({ success: false, error: err.message });
      showToast(err.message || 'HTTP Request execution failed', 'error');
    } finally {
      setIsTestingHttp(false);
    }
  };

  // Alerts
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const [reactFlowInstance, setReactFlowInstance] = useState<ReactFlowInstance | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleExportCurrentWorkflow = () => {
    if (!selectedWorkflow) return;
    const backendNodes: Record<string, WorkflowNode> = {};
    nodes.forEach((node) => {
      const nodeData = node.data as WorkflowNode;
      backendNodes[node.id] = {
        ...nodeData,
        id: node.id,
        type: node.type as any,
        x: Math.round(node.position.x),
        y: Math.round(node.position.y)
      };
    });
    edges.forEach((edge) => {
      const sourceNode = backendNodes[edge.source];
      if (!sourceNode) return;
      if (sourceNode.type === 'button' || sourceNode.type === 'list') {
        if (edge.sourceHandle) {
          sourceNode.edges = sourceNode.edges || {};
          sourceNode.edges[edge.sourceHandle] = edge.target;
        }
      } else if (sourceNode.type === 'condition') {
        if (edge.sourceHandle === 'true' || edge.sourceHandle === 'false') {
          sourceNode.edges = sourceNode.edges || {};
          sourceNode.edges[edge.sourceHandle] = edge.target;
        }
      } else {
        sourceNode.next = edge.target;
      }
    });

    const exportState = {
      ...selectedWorkflow,
      name: flowName,
      trigger: flowTriggers,
      triggerRules: triggerRules,
      nodes: backendNodes
    };
    exportWhatsAppWorkflowAsJson(exportState);
    showToast(`Exported "${flowName}" as JSON file`, 'success');
  };

  const handleImportWorkflowFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    try {
      const parsedData = await validateAndReadWorkflowJson(file);
      const wf = parsedData.workflow;

      const name = wf.name ? `${wf.name} (Imported)` : 'Imported Workflow';
      const trigger = wf.trigger ? `${wf.trigger}_imp` : `import_${Date.now().toString().slice(-6)}`;
      const type = (wf.type === 'schedule' ? 'schedule' : 'bot') as 'bot' | 'schedule';

      const createdWf = await workflowApi.createWorkflow(name, trigger, type);
      if (wf.nodes && Object.keys(wf.nodes).length > 0) {
        await workflowApi.updateWorkflow(createdWf._id, {
          nodes: wf.nodes,
          triggerRules: wf.triggerRules || []
        });
        createdWf.nodes = wf.nodes;
        createdWf.triggerRules = wf.triggerRules || [];
      } else if (wf.triggerRules && wf.triggerRules.length > 0) {
        await workflowApi.updateWorkflow(createdWf._id, { triggerRules: wf.triggerRules });
        createdWf.triggerRules = wf.triggerRules;
      }

      showToast(`Workflow "${createdWf.name}" imported successfully!`, 'success');
      await loadWorkflows();
      openFlowEditor(createdWf);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  // Auto-clear Toast
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ message, type });
  };

  // Template Media Header Upload States & Handlers
  const [isUploadingTemplateMedia, setIsUploadingTemplateMedia] = useState(false);
  const [templateMediaProgress, setTemplateMediaProgress] = useState(0);
  const [templateMediaError, setTemplateMediaError] = useState<string | null>(null);
  const [templateRemoteUrlInput, setTemplateRemoteUrlInput] = useState('');
  const [isImportingRemoteUrl, setIsImportingRemoteUrl] = useState(false);
  const templateFileInputRef = useRef<HTMLInputElement>(null);

  const handleTemplateMediaFileUpload = async (file: File, headerType: string) => {
    if (!file) return;
    setIsUploadingTemplateMedia(true);
    setTemplateMediaError(null);
    setTemplateMediaProgress(15);

    const timer = setInterval(() => {
      setTemplateMediaProgress((p) => {
        if (p >= 85) {
          clearInterval(timer);
          return 85;
        }
        return p + 20;
      });
    }, 350);

    try {
      const res = await workflowApi.uploadWorkflowMedia(file);
      clearInterval(timer);
      setTemplateMediaProgress(100);

      setTimeout(() => {
        setIsUploadingTemplateMedia(false);
        setTemplateMediaProgress(0);
      }, 500);

      updateSelectedNodeData({
        headerParam: res.fileUrl,
        mediaUrl: res.fileUrl,
        headerFileName: res.fileName,
        mediaType: headerType.toLowerCase() as any
      });
      showToast(`${headerType} header uploaded and saved permanently!`, 'success');
    } catch (err: any) {
      clearInterval(timer);
      setIsUploadingTemplateMedia(false);
      setTemplateMediaProgress(0);
      setTemplateMediaError(err.message || 'Failed to upload media file');
      showToast(err.message || 'Upload failed', 'error');
    }
  };

  const handleTemplateRemoteUrlImport = async (headerType: string) => {
    const rawUrl = templateRemoteUrlInput.trim();
    if (!rawUrl || !rawUrl.startsWith('http')) {
      setTemplateMediaError('Please enter a valid HTTP/HTTPS URL');
      return;
    }
    setIsImportingRemoteUrl(true);
    setTemplateMediaError(null);
    setTemplateMediaProgress(20);

    const timer = setInterval(() => {
      setTemplateMediaProgress((p) => {
        if (p >= 85) {
          clearInterval(timer);
          return 85;
        }
        return p + 20;
      });
    }, 400);

    try {
      const res = await workflowApi.importWorkflowMediaUrl(rawUrl);
      clearInterval(timer);
      setTemplateMediaProgress(100);

      setTimeout(() => {
        setIsImportingRemoteUrl(false);
        setTemplateMediaProgress(0);
        setTemplateRemoteUrlInput('');
      }, 500);

      updateSelectedNodeData({
        headerParam: res.fileUrl,
        mediaUrl: res.fileUrl,
        headerFileName: res.fileName,
        mediaType: headerType.toLowerCase() as any
      });
      showToast(`${headerType} header saved to server and linked!`, 'success');
    } catch (err: any) {
      clearInterval(timer);
      setIsImportingRemoteUrl(false);
      setTemplateMediaProgress(0);
      setTemplateMediaError(err.message || 'Failed to download and store media from URL');
      showToast(err.message || 'Import failed', 'error');
    }
  };

  const checkDuplicateTriggers = (inputTriggers: string, currentWorkflowId?: string) => {
    if (!inputTriggers) return false;

    // If editing a workflow and the trigger hasn't changed from original, skip duplicate check
    if (currentWorkflowId && selectedWorkflow && selectedWorkflow._id === currentWorkflowId) {
      if (inputTriggers.trim() === selectedWorkflow.trigger?.trim()) {
        return false;
      }
    }

    const inputList = inputTriggers.split(',').map(t => t.trim().toLowerCase()).filter(t => t.length > 0);
    if (inputList.length === 0) return false;

    const hasSelfDuplicate = inputList.some((item, index) => inputList.indexOf(item) !== index);
    if (hasSelfDuplicate) return true;

    for (const wf of workflows) {
      if (currentWorkflowId && wf._id === currentWorkflowId) continue;
      if (wf.type === 'schedule') continue;

      const existingList = (wf.trigger || '').split(',').map(t => t.trim().toLowerCase()).filter(t => t.length > 0);
      for (const item of inputList) {
        if (existingList.includes(item)) {
          return true;
        }
      }
    }

    return false;
  };

  const handleUndo = useCallback(() => {
    if (historyIndex <= 0) return;
    if (debounceTimeoutRef.current) {
      clearTimeout(debounceTimeoutRef.current);
    }
    const prevIndex = historyIndex - 1;
    const targetState = history[prevIndex];
    if (targetState) {
      isUndoRedoRef.current = true;
      setNodes(JSON.parse(JSON.stringify(targetState.nodes)));
      setEdges(JSON.parse(JSON.stringify(targetState.edges)));
      setHistoryIndex(prevIndex);

      const exists = targetState.nodes.some((n) => n.id === selectedNodeId);
      if (!exists) {
        setSelectedNodeId(null);
      }
      showToast('Undo action', 'success');
    }
  }, [history, historyIndex, selectedNodeId, setNodes, setEdges]);

  const handleRedo = useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    if (debounceTimeoutRef.current) {
      clearTimeout(debounceTimeoutRef.current);
    }
    const nextIndex = historyIndex + 1;
    const targetState = history[nextIndex];
    if (targetState) {
      isUndoRedoRef.current = true;
      setNodes(JSON.parse(JSON.stringify(targetState.nodes)));
      setEdges(JSON.parse(JSON.stringify(targetState.edges)));
      setHistoryIndex(nextIndex);

      const exists = targetState.nodes.some((n) => n.id === selectedNodeId);
      if (!exists) {
        setSelectedNodeId(null);
      }
      showToast('Redo action', 'success');
    }
  }, [history, historyIndex, selectedNodeId, setNodes, setEdges]);

  // Record changes reactively with debouncing
  useEffect(() => {
    if (isUndoRedoRef.current) {
      isUndoRedoRef.current = false;
      return;
    }

    if (nodes.length === 0) return;

    if (debounceTimeoutRef.current) {
      clearTimeout(debounceTimeoutRef.current);
    }

    debounceTimeoutRef.current = setTimeout(() => {
      setHistory((prev) => {
        const nextHistory = prev.slice(0, historyIndex + 1);
        const snapshot = {
          nodes: JSON.parse(JSON.stringify(nodes)),
          edges: JSON.parse(JSON.stringify(edges))
        };

        if (nextHistory.length > 0) {
          const last = nextHistory[nextHistory.length - 1];
          if (
            JSON.stringify(last.nodes) === JSON.stringify(snapshot.nodes) &&
            JSON.stringify(last.edges) === JSON.stringify(snapshot.edges)
          ) {
            return prev;
          }
        }

        setHistoryIndex(nextHistory.length);
        return [...nextHistory, snapshot];
      });
    }, 400);

    return () => {
      if (debounceTimeoutRef.current) {
        clearTimeout(debounceTimeoutRef.current);
      }
    };
  }, [nodes, edges]);

  // Keyboard shortcut listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (view !== 'editor') return;

      const isCtrl = e.ctrlKey || e.metaKey;
      if (!isCtrl) return;

      const key = e.key.toLowerCase();
      if (key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if (key === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [view, handleUndo, handleRedo]);

  // Sync modifyLinesEnabled state to all edges' data
  useEffect(() => {
    setEdges((eds) =>
      eds.map((edge) => ({
        ...edge,
        data: {
          ...edge.data,
          modifyLinesEnabled: modifyLinesEnabled
        }
      }))
    );
  }, [modifyLinesEnabled, setEdges]);

  // Load dashboard workflows
  const loadWorkflows = async () => {
    try {
      const list = await workflowApi.getWorkflows();
      setWorkflows(list);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  // Load flows settings
  const loadSettings = async () => {
    try {
      const data = await workflowApi.getSettings();
      setSettings(data);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const loadTemplates = async () => {
    try {
      const authTok = localStorage.getItem('token') || '';
      const endpoint = `${(import.meta.env.VITE_APP_URL || 'http://localhost:5000/api').replace(/\/+$/, '')}/templates`;
      const data = await fetchJsonWithCache(
        `templates:${endpoint}:${authTok}`,
        async () => {
          const res = await fetch(endpoint, {
            headers: { 'Authorization': `Bearer ${authTok}` }
          });
          return res.ok ? await res.json() : null;
        },
        60_000
      );
      if (data) {
        setTemplates(data);
      }
    } catch (err) {
      console.error('Failed to load templates:', err);
    }
  };

  useEffect(() => {
    loadWorkflows();
    loadSettings();
    loadTemplates();
  }, []);

  // Handle Save settings
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await workflowApi.saveSettings(settings);
      showToast('Settings saved successfully!', 'success');
      setView('list');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  // Handle Create workflow
  const handleCreateWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFlowName.trim()) return;
    if (newFlowType === 'bot' && checkDuplicateTriggers(newFlowTrigger)) {
      showToast('Trigger keywords must be unique to support multiple workflows.', 'error');
      return;
    }
    try {
      const newWf = await workflowApi.createWorkflow(newFlowName, newFlowTrigger, newFlowType);
      showToast('Workflow created!', 'success');
      setShowCreateModal(false);
      setNewFlowName('');
      setNewFlowTrigger('hi, start');
      setNewFlowType('bot');
      loadWorkflows();
      openFlowEditor(newWf);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  // Toggle active workflow
  const handleToggleActive = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await workflowApi.toggleWorkflowActive(id);
      showToast('Workflow active status updated', 'success');
      loadWorkflows();
    } catch (err: any) {
      showToast(err.message, 'error');
      loadWorkflows();
    }
  };

  // Delete workflow
  const handleDeleteFlow = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm('Are you sure you want to delete this workflow?')) return;
    try {
      await workflowApi.deleteWorkflow(id);
      showToast('Workflow deleted', 'success');
      loadWorkflows();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  // -------------------------------------------------------------
  // 2. FLOW CONVERTERS: RE-MAP REACT FLOW TO DB FORMAT
  // -------------------------------------------------------------

  const openFlowEditor = (wf: Workflow) => {
    setSelectedWorkflow(wf);
    setFlowName(wf.name);
    setFlowTriggers(wf.trigger || 'hi');
    if (wf.triggerRules && Array.isArray(wf.triggerRules) && wf.triggerRules.length > 0) {
      setTriggerRules(wf.triggerRules);
    } else {
      const defaultRules: TriggerRule[] = (wf.trigger || 'hi')
        .split(',')
        .map(t => t.trim())
        .filter(t => t.length > 0)
        .map(t => ({
          operator: t.includes('{') ? 'pattern' : 'exact',
          value: t,
          caseSensitive: false
        }));
      setTriggerRules(defaultRules.length > 0 ? defaultRules : [{ operator: 'exact', value: 'hi', caseSensitive: false }]);
    }
    setSelectedNodeId(null);
    setShowSimulator(false);
    setSimSession(null);

    // Convert wf.nodes (Map) to React Flow Nodes & Edges
    const rfNodes: Node[] = [];
    const rfEdges: Edge[] = [];

    Object.keys(wf.nodes || {}).forEach((nodeId) => {
      const node = wf.nodes[nodeId];
      // Node position details
      const x = node.x ?? (nodeId === 'start' ? 100 : 350);
      const y = node.y ?? (nodeId === 'start' ? 150 : 150);

      rfNodes.push({
        id: nodeId,
        type: node.type,
        position: { x, y },
        data: { ...node }
      });

      // Construct Edges
      if (node.type === 'button') {
        if (node.edges) {
          Object.keys(node.edges).forEach((btnId) => {
            const targetId = node.edges?.[btnId];
            if (targetId && wf.nodes[targetId]) {
              rfEdges.push({
                id: `edge-${nodeId}-${btnId}-${targetId}`,
                source: nodeId,
                target: targetId,
                sourceHandle: btnId,
                type: 'buttonedge',
                markerEnd: { type: MarkerType.ArrowClosed, color: '#a78bfa' }
              });
            }
          });
        }
      } else if (node.type === 'list') {
        if (node.sections) {
          node.sections.forEach((sec) => {
            (sec.rows || []).forEach((row) => {
              const targetId = node.edges?.[row.id];
              if (targetId && wf.nodes[targetId]) {
                rfEdges.push({
                  id: `edge-${nodeId}-${row.id}-${targetId}`,
                  source: nodeId,
                  target: targetId,
                  sourceHandle: row.id,
                  type: 'buttonedge',
                  markerEnd: { type: MarkerType.ArrowClosed, color: '#10b981' }
                });
              }
            });
          });
        }
      } else if (node.type === 'condition') {
        if (node.edges) {
          ['true', 'false'].forEach((branch) => {
            const targetId = node.edges?.[branch];
            if (targetId && wf.nodes[targetId]) {
              rfEdges.push({
                id: `edge-${nodeId}-${branch}-${targetId}`,
                source: nodeId,
                target: targetId,
                sourceHandle: branch,
                type: 'buttonedge',
                markerEnd: { type: MarkerType.ArrowClosed, color: branch === 'true' ? '#10b981' : '#ef4444' }
              });
            }
          });
        }
      } else if (node.type === 'sheets_lookup') {
        if (node.edges) {
          ['found', 'not_found'].forEach((branch) => {
            const targetId = node.edges?.[branch];
            if (targetId && wf.nodes[targetId]) {
              rfEdges.push({
                id: `edge-${nodeId}-${branch}-${targetId}`,
                source: nodeId,
                target: targetId,
                sourceHandle: branch,
                type: 'buttonedge',
                markerEnd: { type: MarkerType.ArrowClosed, color: branch === 'found' ? '#10b981' : '#ef4444' }
              });
            }
          });
        }
      } else {
        // text, sheets, media
        if (node.next) {
          const targets = Array.isArray(node.next) ? node.next : [node.next];
          targets.forEach((targetId, idx) => {
            if (targetId && wf.nodes[targetId]) {
              rfEdges.push({
                id: `edge-${nodeId}-next-${targetId}-${idx}`,
                source: nodeId,
                target: targetId,
                sourceHandle: 'next',
                type: 'buttonedge',
                markerEnd: { type: MarkerType.ArrowClosed, color: '#3b82f6' }
              });
            }
          });
        }
      }
    });

    setHistory([]);
    setHistoryIndex(-1);
    isUndoRedoRef.current = false;
    setNodes(rfNodes);
    setEdges(rfEdges);
    setView('editor');
  };

  const openTriggerModal = () => {
    let initial = triggerRules;
    if (!initial || initial.length === 0) {
      const fallbackText = flowTriggers.trim() || 'hi';
      initial = fallbackText
        .split(',')
        .map(t => t.trim())
        .filter(t => t.length > 0)
        .map(t => ({
          operator: (t.includes('{') ? 'pattern' : 'exact') as TriggerRule['operator'],
          value: t,
          caseSensitive: false
        }));
    }
    setModalRules(
      initial.length > 0
        ? JSON.parse(JSON.stringify(initial))
        : [{ operator: 'exact', value: 'hi', caseSensitive: false }]
    );
    setTestTriggerInput('');
    setIsTriggerModalOpen(true);
  };

  const handleAddTriggerRule = () => {
    setModalRules(prev => [...prev, { operator: 'exact', value: '', caseSensitive: false }]);
  };

  const handleUpdateTriggerRule = (index: number, updates: Partial<TriggerRule>) => {
    setModalRules(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], ...updates };
      return copy;
    });
  };

  const handleDeleteTriggerRule = (index: number) => {
    setModalRules(prev => prev.filter((_, i) => i !== index));
  };

  const handleApplyTriggerRules = () => {
    const valid = modalRules.filter(r => r.value && r.value.trim().length > 0);
    const finalRules: TriggerRule[] = valid.length > 0
      ? valid
      : [{ operator: 'exact', value: 'hi', caseSensitive: false }];
    setTriggerRules(finalRules);
    setFlowTriggers(finalRules.map(r => r.value.trim()).join(', '));
    setIsTriggerModalOpen(false);
    showToast('Trigger rules applied! Save visual changes to persist.', 'success');
  };

  const handleSaveWorkflow = async () => {
    if (!selectedWorkflow) return;
    if (selectedWorkflow.type !== 'schedule' && checkDuplicateTriggers(flowTriggers, selectedWorkflow._id)) {
      showToast('Trigger keywords must be unique to support multiple workflows.', 'error');
      return;
    }
    try {
      const backendNodes: Record<string, WorkflowNode> = {};

      // 1. Rebuild basic node map
      nodes.forEach((node) => {
        const nodeData = node.data as WorkflowNode;
        backendNodes[node.id] = {
          ...nodeData,
          id: node.id,
          type: node.type as any,
          x: Math.round(node.position.x),
          y: Math.round(node.position.y)
        };

        // Reset target pointers
        if (node.type === 'button' || node.type === 'list') {
          backendNodes[node.id].edges = {};
        } else if (node.type === 'condition') {
          backendNodes[node.id].edges = { true: '', false: '' };
        } else if (node.type === 'sheets_lookup') {
          backendNodes[node.id].edges = { found: '', not_found: '' };
        } else {
          backendNodes[node.id].next = '';
        }

        // Ensure schedule node has timezone and auto-reactivates if future time is set
        if (node.type === 'schedule' && backendNodes[node.id].schedule) {
          const sch = backendNodes[node.id].schedule!;
          if (!sch.timezone) {
            sch.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
          }
          if (sch.frequency === 'once' && sch.onceDate && sch.time) {
            const targetMs = new Date(`${sch.onceDate}T${sch.time}:00`).getTime();
            if (targetMs > Date.now()) {
              sch.isExecuted = false;
              sch.status = 'SCHEDULED';
            }
          }
        }
      });

      // 2. Map target transitions from visual edges
      edges.forEach((edge) => {
        const sourceNode = backendNodes[edge.source];
        if (!sourceNode) return;

        if (sourceNode.type === 'button' || sourceNode.type === 'list') {
          if (edge.sourceHandle) {
            sourceNode.edges = sourceNode.edges || {};
            sourceNode.edges[edge.sourceHandle] = edge.target;
          }
        } else if (sourceNode.type === 'condition' || sourceNode.type === 'sheets_lookup') {
          if (edge.sourceHandle) {
            sourceNode.edges = sourceNode.edges || {};
            sourceNode.edges[edge.sourceHandle] = edge.target;
          }
        } else {
          sourceNode.next = edge.target;
        }
      });

      // Save to server
      await workflowApi.updateWorkflow(selectedWorkflow._id, {
        name: flowName,
        trigger: flowTriggers,
        triggerRules: triggerRules,
        nodes: backendNodes
      });

      showToast('Workflow saved successfully!', 'success');
      loadWorkflows();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  // Drag and Drop Node Templates
  const onDragStart = (event: React.DragEvent, nodeType: string) => {
    event.dataTransfer.setData('application/reactflow', nodeType);
    event.dataTransfer.effectAllowed = 'move';
  };

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();

      if (!reactFlowInstance) return;

      const type = event.dataTransfer.getData('application/reactflow');
      if (!type) return;

      const position = reactFlowInstance.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY
      });

      const nodeId = `${type}_${Math.random().toString(36).substr(2, 9)}`;

      const defaultNodeData: WorkflowNode = {
        id: nodeId,
        type: type as any,
        x: Math.round(position.x),
        y: Math.round(position.y)
      };

      if (type === 'text') {
        defaultNodeData.text = 'Hello! Welcome to our store.';
      } else if (type === 'capture') {
        defaultNodeData.text = 'Please share your details with us.';
        defaultNodeData.inputVariable = 'user_input';
        defaultNodeData.inputType = 'text';
        defaultNodeData.required = true;
      } else if (type === 'button') {
        defaultNodeData.text = 'Please choose an option below:';
        defaultNodeData.buttons = [
          { id: `btn_${Math.random().toString(36).substr(2, 5)}`, title: 'Option 1' }
        ];
      } else if (type === 'action_button') {
        defaultNodeData.headerText = 'Special Offer';
        defaultNodeData.text = 'Click any button below to proceed:';
        defaultNodeData.footerText = 'Tap to respond';
        defaultNodeData.actionButtons = [
          { id: `btn_${Math.random().toString(36).substr(2, 5)}`, type: 'url', label: 'Visit Website', url: 'https://example.com' },
          { id: `btn_${Math.random().toString(36).substr(2, 5)}`, type: 'call', label: 'Call Support', phoneNumber: '+1234567890' },
          { id: `btn_${Math.random().toString(36).substr(2, 5)}`, type: 'copy_code', label: 'Copy Code', copyCode: 'DISCOUNT50' }
        ];
      } else if (type === 'media') {
        defaultNodeData.mediaType = 'image';
        defaultNodeData.mediaUrl = '';
      } else if (type === 'ai_llm') {
        defaultNodeData.model = 'gpt-4o-mini';
        defaultNodeData.systemPrompt = 'You are an intelligent customer support assistant.';
        defaultNodeData.userPrompt = 'Customer question: {{last_message}}';
        defaultNodeData.saveToVariable = 'ai_response';
        defaultNodeData.temperature = 0.7;
        defaultNodeData.maxTokens = 500;
      } else if (type === 'condition') {
        defaultNodeData.conditionType = 'custom_field';
        defaultNodeData.customFieldKey = 'label';
        defaultNodeData.operator = 'equals';
        defaultNodeData.value = 'new customer';
        defaultNodeData.variable = 'user_choice';
      } else if (type === 'sheets') {
        defaultNodeData.googleSheets = {
          spreadsheetId: '',
          sheetName: '',
          mappings: {}
        };
      } else if (type === 'sheets_lookup') {
        defaultNodeData.spreadsheetId = '';
        defaultNodeData.sheetName = 'Sheet1';
        defaultNodeData.lookupColumn = 'number';
        defaultNodeData.lookupValue = '{{wa_phone}}';
        defaultNodeData.saveToVariable = 'sheet_row';
        defaultNodeData.edges = { found: '', not_found: '' };
      } else if (type === 'list') {
        defaultNodeData.text = 'Please select an option from the menu:';
        defaultNodeData.buttonText = 'Select Option';
        defaultNodeData.sections = [
          {
            id: `sec_${Math.random().toString(36).substr(2, 5)}`,
            title: 'Options',
            rows: [
              { id: `row_${Math.random().toString(36).substr(2, 5)}`, title: 'Option 1', description: 'Description 1' }
            ]
          }
        ];
      } else if (type === 'delay') {
        defaultNodeData.duration = 3;
      } else if (type === 'schedule') {
        const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
        defaultNodeData.schedule = {
          frequency: 'once',
          time: '09:00',
          timezone: userTimezone,
          days: [1, 2, 3, 4, 5],
          dates: [1],
          onceDate: new Date().toLocaleDateString('en-CA'),
          isExecuted: false,
          status: 'SCHEDULED'
        };
      } else if (type === 'select_leads') {
        defaultNodeData.leadsFilter = {
          field: 'status',
          operator: 'equals',
          value: 'Initial'
        };
      } else if (type === 'template') {
        defaultNodeData.templateId = '';
        defaultNodeData.templateName = '';
        defaultNodeData.templateParams = {};
        defaultNodeData.headerParam = '';
      } else if (type === 'catalog') {
        defaultNodeData.catalogType = 'SINGLE';
        defaultNodeData.headerText = 'Our Featured Products';
        defaultNodeData.text = 'Check out our products below:';
        defaultNodeData.footerText = 'Tap View for more details';
        defaultNodeData.catalogSectionTitle = 'Featured Items';
        defaultNodeData.catalogProducts = [];
      } else if (type === 'product_set') {
        defaultNodeData.productSetId = '';
        defaultNodeData.productSetName = '';
        defaultNodeData.headerText = 'Featured Product Collection';
        defaultNodeData.text = 'Check out our curated product collection below:';
        defaultNodeData.footerText = 'Tap View Collection';
        defaultNodeData.sectionTitle = 'Collection Items';
      } else if (type === 'http_request') {
        defaultNodeData.httpMethod = 'POST';
        defaultNodeData.httpUrl = 'https://example.com/api';
        defaultNodeData.httpAuthType = 'none';
        defaultNodeData.httpSendQueryParams = false;
        defaultNodeData.httpQueryParams = [];
        defaultNodeData.httpSendHeaders = false;
        defaultNodeData.httpHeaders = [];
        defaultNodeData.httpSendBody = true;
        defaultNodeData.httpContentType = 'JSON';
        defaultNodeData.httpSpecifyBody = 'JSON';
        defaultNodeData.httpBodyJson = '{\n  "phone": "{{wa_phone}}",\n  "name": "{{wa_name}}"\n}';
        defaultNodeData.httpBodyFields = [];
        defaultNodeData.saveToVariable = 'http_response';
      } else if (type === 'execute_subflow') {
        defaultNodeData.targetWorkflowId = '';
        defaultNodeData.subflowExecutionMode = 'sync';
        defaultNodeData.subflowInputVariables = {};
        defaultNodeData.subflowReturnVariable = 'subflow_result';
      } else if (type === 'subflow_trigger') {
        defaultNodeData.text = 'Sub-Workflow Trigger';
      } else if (type === 'subflow_return') {
        defaultNodeData.subflowOutputPayload = '{{subflow_result}}';
      } else if (type === 'update_contact_tag') {
        defaultNodeData.tagValue = 'Interested';
        defaultNodeData.tagAction = 'replace';
      } else if (type === 'update_custom_field') {
        defaultNodeData.customFieldKey = 'label';
        defaultNodeData.customFieldValue = 'new customer';
        defaultNodeData.customFieldAction = 'replace';
      } else if (type === 'native_flow') {
        const firstFlow = publishedNativeFlows.length > 0 ? publishedNativeFlows[0] : null;
        defaultNodeData.flowId = firstFlow ? firstFlow._id : '';
        defaultNodeData.metaFlowId = firstFlow ? (firstFlow.metaFlowId || '') : '';
        defaultNodeData.flowName = firstFlow ? firstFlow.name : 'WhatsApp Native Form';
        defaultNodeData.flowTitle = firstFlow ? (firstFlow.headerText || firstFlow.title || firstFlow.name) : 'Basic Information';
        defaultNodeData.flowHeaderText = firstFlow ? (firstFlow.headerText || firstFlow.title || firstFlow.name) : 'Basic Information';
        defaultNodeData.flowBodyText = firstFlow ? (firstFlow.bodyText || 'Please fill out the form below to proceed.') : 'Please fill out the form below to proceed.';
        defaultNodeData.flowCtaText = firstFlow ? (firstFlow.ctaText || 'Open Form') : 'Open Form';
        defaultNodeData.flowFooterText = firstFlow ? (firstFlow.footerText || '') : '';
        defaultNodeData.flowWaitForSubmission = true;
      }

      const newNode: Node = {
        id: nodeId,
        type,
        position,
        data: defaultNodeData as any
      };

      setNodes((nds) => nds.concat(newNode));
      setSelectedNodeId(nodeId);
    },
    [reactFlowInstance, setNodes]
  );

  const onConnect = useCallback(
    (params: Connection) => {
      setEdges((eds) => {
        const nextEdges = addEdge(
          {
            ...params,
            type: 'buttonedge',
            data: {
              modifyLinesEnabled: modifyLinesEnabled
            },
            markerEnd: {
              type: MarkerType.ArrowClosed,
              color: params.sourceHandle === 'true' ? '#10b981' : params.sourceHandle === 'false' ? '#ef4444' : '#a78bfa'
            }
          },
          eds
        );
        return nextEdges;
      });
    },
    [setEdges, nodes, modifyLinesEnabled]
  );

  const onNodeClick = (_: any, node: Node) => {
    setSelectedNodeId(node.id);
  };

  const deleteSelectedNode = () => {
    if (!selectedNodeId) return;
    const isScheduleStart = selectedWorkflow?.type === 'schedule' && selectedNodeId === 'schedule_start';

    if (isScheduleStart) {
      showToast('Cannot delete schedule trigger node!', 'error');
      return;
    }
    setNodes((nds) => nds.filter((n) => n.id !== selectedNodeId));
    setEdges((eds) => eds.filter((e) => e.source !== selectedNodeId && e.target !== selectedNodeId));
    setSelectedNodeId(null);
    showToast('Node deleted from canvas');
  };

  const duplicateSelectedNode = () => {
    if (!selectedNodeId) return;
    const activeNode = nodes.find((n) => n.id === selectedNodeId);
    if (!activeNode) return;

    const isBotStart = selectedWorkflow?.type !== 'schedule' && activeNode.id === 'start';
    const isScheduleStart = selectedWorkflow?.type === 'schedule' && activeNode.id === 'schedule_start';

    if (isBotStart || isScheduleStart) {
      showToast('Cannot duplicate start node!', 'error');
      return;
    }

    const newType = activeNode.type;
    const newId = `${newType}_${Math.random().toString(36).substr(2, 9)}`;

    const originalData = activeNode.data as WorkflowNode;
    const duplicatedData: WorkflowNode = JSON.parse(JSON.stringify(originalData));
    duplicatedData.id = newId;

    const newPosition = {
      x: activeNode.position.x + 40,
      y: activeNode.position.y + 40
    };

    if (duplicatedData.buttons && duplicatedData.buttons.length > 0) {
      duplicatedData.buttons = duplicatedData.buttons.map(btn => ({
        id: `btn_${Math.random().toString(36).substr(2, 5)}`,
        title: btn.title
      }));
    }
    if (duplicatedData.sections && duplicatedData.sections.length > 0) {
      duplicatedData.sections = duplicatedData.sections.map(sec => ({
        id: `sec_${Math.random().toString(36).substr(2, 5)}`,
        title: sec.title,
        rows: (sec.rows || []).map(row => ({
          id: `row_${Math.random().toString(36).substr(2, 5)}`,
          title: row.title,
          description: row.description
        }))
      }));
    }

    if (duplicatedData.edges) {
      duplicatedData.edges = {};
    }
    if (duplicatedData.next) {
      duplicatedData.next = '';
    }

    const newNode: Node = {
      id: newId,
      type: newType,
      position: newPosition,
      data: duplicatedData as any
    };

    setNodes((nds) => nds.concat(newNode));
    setSelectedNodeId(newId);
    showToast('Node duplicated successfully!', 'success');
  };

  // Node Property Editors helper updates
  const updateSelectedNodeData = (updatedFields: Partial<WorkflowNode>) => {
    if (!selectedNodeId) return;
    setNodes((nds) =>
      nds.map((node) => {
        if (node.id === selectedNodeId) {
          return {
            ...node,
            data: {
              ...node.data,
              ...updatedFields
            }
          };
        }
        return node;
      })
    );
  };

  const handleStartNodeTypeChange = (newType: string) => {
    // 1. Update edges (remove outgoing connections from start node since handles changed)
    setEdges((eds) => eds.filter((edge) => edge.source !== 'start'));

    // 2. Prepare new data properties
    const currentData = getSelectedNodeData();
    let newData: any = {
      id: 'start',
      type: newType,
      text: currentData?.text || 'Welcome to your workflow!'
    };

    if (newType === 'button') {
      newData.buttons = [
        { id: `btn_${Math.random().toString(36).substr(2, 5)}`, title: 'Option 1' }
      ];
      newData.edges = {};
    } else {
      newData.next = '';
    }

    // 3. Update nodes list in React Flow state
    setNodes((nds) =>
      nds.map((node) => {
        if (node.id === 'start') {
          return {
            ...node,
            type: newType,
            data: newData
          };
        }
        return node;
      })
    );
  };

  const getSelectedNodeData = (): WorkflowNode | null => {
    if (!selectedNodeId) return null;
    const node = nodes.find((n) => n.id === selectedNodeId);
    return node ? (node.data as WorkflowNode) : null;
  };

  const getAvailableVariables = (): string[] => {
    const varsSet = new Set<string>([
      'wa_name',
      'wa_phone',
      'run_id',
      'workflow_name',
      'flow_started_at',
      'flow_completed_at',
      'last_user_message',
      'conversation_transcript',
      'all_variables'
    ]);
    nodes.forEach((node) => {
      const data = node.data as WorkflowNode;
      if (data && data.saveToVariable) {
        const cleaned = data.saveToVariable.replace(/[{}]/g, '').trim();
        if (cleaned) {
          varsSet.add(cleaned);
        }
      }
      if (data && data.inputVariable) {
        const cleaned = data.inputVariable.replace(/[{}]/g, '').trim();
        if (cleaned) varsSet.add(cleaned);
      }
    });
    // Add variables extracted from triggerRules
    triggerRules.forEach((rule) => {
      if (rule.value) {
        const matches = [...rule.value.matchAll(/\{([a-zA-Z0-9_]+)\}/g)];
        for (const m of matches) {
          if (m[1]) varsSet.add(m[1].trim());
        }
      }
    });
    return Array.from(varsSet);
  };

  // -------------------------------------------------------------
  // 3. GOOGLE SHEETS OPTIONS DYNAMIC FETCHING
  // -------------------------------------------------------------

  const handleFetchSheets = async (spreadsheetIdInput: string) => {
    let spreadsheetId = spreadsheetIdInput.trim();
    const sheetsMatch = spreadsheetId.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    if (sheetsMatch && sheetsMatch[1]) {
      spreadsheetId = sheetsMatch[1];
    }

    if (!spreadsheetId) {
      showToast('Enter a valid Spreadsheet ID first', 'error');
      return;
    }
    setIsLoadingTabs(true);
    try {
      const res = await workflowApi.getSpreadsheetMeta(spreadsheetId);
      setSheetTabs(res.sheets || []);
      showToast('Tabs fetched successfully!', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setIsLoadingTabs(false);
    }
  };

  const handleFetchColumns = async (spreadsheetIdInput: string, sheetName: string) => {
    let spreadsheetId = spreadsheetIdInput.trim();
    const sheetsMatch = spreadsheetId.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    if (sheetsMatch && sheetsMatch[1]) {
      spreadsheetId = sheetsMatch[1];
    }

    if (!spreadsheetId || !sheetName.trim()) return;
    setIsLoadingColumns(true);
    try {
      const res = await workflowApi.getSpreadsheetColumns(spreadsheetId, sheetName);
      setSheetColumns(res.columns || []);
      showToast('Column headers loaded!', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setIsLoadingColumns(false);
    }
  };

  const handleFetchSheetData = async (spreadsheetIdInput: string, sheetName: string) => {
    let spreadsheetId = spreadsheetIdInput.trim();
    const sheetsMatch = spreadsheetId.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    if (sheetsMatch && sheetsMatch[1]) {
      spreadsheetId = sheetsMatch[1];
    }

    if (!spreadsheetId || !sheetName.trim()) {
      showToast('Enter a valid Spreadsheet ID and Sheet Tab Name first', 'error');
      return;
    }
    setIsPreviewingSheetData(true);
    try {
      const res = await workflowApi.getSpreadsheetData(spreadsheetId, sheetName);
      setPreviewSheetData({
        headers: res.headers || [],
        rows: res.rows || [],
        totalRows: res.totalRows || 0,
        sheetName: sheetName
      });
      showToast(`Loaded ${res.rows?.length || 0} rows from ${sheetName}`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to fetch sheet data', 'error');
    } finally {
      setIsPreviewingSheetData(false);
    }
  };

  // -------------------------------------------------------------
  // 4. CLIENT SIDE WORKFLOW SANDBOX SIMULATOR
  // -------------------------------------------------------------

  const openSimSandbox = () => {
    setSimMessages([
      { sender: 'bot', text: `💬 WhatsApp Flow Simulator Active.\nType one of the triggers: "${flowTriggers}" to start testing.` }
    ]);
    setSimSession(null);
    setShowSimulator(true);
  };

  const handleSimSendMessage = (text: string) => {
    if (!text.trim()) return;

    // Add user message bubble
    setSimMessages((prev) => [...prev, { sender: 'user', text }]);
    setSimInput('');

    // Rebuild visual nodes configuration on the fly for simulator execution
    const nodesConfig: Record<string, WorkflowNode> = {};
    nodes.forEach((n) => {
      const nd = n.data as WorkflowNode;
      nodesConfig[n.id] = {
        ...nd,
        id: n.id,
        type: n.type as any
      };

      // Clear transitions
      if (n.type === 'button') nodesConfig[n.id].edges = {};
      else if (n.type === 'condition') nodesConfig[n.id].edges = { true: '', false: '' };
      else nodesConfig[n.id].next = '';
    });

    edges.forEach((edge) => {
      const source = nodesConfig[edge.source];
      if (source) {
        if (source.type === 'button' && edge.sourceHandle) {
          source.edges = source.edges || {};
          source.edges[edge.sourceHandle] = edge.target;
        } else if (source.type === 'condition') {
          if (edge.sourceHandle === 'true' || edge.sourceHandle === 'false') {
            source.edges = source.edges || {};
            source.edges[edge.sourceHandle] = edge.target;
          }
        } else {
          source.next = edge.target;
        }
      }
    });

    // Check Trigger using dynamic trigger rules
    const rulesToEvaluate: TriggerRule[] = triggerRules.length > 0
      ? triggerRules
      : flowTriggers.split(',').map((t) => ({
          operator: t.includes('{') ? 'pattern' : 'exact',
          value: t.trim(),
          caseSensitive: false
        }));

    const triggerMatch = evaluateMultipleTriggerRules(rulesToEvaluate, text);

    if (triggerMatch.matched) {
      const scheduleNode = nodes.find((n) => n.type === 'schedule');
      const startId = scheduleNode ? scheduleNode.id : 'start';
      const initSession = {
        currentNodeId: startId,
        variables: {
          name: 'Simulator Client',
          phone: '1234567890',
          ...triggerMatch.variables
        }
      };
      setSimSession(initSession);
      const varInfo = Object.keys(triggerMatch.variables).length > 0
        ? ` (Captured: ${JSON.stringify(triggerMatch.variables)})`
        : '';
      setSimMessages((prev) => [
        ...prev,
        { sender: 'bot', text: `✨ Trigger matched${varInfo}! Starting flow.` }
      ]);
      setTimeout(() => {
        executeSimNode(startId, initSession, nodesConfig);
      }, 500);
      return;
    }

    if (!simSession) {
      setTimeout(() => {
        setSimMessages((prev) => [...prev, { sender: 'bot', text: `ℹ️ No active flow session exists. Type trigger keyword: "${flowTriggers}" to start.` }]);
      }, 400);
      return;
    }

    // Advance session
    const currentNode = nodesConfig[simSession.currentNodeId];
    if (!currentNode) {
      setSimSession(null);
      return;
    }

    if (currentNode.type === 'button' || currentNode.type === 'list') {
      // Ignore text input when buttons/list are expected
      return;
    }

    if (currentNode.type === 'capture') {
      const variableName = currentNode.inputVariable || 'user_input';
      const normalizedText = text.trim();
      const isInvalid = currentNode.required !== false && !normalizedText;
      if (isInvalid) {
        setSimMessages((prev) => [...prev, { sender: 'bot', text: 'Please provide a response so we can continue.' }]);
        return;
      }
      const updatedVars = { ...simSession.variables, [variableName]: normalizedText };
      const nextTargetId = currentNode.next;
      if (nextTargetId && nodesConfig[nextTargetId]) {
        const nextSession = { currentNodeId: nextTargetId, variables: updatedVars };
        setSimSession(nextSession);
        setTimeout(() => executeSimNode(nextTargetId, nextSession, nodesConfig), 500);
      } else {
        setSimSession(null);
        setSimMessages((prev) => [...prev, { sender: 'bot', text: '🏁 Input captured. Flow ended.' }]);
      }
      return;
    }

    if (currentNode.type === 'text') {
      const nextTargets = currentNode.next;
      const updatedVars = { ...simSession.variables };
      if (currentNode.saveToVariable) {
        updatedVars[currentNode.saveToVariable] = text;
      }

      if (nextTargets && nodesConfig[nextTargets]) {
        const nextSession = { currentNodeId: nextTargets, variables: updatedVars };
        setSimSession(nextSession);
        setTimeout(() => {
          executeSimNode(nextTargets, nextSession, nodesConfig);
        }, 500);
      } else {
        setSimSession(null);
        setTimeout(() => {
          setSimMessages((prev) => [...prev, { sender: 'bot', text: '🏁 Flow reached terminal block. Session ended.' }]);
        }, 500);
      }
    }
  };

  const handleSimButtonClick = (btnId: string, btnTitle: string) => {
    // Add User response
    setSimMessages((prev) => [...prev, { sender: 'user', text: btnTitle }]);

    if (!simSession) return;

    // Compile node layout
    const nodesConfig: Record<string, WorkflowNode> = {};
    nodes.forEach((n) => {
      nodesConfig[n.id] = { ...(n.data as WorkflowNode), id: n.id, type: n.type as any };
    });
    edges.forEach((edge) => {
      const source = nodesConfig[edge.source];
      if (source) {
        if ((source.type === 'button' || source.type === 'action_button') && edge.sourceHandle) {
          source.edges = source.edges || {};
          source.edges[edge.sourceHandle] = edge.target;
        } else if (source.type === 'condition') {
          if (edge.sourceHandle === 'true' || edge.sourceHandle === 'false') {
            source.edges = source.edges || {};
            source.edges[edge.sourceHandle] = edge.target;
          }
        } else {
          source.next = edge.target;
        }
      }
    });

    const currentNode = nodesConfig[simSession.currentNodeId];
    if (!currentNode || (currentNode.type !== 'button' && currentNode.type !== 'action_button' && currentNode.type !== 'list')) return;

    const nextNodeId = currentNode.edges?.[btnId];
    if (nextNodeId && nodesConfig[nextNodeId]) {
      const updatedVars = { ...simSession.variables };
      if (currentNode.saveToVariable) {
        updatedVars[currentNode.saveToVariable] = btnTitle;
      }

      const nextSession = { currentNodeId: nextNodeId, variables: updatedVars };
      setSimSession(nextSession);
      setTimeout(() => {
        executeSimNode(nextNodeId, nextSession, nodesConfig);
      }, 500);
    } else {
      setSimSession(null);
      setTimeout(() => {
        setSimMessages((prev) => [...prev, { sender: 'bot', text: '🏁 Flow ended (No connection from button).' }]);
      }, 500);
    }
  };

  const handleSimListRowClick = (rowId: string, rowTitle: string) => {
    setSimMessages((prev) => [...prev, { sender: 'user', text: rowTitle }]);

    if (!simSession) return;

    const nodesConfig: Record<string, WorkflowNode> = {};
    nodes.forEach((n) => {
      nodesConfig[n.id] = { ...(n.data as WorkflowNode), id: n.id, type: n.type as any };
    });
    edges.forEach((edge) => {
      const source = nodesConfig[edge.source];
      if (source) {
        if ((source.type === 'button' || source.type === 'list') && edge.sourceHandle) {
          source.edges = source.edges || {};
          source.edges[edge.sourceHandle] = edge.target;
        } else if (source.type === 'condition') {
          if (edge.sourceHandle === 'true' || edge.sourceHandle === 'false') {
            source.edges = source.edges || {};
            source.edges[edge.sourceHandle] = edge.target;
          }
        } else {
          source.next = edge.target;
        }
      }
    });

    const currentNode = nodesConfig[simSession.currentNodeId];
    if (!currentNode || currentNode.type !== 'list') return;

    const nextNodeId = currentNode.edges?.[rowId];
    const updatedVars = { ...simSession.variables };
    if (currentNode.saveToVariable) {
      updatedVars[currentNode.saveToVariable] = rowTitle;
    }

    if (nextNodeId && nodesConfig[nextNodeId]) {
      const nextSession = { currentNodeId: nextNodeId, variables: updatedVars };
      setSimSession(nextSession);
      setTimeout(() => executeSimNode(nextNodeId, nextSession, nodesConfig), 500);
    } else {
      setSimSession(null);
      setTimeout(() => {
        setSimMessages((prev) => [...prev, { sender: 'bot', text: '🏁 Flow ended (No connection from selected option).' }]);
      }, 500);
    }
  };

  const executeSimNode = (nodeId: string, currentSession: typeof simSession, nodesConfig: Record<string, WorkflowNode>) => {
    const node = nodesConfig[nodeId];
    if (!node || !currentSession) return;

    const variables = currentSession.variables;

    // Handle Schedule Node simulator
    if (node.type === 'schedule') {
      const sch = node.schedule || { frequency: 'daily', time: '09:00' };
      const simText = sch.frequency === 'relative'
        ? `⏱️ [Relative Schedule: triggering ${sch.relativeAmount || 2} ${sch.relativeUnit || 'hours'} after ${sch.relativeEvent === 'campaign_sent' ? 'campaign message' : 'last outgoing message'}]`
        : `📅 [Scheduler Triggered: running ${sch.frequency} schedule at ${sch.time}]`;
      setSimMessages((prev) => [
        ...prev,
        { sender: 'bot', text: simText }
      ]);
      const nextTargetId = node.next;
      if (nextTargetId && nodesConfig[nextTargetId]) {
        const nextSession = { ...currentSession, currentNodeId: nextTargetId };
        setSimSession(nextSession);
        setTimeout(() => executeSimNode(nextTargetId, nextSession, nodesConfig), 800);
      } else {
        setSimSession(null);
        setTimeout(() => {
          setSimMessages((prev) => [...prev, { sender: 'bot', text: '🏁 Flow completed successfully.' }]);
        }, 800);
      }
      return;
    }

    // Handle Select Leads Node simulator
    if (node.type === 'select_leads') {
      const filter = node.leadsFilter || { field: 'status', operator: 'equals', value: 'Initial' };
      setSimMessages((prev) => [
        ...prev,
        { sender: 'bot', text: `👥 [Select Leads Filter: matching contacts where "${filter.field}" ${filter.operator.replace('_', ' ')} "${filter.value}"]` }
      ]);
      const nextTargetId = node.next;
      if (nextTargetId && nodesConfig[nextTargetId]) {
        const nextSession = { ...currentSession, currentNodeId: nextTargetId };
        setSimSession(nextSession);
        setTimeout(() => executeSimNode(nextTargetId, nextSession, nodesConfig), 800);
      } else {
        setSimSession(null);
        setTimeout(() => {
          setSimMessages((prev) => [...prev, { sender: 'bot', text: '🏁 Flow completed successfully.' }]);
        }, 800);
      }
      return;
    }

    // Handle Template Node simulator
    if (node.type === 'template') {
      const templateName = node.templateName || 'None selected';
      const mappedParamsObj = node.templateParams || {};
      const bodyParams = Object.entries(mappedParamsObj).map(([key, param]) => {
        const cleanedParam = (param || '').replace(/[{}]/g, '').trim();
        const resolvedVal = variables[cleanedParam] !== undefined ? variables[cleanedParam] : '';
        return `${key}: "${resolvedVal}"`;
      });

      setSimMessages((prev) => [
        ...prev,
        { sender: 'bot', text: `📄 [Template Fired: ${templateName} with params: {${bodyParams.join(', ')}}]` }
      ]);
      const nextTargetId = node.next;
      if (nextTargetId && nodesConfig[nextTargetId]) {
        const nextSession = { ...currentSession, currentNodeId: nextTargetId };
        setSimSession(nextSession);
        setTimeout(() => executeSimNode(nextTargetId, nextSession, nodesConfig), 800);
      } else {
        setSimSession(null);
        setTimeout(() => {
          setSimMessages((prev) => [...prev, { sender: 'bot', text: '🏁 Flow completed successfully.' }]);
        }, 800);
      }
      return;
    }

    // Handle Catalog Node simulator
    if (node.type === 'catalog') {
      const catalogType = node.catalogType || 'SINGLE';
      let msg = '';
      if (catalogType === 'SINGLE') {
        const prod = node.catalogProduct;
        msg = `🛍️ [Catalog SPM Message: ${node.headerText || 'Product'}]\nProduct: ${prod?.name || 'Item'} (${prod?.price ? '₹' + prod.price : ''})\n${node.text || ''}`;
      } else if (catalogType === 'MULTI') {
        const prods = node.catalogProducts || [];
        msg = `🛍️ [Catalog MPM List: ${node.headerText || 'Products'}]\nSection: ${node.catalogSectionTitle || 'Items'} (${prods.length} products)\n${node.text || ''}`;
      } else if (catalogType === 'CAROUSEL') {
        const prods = node.catalogProducts || [];
        msg = `🛍️ [Catalog Carousel: ${node.headerText || 'Carousel'}]\nCards: ${prods.length} items\n${node.text || ''}`;
      }

      setSimMessages((prev) => [
        ...prev,
        { sender: 'bot', text: msg }
      ]);
      const nextTargetId = node.next;
      if (nextTargetId && nodesConfig[nextTargetId]) {
        const nextSession = { ...currentSession, currentNodeId: nextTargetId };
        setSimSession(nextSession);
        setTimeout(() => executeSimNode(nextTargetId, nextSession, nodesConfig), 800);
      } else {
        setSimSession(null);
        setTimeout(() => {
          setSimMessages((prev) => [...prev, { sender: 'bot', text: '🏁 Flow completed successfully.' }]);
        }, 800);
      }
      return;
    }

    // Handle Condition evaluation
    if (node.type === 'condition') {
      const condType = node.conditionType || (node.customFieldKey ? 'custom_field' : (node.variable ? 'variable' : 'custom_field'));
      const operator = node.operator || 'equals';
      const compareVal = (node.value || '').toLowerCase().trim();

      let actualVal = '';
      if (condType === 'custom_field') {
        const fieldKey = (node.customFieldKey || 'label').trim();
        const customAttrs = variables.customAttributes as unknown as Record<string, any> | undefined;
        let foundVal = variables[fieldKey] !== undefined ? variables[fieldKey] : customAttrs?.[fieldKey];
        if (foundVal === undefined && customAttrs) {
          const matchKey = Object.keys(customAttrs).find(k => k.trim().toLowerCase() === fieldKey.toLowerCase());
          if (matchKey) foundVal = customAttrs[matchKey];
        }
        if (foundVal === undefined) {
          const matchKey = Object.keys(variables).find(k => k.trim().toLowerCase() === fieldKey.toLowerCase());
          if (matchKey) foundVal = variables[matchKey];
        }
        actualVal = (foundVal !== undefined && foundVal !== null ? foundVal : '').toString().toLowerCase().trim();
      } else if (condType === 'contact_tag') {
        actualVal = (variables.tags || variables.tag || '').toString().toLowerCase().trim();
      } else {
        const varName = (node.variable || '').trim();
        let foundVal = variables[varName];
        if (foundVal === undefined) {
          const matchKey = Object.keys(variables).find(k => k.trim().toLowerCase() === varName.toLowerCase());
          if (matchKey) foundVal = variables[matchKey];
        }
        actualVal = (foundVal !== undefined && foundVal !== null ? foundVal : '').toString().toLowerCase().trim();
      }

      let result = false;
      if (operator === 'equals') result = actualVal === compareVal;
      else if (operator === 'not_equals') result = actualVal !== compareVal;
      else if (operator === 'contains') result = actualVal.includes(compareVal);
      else if (operator === 'not_contains') result = !actualVal.includes(compareVal);
      else if (operator === 'starts_with') result = actualVal.startsWith(compareVal);
      else if (operator === 'is_empty') result = !actualVal || actualVal.length === 0;
      else if (operator === 'is_not_empty') result = Boolean(actualVal && actualVal.length > 0);

      const branch = result ? 'true' : 'false';
      const nextTargetId = node.edges?.[branch];

      setSimMessages((prev) => [
        ...prev,
        {
          sender: 'bot',
          text: `🔀 Simulator Logic: [${condType}] "${actualVal}" ${operator} "${compareVal}" → Evaluated to ${branch.toUpperCase()}.`
        }
      ]);

      if (nextTargetId && nodesConfig[nextTargetId]) {
        const nextSession = { ...currentSession, currentNodeId: nextTargetId };
        setSimSession(nextSession);
        setTimeout(() => executeSimNode(nextTargetId, nextSession, nodesConfig), 800);
      } else {
        setSimSession(null);
        setTimeout(() => {
          setSimMessages((prev) => [...prev, { sender: 'bot', text: '🏁 Flow ended at terminal condition.' }]);
        }, 800);
      }
      return;
    }

    // Handle Delay Node simulator
    if (node.type === 'delay') {
      const duration = node.duration || 3;
      setSimMessages((prev) => [
        ...prev,
        { sender: 'bot', text: `⏳ [Delaying for ${duration}s... typing indicator simulation]` }
      ]);

      const nextTargetId = node.next;
      if (nextTargetId && nodesConfig[nextTargetId]) {
        const nextSession = { ...currentSession, currentNodeId: nextTargetId };
        setSimSession(nextSession);
        setTimeout(() => executeSimNode(nextTargetId, nextSession, nodesConfig), duration * 1000);
      } else {
        setSimSession(null);
        setTimeout(() => {
          setSimMessages((prev) => [...prev, { sender: 'bot', text: '🏁 Flow completed successfully.' }]);
        }, duration * 1000);
      }
      return;
    }

    // Handle Sheets write simulator
    if (node.type === 'sheets') {
      const valuesStr = Object.keys(node.googleSheets?.mappings || {})
        .map((k) => `${k}: "${variables[node.googleSheets!.mappings[k]] || ''}"`)
        .join(', ');

      setSimMessages((prev) => [
        ...prev,
        { sender: 'bot', text: `📊 Simulated Google Sheets entry logged to sheet: "${node.googleSheets?.sheetName || 'default'}". Fields: { ${valuesStr} }.` }
      ]);

      const nextTargetId = node.next;
      if (nextTargetId && nodesConfig[nextTargetId]) {
        const nextSession = { ...currentSession, currentNodeId: nextTargetId };
        setSimSession(nextSession);
        setTimeout(() => executeSimNode(nextTargetId, nextSession, nodesConfig), 800);
      } else {
        setSimSession(null);
        setTimeout(() => {
          setSimMessages((prev) => [...prev, { sender: 'bot', text: '🏁 Flow completed successfully.' }]);
        }, 800);
      }
      return;
    }

    // Handle List Menu simulator
    if (node.type === 'list') {
      let text = node.text || 'Please select an option:';
      Object.keys(variables).forEach((varName) => {
        const val = variables[varName] || '';
        text = text.replace(new RegExp(`{${varName}}`, 'g'), val);
      });

      setSimMessages((prev) => [
        ...prev,
        {
          sender: 'bot',
          text,
          listMenu: {
            buttonText: node.buttonText || 'Select Option',
            sections: node.sections || [],
            edges: node.edges || {}
          }
        }
      ]);
      // Waiting for user to pick a row – session stays, no auto transition
      return;
    }

    // Interpolate message variables
    let text = node.text || '';
    Object.keys(variables).forEach((varName) => {
      const val = variables[varName] || '';
      const regex = new RegExp(`{${varName}}`, 'g');
      text = text.replace(regex, val);
    });

    if (node.type === 'capture') {
      setSimMessages((prev) => [...prev, { sender: 'bot', text }]);
      return;
    }

    if (node.type === 'button') {
      setSimMessages((prev) => [
        ...prev,
        { sender: 'bot', text, buttons: node.buttons || [] }
      ]);
    } else if (node.type === 'action_button') {
      const actionBtns = node.actionButtons || [];
      const buttonTitles = actionBtns.map(b => `${b.type === 'url' ? '🌐' : b.type === 'wa_call' ? '📲' : b.type === 'call' ? '📞' : b.type === 'copy_code' ? '📋' : '💬'} ${b.label}`);
      let fullText = `${node.headerText ? node.headerText + '\n' : ''}${text}`;
      if (node.footerText) fullText += `\n_${node.footerText}_`;
      fullText += `\nButtons: [${buttonTitles.join(', ')}]`;

      const quickReplies = actionBtns
        .filter(b => b.type === 'quick_reply')
        .map(b => ({ id: b.id, title: b.label }));

      setSimMessages((prev) => [
        ...prev,
        { sender: 'bot', text: fullText, buttons: quickReplies.length > 0 ? quickReplies : undefined }
      ]);

      if (quickReplies.length === 0) {
        const nextTargetId = node.next;
        if (nextTargetId && nodesConfig[nextTargetId]) {
          const nextSession = { ...currentSession, currentNodeId: nextTargetId };
          setSimSession(nextSession);
          setTimeout(() => executeSimNode(nextTargetId, nextSession, nodesConfig), 800);
        }
      }
    } else if (node.type === 'media') {
      let caption = node.caption || '';
      Object.keys(variables).forEach((varName) => {
        const val = variables[varName] || '';
        const regex = new RegExp(`{${varName}}`, 'g');
        caption = caption.replace(regex, val);
      });
      setSimMessages((prev) => [
        ...prev,
        {
          sender: 'bot',
          text: `[📁 Attachment (${node.mediaType})]\nURL: ${node.mediaUrl || 'No file url'}`,
          media: { type: node.mediaType, caption }
        }
      ]);

      // Auto transition
      const nextTargetId = node.next;
      if (nextTargetId && nodesConfig[nextTargetId]) {
        const nextSession = { ...currentSession, currentNodeId: nextTargetId };
        setSimSession(nextSession);
        setTimeout(() => executeSimNode(nextTargetId, nextSession, nodesConfig), 800);
      }
    } else if (node.type === 'update_contact_tag') {
      const tag = node.tagValue || 'Interested';
      const mode = node.tagAction || 'replace';
      setSimMessages((prev) => [
        ...prev,
        {
          sender: 'bot',
          text: `🏷️ [Contact Tag Updated]: Tags ${mode === 'replace' ? 'replaced with' : 'added'}: "${tag}"`
        }
      ]);

      const nextTargetId = node.next;
      if (nextTargetId && nodesConfig[nextTargetId]) {
        const nextSession = { ...currentSession, currentNodeId: nextTargetId };
        setSimSession(nextSession);
        setTimeout(() => executeSimNode(nextTargetId, nextSession, nodesConfig), 800);
      }
    } else if (node.type === 'update_custom_field') {
      const key = node.customFieldKey || 'label';
      const val = node.customFieldValue || 'new customer';
      const mode = node.customFieldAction || 'replace';
      setSimMessages((prev) => [
        ...prev,
        {
          sender: 'bot',
          text: `🔖 [Custom Field]: ${mode === 'replace' ? 'Set/Replaced' : 'Set (if empty)'} "${key}" = "${val}" on contact.`
        }
      ]);

      const nextTargetId = node.next;
      if (nextTargetId && nodesConfig[nextTargetId]) {
        const nextVars = {
          ...variables,
          [key]: val,
          customAttributes: {
            ...((variables as any)?.customAttributes || {}),
            [key]: val
          }
        };
        const nextSession = { ...currentSession, variables: nextVars, currentNodeId: nextTargetId };
        setSimSession(nextSession);
        setTimeout(() => executeSimNode(nextTargetId, nextSession, nodesConfig), 800);
      }
    } else if (node.type === 'native_flow') {
      const formTitle = node.flowTitle || node.flowHeaderText || node.flowName || 'WhatsApp Form';
      const cta = node.flowCtaText || 'Open Form';
      const body = node.flowBodyText || 'Please fill out the form below to proceed.';
      setSimMessages((prev) => [
        ...prev,
        {
          sender: 'bot',
          text: `📋 [${formTitle}]\n${body}\n🔘 [${cta}]`
        }
      ]);

      if (node.flowWaitForSubmission === false) {
        const nextTargetId = node.next;
        if (nextTargetId && nodesConfig[nextTargetId]) {
          const nextSession = { ...currentSession, currentNodeId: nextTargetId };
          setSimSession(nextSession);
          setTimeout(() => executeSimNode(nextTargetId, nextSession, nodesConfig), 800);
        }
      }
    } else {
      // Standard Text Node
      setSimMessages((prev) => [...prev, { sender: 'bot', text }]);

      const nextTargetId = node.next;
      if (nextTargetId && nodesConfig[nextTargetId]) {
        // Auto transition if autoTransition is enabled, or no saveToVariable defined
        const nextNode = nodesConfig[nextTargetId];
        const targetIsInteractive = nextNode && ['button', 'condition', 'sheets'].includes(nextNode.type);
        const shouldAutoTransition = node.autoTransition || !node.saveToVariable || targetIsInteractive;

        if (shouldAutoTransition) {
          const nextSession = { ...currentSession, currentNodeId: nextTargetId };
          setSimSession(nextSession);
          setTimeout(() => executeSimNode(nextTargetId, nextSession, nodesConfig), 800);
        }
      }
    }
  };

  // -------------------------------------------------------------
  // 5. RENDER LOGIC
  // -------------------------------------------------------------

  const activeNodeData = getSelectedNodeData();

  return (
    <div className="flows-container animate-fade-in">
      {/* Toast Alert */}
      {toast && (
        <div style={{
          position: 'fixed',
          bottom: '24px',
          right: '24px',
          padding: '12px 20px',
          borderRadius: '8px',
          zIndex: 9999,
          background: toast.type === 'success' ? 'rgba(16, 185, 129, 0.9)' : toast.type === 'error' ? 'rgba(239, 68, 68, 0.9)' : 'rgba(59, 130, 246, 0.9)',
          color: 'white',
          fontWeight: 600,
          boxShadow: '0 4px 12px rgba(0,0,0,0.25)',
          display: 'flex',
          alignItems: 'center',
          gap: '8px'
        }}>
          <CheckCircle2 size={16} />
          <span>{toast.message}</span>
        </div>
      )}

      {/* VIEW A: FLOWS DASHBOARD / LIST */}
      {(view === 'list' || view === 'settings') && (
        <div className="flows-panel-content">
          {/* Header */}
          <input
            type="file"
            ref={fileInputRef}
            accept=".json"
            onChange={handleImportWorkflowFile}
            style={{ display: 'none' }}
          />
          <div className="flows-header">
            <div className="flows-title">
              <h1>WhatsApp Flows</h1>
              <p>Configure automated multi-tenant conversational chatbots and sheet triggers.</p>
            </div>
            <div className="flows-header-actions">
              <button
                className="btn-secondary-flows"
                onClick={() => fileInputRef.current?.click()}
                style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'rgba(59, 130, 246, 0.08)', border: '1px solid rgba(59, 130, 246, 0.3)', color: '#2563eb', fontWeight: 600 }}
              >
                <Upload size={15} /> Import Workflow
              </button>
              <button className="btn-secondary-flows" onClick={() => setView('settings')}>
                ⚙️ Flows Settings
              </button>
              <button className="btn-primary-flows" onClick={() => { setNewFlowType('bot'); setShowCreateModal(true); }}>
                <Plus size={16} /> Chatbot Flow
              </button>
              <button className="btn-primary-flows" style={{ background: 'linear-gradient(135deg, #7c3aed 0%, #6d28d9 100%)', boxShadow: '0 4px 12px rgba(124, 58, 237, 0.2)' }} onClick={() => { setNewFlowType('schedule'); setShowCreateModal(true); }}>
                <Plus size={16} /> Schedule Flow
              </button>
            </div>
          </div>

          {/* Stats Bar */}
          <div className="stats-grid-flows">
            <div className="stat-card-flows glass-panel-flows">
              <div className="stat-icon-flows">🔀</div>
              <div className="stat-details-flows">
                <h3>Total Flows</h3>
                <p>{workflows.length}</p>
              </div>
            </div>
            <div className="stat-card-flows glass-panel-flows">
              <div className="stat-icon-flows">🟢</div>
              <div className="stat-details-flows">
                <h3>Active Bot Flow</h3>
                <p>{workflows.find(w => w.isActive && w.type !== 'schedule')?.name || 'None'}</p>
              </div>
            </div>
            <div className="stat-card-flows glass-panel-flows">
              <div className="stat-icon-flows">⚡</div>
              <div className="stat-details-flows">
                <h3>CRM Unified Hook</h3>
                <p>Status: Active</p>
              </div>
            </div>
          </div>

          {/* Filter Tabs */}
          <div className="flows-filter-tabs">
            <button
              onClick={() => setFlowFilter('all')}
              className={`flow-filter-btn ${flowFilter === 'all' ? 'active-all' : ''}`}
            >
              📂 All ({workflows.length})
            </button>
            <button
              onClick={() => setFlowFilter('bot')}
              className={`flow-filter-btn ${flowFilter === 'bot' ? 'active-bot' : ''}`}
            >
              🤖 Chatbot ({workflows.filter(w => w.type !== 'schedule').length})
            </button>
            <button
              onClick={() => setFlowFilter('schedule')}
              className={`flow-filter-btn ${flowFilter === 'schedule' ? 'active-schedule' : ''}`}
            >
              📅 Schedule ({workflows.filter(w => w.type === 'schedule').length})
            </button>
          </div>

          {/* List Card Grid */}
          <div className="workflows-grid-flows">
            {workflows.length === 0 ? (
              <div className="glass-panel-flows" style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '60px', color: '#64748b' }}>
                <FolderOpen size={48} style={{ marginBottom: '16px', color: '#8b5cf6', opacity: 0.7 }} />
                <h3 style={{ color: '#1e293b', fontWeight: 700 }}>No flows designed yet</h3>
                <p style={{ fontSize: '13px', marginTop: '6px', color: '#64748b' }}>Click the "Create Workflow" button above to design your first conversational chatbot.</p>
              </div>
            ) : workflows.filter(wf => flowFilter === 'all' || wf.type === flowFilter).length === 0 ? (
              <div className="glass-panel-flows" style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '60px', color: '#64748b' }}>
                <FolderOpen size={48} style={{ marginBottom: '16px', color: '#8b5cf6', opacity: 0.7 }} />
                <h3 style={{ color: '#1e293b', fontWeight: 700 }}>No workflows match the selected filter</h3>
                <p style={{ fontSize: '13px', marginTop: '6px', color: '#64748b' }}>Try switching filters or create a new workflow of this type.</p>
              </div>
            ) : (
              workflows
                .filter(wf => flowFilter === 'all' || wf.type === flowFilter)
                .map((wf) => (
                  <div
                    key={wf._id}
                    className={`workflow-card-flows glass-panel-flows ${wf.type === 'schedule' ? 'schedule-type' : 'bot-type'} ${wf.isActive ? 'active-flow' : ''}`}
                    onClick={() => openFlowEditor(wf)}
                    style={{ cursor: 'pointer' }}
                  >
                    <div className="wf-card-header">
                      <h3>{wf.name}</h3>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <span style={{
                          fontSize: '9px',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          textTransform: 'uppercase',
                          fontWeight: 600,
                          background: wf.type === 'schedule' ? 'rgba(139, 92, 246, 0.15)' : 'rgba(59, 130, 246, 0.15)',
                          color: wf.type === 'schedule' ? '#a78bfa' : '#60a5fa',
                          border: wf.type === 'schedule' ? '1px solid rgba(139, 92, 246, 0.3)' : '1px solid rgba(59, 130, 246, 0.3)'
                        }}>
                          {wf.type === 'schedule' ? 'Schedule' : 'Chatbot'}
                        </span>
                        <span className={`wf-card-badge ${wf.isActive ? 'badge-active' : 'badge-inactive'}`}>
                          {wf.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                    </div>
                    <div className="wf-card-body">
                      {wf.type === 'schedule' ? (
                        <p style={{ color: '#6d28d9', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>📅 Scheduled Automation</p>
                      ) : (
                        <p style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span>Trigger: <strong>{wf.trigger || 'None'}</strong></span>
                          {wf.triggerRules && wf.triggerRules.length > 0 && (
                            <span style={{
                              fontSize: '10px',
                              background: 'rgba(16, 185, 129, 0.1)',
                              color: '#059669',
                              border: '1px solid rgba(16, 185, 129, 0.25)',
                              padding: '1px 6px',
                              borderRadius: '4px',
                              fontWeight: 600
                            }}>
                              {wf.triggerRules.length} rule{wf.triggerRules.length > 1 ? 's' : ''}
                            </span>
                          )}
                        </p>
                      )}
                      <p>Total Nodes: <strong>{Object.keys(wf.nodes || {}).length} blocks</strong></p>
                    </div>
                    <div className="wf-card-footer">
                      <div className="wf-card-footer-toggle" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '11px', color: '#64748b', fontWeight: 500 }}>Run bot flow:</span>
                        <label className="switch-flows" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={wf.isActive}
                            onChange={(e) => handleToggleActive(wf._id, e as any)}
                          />
                          <span className="slider-flows"></span>
                        </label>
                      </div>
                      <div className="wf-card-footer-actions" style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                        <button
                          className="btn-secondary-flows"
                          onClick={(e) => {
                            e.stopPropagation();
                            exportWhatsAppWorkflowAsJson(wf);
                            showToast(`Exported "${wf.name}" as JSON file`, 'success');
                          }}
                          style={{ padding: '6px 10px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}
                          title="Export as JSON file"
                        >
                          <Download size={12} /> Export
                        </button>
                        <button
                          className="btn-danger-flows"
                          onClick={(e) => handleDeleteFlow(wf._id, e)}
                          style={{ padding: '6px 10px', fontSize: '11px' }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
            )}
          </div>
        </div>
      )}

      {/* VIEW B: INTEGRATIONS CONFIGURATION (GOOGLE SHEETS) */}
      {view === 'settings' && createPortal(
        <div className="modal-backdrop-flows animate-fade-in" onClick={() => setView('list')} style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(15, 23, 42, 0.45)',
          backdropFilter: 'blur(6px)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 9999,
          padding: '24px'
        }}>
          <div
            style={{ maxWidth: '600px', width: '100%', maxHeight: '90vh', overflowY: 'auto' }}
            className="glass-panel-flows"
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px' }}>
              <button className="btn-secondary-flows" onClick={() => setView('list')} style={{ padding: '6px 10px' }}>
                <ArrowLeft size={16} />
              </button>
              <h2 style={{ fontSize: '20px', fontWeight: 700, margin: 0, fontFamily: 'var(--font-display)' }}>Flows External Integrations</h2>
            </div>

            <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="form-group-flows">
                <label>Google Sheets Webapp URL 🔗</label>
                <input
                  type="text"
                  placeholder="e.g. https://script.google.com/macros/s/.../exec"
                  value={settings.googleSheetsUrl}
                  onChange={(e) => setSettings({ ...settings, googleSheetsUrl: e.target.value })}
                />
                <small>If using a Google Apps script deployment URL to handle appending data directly.</small>
              </div>

              <div className="form-group-flows">
                <label>Google Sheets Developer API Key 🔑</label>
                <input
                  type="password"
                  placeholder="AIzaSyC..."
                  value={settings.googleSheetsApiKey}
                  onChange={(e) => setSettings({ ...settings, googleSheetsApiKey: e.target.value })}
                />
                <small>Used for reading meta information (e.g. loading tab columns list in node editor).</small>
              </div>

              <div className="form-group-flows">
                <label>Google Service Account Client Email ✉️</label>
                <input
                  type="text"
                  placeholder="e.g. my-app@project-id.iam.gserviceaccount.com"
                  value={settings.googleSheetsServiceAccountEmail}
                  onChange={(e) => setSettings({ ...settings, googleSheetsServiceAccountEmail: e.target.value })}
                />
                <small>Service Account email registered in Google Cloud Console with Spreadsheet Editor access.</small>
              </div>

              <div className="form-group-flows">
                <label>Google Service Account Private Key 🔑</label>
                <textarea
                  placeholder="-----BEGIN PRIVATE KEY-----\nMIIEvAIBADANBgkq..."
                  value={settings.googleSheetsServiceAccountPrivateKey}
                  onChange={(e) => setSettings({ ...settings, googleSheetsServiceAccountPrivateKey: e.target.value })}
                  rows={4}
                />
                <small>Ensure you paste the private key including BEGIN and END declarations.</small>
              </div>

              <div style={{ display: 'flex', gap: '12px', marginTop: '10px' }}>
                <button type="submit" className="btn-primary-flows" style={{ flex: 1 }}>
                  <Save size={16} /> Save Integrations Credentials
                </button>
                <button type="button" className="btn-secondary-flows" onClick={() => setView('list')}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* VIEW C: VISUAL DRAG-AND-DROP EDITOR */}
      {view === 'editor' && selectedWorkflow && (
        <div className="builder-layout-flows">
          {/* Header Bar */}
          <div className="editor-top-bar glass-panel-flows">
            <div className="editor-title-group">
              <button className="btn-secondary-flows" onClick={() => setView('list')} style={{ padding: '6px 10px' }}>
                <ArrowLeft size={16} />
              </button>
              <input
                type="text"
                value={flowName}
                onChange={(e) => setFlowName(e.target.value)}
                className="editor-flow-name-input"
                title="Double click to rename workflow"
              />
              {selectedWorkflow.type !== 'schedule' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', position: 'relative' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 500 }}>Triggers:</span>
                    <input
                      type="text"
                      value={flowTriggers}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFlowTriggers(val);
                        const parts = val.split(',').map(s => s.trim()).filter(s => s.length > 0);
                        if (parts.length > 0) {
                          setTriggerRules(parts.map(p => ({
                            operator: (p.includes('{') ? 'pattern' : 'exact') as TriggerRule['operator'],
                            value: p,
                            caseSensitive: false
                          })));
                        }
                      }}
                      className="editor-trigger-input"
                      title="Keywords separated by comma"
                      style={checkDuplicateTriggers(flowTriggers, selectedWorkflow._id) ? { borderColor: '#ef4444' } : {}}
                    />
                    <button
                      type="button"
                      className="btn-secondary-flows"
                      onClick={openTriggerModal}
                      title="Configure Dynamic Match Conditions (Contains, Starts With, Patterns with Variables)"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '4px 9px',
                        fontSize: '11px',
                        borderRadius: '6px',
                        background: triggerRules && triggerRules.length > 0 ? 'rgba(16, 185, 129, 0.1)' : undefined,
                        color: triggerRules && triggerRules.length > 0 ? '#059669' : undefined,
                        borderColor: triggerRules && triggerRules.length > 0 ? 'rgba(16, 185, 129, 0.3)' : undefined,
                        fontWeight: 600,
                        whiteSpace: 'nowrap'
                      }}
                    >
                      <SlidersHorizontal size={12} />
                      <span>Rules {triggerRules && triggerRules.length > 0 ? `(${triggerRules.length})` : ''}</span>
                    </button>
                  </div>
                  {checkDuplicateTriggers(flowTriggers, selectedWorkflow._id) && (
                    <span style={{ fontSize: '10px', color: '#ef4444', marginLeft: '52px', marginTop: '2px', display: 'block', maxWidth: '240px', lineHeight: '1.2' }}>
                      Trigger keywords must be unique to support multiple workflows.
                    </span>
                  )}
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'rgba(124, 58, 237, 0.1)', border: '1px solid rgba(124, 58, 237, 0.3)', borderRadius: '6px', padding: '4px 10px', fontSize: '11px', color: '#6d28d9', fontWeight: 600 }}>
                  📅 Scheduled Automation
                </div>
              )}
            </div>
            <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
              <div style={{ display: 'flex', gap: '6px', borderRight: '1px solid rgba(0,0,0,0.08)', paddingRight: '12px', marginRight: '4px' }}>
                <button
                  className="btn-secondary-flows"
                  onClick={handleUndo}
                  disabled={historyIndex <= 0}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: historyIndex <= 0 ? 0.35 : 1, padding: '8px' }}
                  title="Undo (Ctrl+Z)"
                >
                  <Undo2 size={15} />
                </button>
                <button
                  className="btn-secondary-flows"
                  onClick={handleRedo}
                  disabled={historyIndex >= history.length - 1}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: historyIndex >= history.length - 1 ? 0.35 : 1, padding: '8px' }}
                  title="Redo (Ctrl+Y)"
                >
                  <Redo2 size={15} />
                </button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', borderRight: '1px solid rgba(0,0,0,0.08)', paddingRight: '12px', marginRight: '4px', marginLeft: '6px' }}>
                <span style={{ fontSize: '11px', color: '#64748b', fontWeight: 500 }}>Adjust Lines:</span>
                <label className="switch-flows" title="Toggle editable/bendable lines">
                  <input
                    type="checkbox"
                    checked={modifyLinesEnabled}
                    onChange={(e) => setModifyLinesEnabled(e.target.checked)}
                  />
                  <span className="slider-flows"></span>
                </label>
              </div>

              <button className="btn-secondary-flows" onClick={openSimSandbox} style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#f0fdf4', border: '1px solid rgba(21,128,61,0.25)', color: '#15803d', fontWeight: 600 }}>
                <Play size={14} style={{ color: '#15803d' }} /> Run Sandbox Simulator
              </button>
              <button
                className="btn-secondary-flows"
                onClick={handleExportCurrentWorkflow}
                title="Export workflow as JSON file"
                style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <Download size={14} /> Export JSON
              </button>
              <button className="btn-primary-flows" onClick={handleSaveWorkflow}>
                <Save size={14} /> Save Visual Changes
              </button>
            </div>
          </div>

          {/* Left Drawer (Templates to Drag) */}
          <div className="drawer-left-flows">
            <h3>Node Blocks</h3>
            <div className="sidebar-node-list-flows">
              <div
                className="node-template-item text"
                draggable
                onDragStart={(e) => onDragStart(e, 'text')}
              >
                <div className="node-template-icon">📄</div>
                <div className="node-template-details">
                  <h4>Text Message</h4>
                  <p>Free-text response wait</p>
                </div>
              </div>

              <div
                className="node-template-item capture"
                draggable
                onDragStart={(e) => onDragStart(e, 'capture')}
              >
                <div className="node-template-icon">✍️</div>
                <div className="node-template-details">
                  <h4>Capture User Input</h4>
                  <p>Ask, validate and save response</p>
                </div>
              </div>

              <div
                className="node-template-item button"
                draggable
                onDragStart={(e) => onDragStart(e, 'button')}
              >
                <div className="node-template-icon">🔘</div>
                <div className="node-template-details">
                  <h4>Options Buttons</h4>
                  <p>Interactive reply buttons</p>
                </div>
              </div>

              <div
                className="node-template-item action_button"
                draggable
                onDragStart={(e) => onDragStart(e, 'action_button')}
                style={{ borderLeft: '3px solid #2563eb', background: 'rgba(37, 99, 235, 0.08)' }}
              >
                <div className="node-template-icon">🔗</div>
                <div className="node-template-details">
                  <h4>Action Buttons</h4>
                  <p>URL, Call, Copy Code & Reply</p>
                </div>
              </div>

              <div
                className="node-template-item media"
                draggable
                onDragStart={(e) => onDragStart(e, 'media')}
              >
                <div className="node-template-icon">🖼️</div>
                <div className="node-template-details">
                  <h4>Media File</h4>
                  <p>Images, docs, videos</p>
                </div>
              </div>

              <div
                className="node-template-item condition"
                draggable
                onDragStart={(e) => onDragStart(e, 'condition')}
              >
                <div className="node-template-icon">🔀</div>
                <div className="node-template-details">
                  <h4>Condition (If)</h4>
                  <p>Logics, comparison check</p>
                </div>
              </div>

              <div
                className="node-template-item sheets"
                draggable
                onDragStart={(e) => onDragStart(e, 'sheets')}
              >
                <div className="node-template-icon">📊</div>
                <div className="node-template-details">
                  <h4>Google Sheets (Append)</h4>
                  <p>Insert data row automatically</p>
                </div>
              </div>

              <div
                className="node-template-item sheets_lookup"
                draggable
                onDragStart={(e) => onDragStart(e, 'sheets_lookup')}
                style={{ borderLeft: '3px solid #10b981', background: 'rgba(16, 185, 129, 0.08)' }}
              >
                <div className="node-template-icon">🔎</div>
                <div className="node-template-details">
                  <h4>Get Row(s) in Sheet</h4>
                  <p>Read & lookup data from Google Sheet</p>
                </div>
              </div>

              <div
                className="node-template-item list"
                draggable
                onDragStart={(e) => onDragStart(e, 'list')}
              >
                <div className="node-template-icon">📋</div>
                <div className="node-template-details">
                  <h4>List Menu</h4>
                  <p>Popup list of options</p>
                </div>
              </div>

              <div
                className="node-template-item delay"
                draggable
                onDragStart={(e) => onDragStart(e, 'delay')}
              >
                <div className="node-template-icon">⏱️</div>
                <div className="node-template-details">
                  <h4>Delay / Wait</h4>
                  <p>Timed pause & typing simulation</p>
                </div>
              </div>

              <div
                className="node-template-item template"
                draggable
                onDragStart={(e) => onDragStart(e, 'template')}
              >
                <div className="node-template-icon">📄</div>
                <div className="node-template-details">
                  <h4>Send Template</h4>
                  <p>Send pre-approved WhatsApp templates</p>
                </div>
              </div>

              <div
                className="node-template-item schedule"
                draggable
                onDragStart={(e) => onDragStart(e, 'schedule')}
              >
                <div className="node-template-icon">📅</div>
                <div className="node-template-details">
                  <h4>Schedule Time</h4>
                  <p>Trigger automated campaigns on time schedules</p>
                </div>
              </div>

              <div
                className="node-template-item ai_llm"
                draggable
                onDragStart={(e) => onDragStart(e, 'ai_llm')}
                style={{ borderLeft: '3px solid #8b5cf6', background: 'rgba(139, 92, 246, 0.08)' }}
              >
                <div className="node-template-icon">✨</div>
                <div className="node-template-details">
                  <h4>AI / LLM Node</h4>
                  <p>Generate smart responses using AI</p>
                </div>
              </div>

              <div
                className="node-template-item catalog"
                draggable
                onDragStart={(e) => onDragStart(e, 'catalog')}
                style={{ borderLeft: '3px solid #10b981', background: 'rgba(16, 185, 129, 0.08)' }}
              >
                <div className="node-template-icon">🛍️</div>
                <div className="node-template-details">
                  <h4>Catalog Node</h4>
                  <p>Send Single, Multi or Carousel products</p>
                </div>
              </div>

              <div
                className="node-template-item product_set"
                draggable
                onDragStart={(e) => onDragStart(e, 'product_set')}
                style={{ borderLeft: '3px solid #059669', background: 'rgba(5, 150, 105, 0.08)' }}
              >
                <div className="node-template-icon">📦</div>
                <div className="node-template-details">
                  <h4>Send Product Set</h4>
                  <p>Send Catalog collections from Meta</p>
                </div>
              </div>

              <div
                className="node-template-item native_flow"
                draggable
                onDragStart={(e) => onDragStart(e, 'native_flow')}
                style={{ borderLeft: '3px solid #00a884', background: 'rgba(0, 168, 132, 0.08)' }}
              >
                <div className="node-template-icon">📋</div>
                <div className="node-template-details">
                  <h4>WhatsApp Native Form</h4>
                  <p>Send interactive in-app Meta Forms</p>
                </div>
              </div>

              <div
                className="node-template-item http_request"
                draggable
                onDragStart={(e) => onDragStart(e, 'http_request')}
                style={{ borderLeft: '3px solid #3b82f6', background: 'rgba(59, 130, 246, 0.08)' }}
              >
                <div className="node-template-icon">🌐</div>
                <div className="node-template-details">
                  <h4>HTTP Request</h4>
                  <p>Make webhooks & external API calls</p>
                </div>
              </div>

              <div
                className="node-template-item select_leads"
                draggable
                onDragStart={(e) => onDragStart(e, 'select_leads')}
              >
                <div className="node-template-icon">👥</div>
                <div className="node-template-details">
                  <h4>Select Leads</h4>
                  <p>Filter matching leads to trigger campaigns</p>
                </div>
              </div>

              <div
                className="node-template-item update_contact_tag"
                draggable
                onDragStart={(e) => onDragStart(e, 'update_contact_tag')}
                style={{ borderLeft: '3px solid #0d9488', background: 'rgba(13, 148, 136, 0.08)' }}
              >
                <div className="node-template-icon">🏷️</div>
                <div className="node-template-details">
                  <h4>Change Contact Tag</h4>
                  <p>Replace contact tags automatically</p>
                </div>
              </div>

              <div
                className="node-template-item update_custom_field"
                draggable
                onDragStart={(e) => onDragStart(e, 'update_custom_field')}
                style={{ borderLeft: '3px solid #6366f1', background: 'rgba(99, 102, 241, 0.08)' }}
              >
                <div className="node-template-icon">🔖</div>
                <div className="node-template-details">
                  <h4>Set Custom Field</h4>
                  <p>Add or update contact label/field</p>
                </div>
              </div>

              {/* Sub-Workflows & Chaining Category */}
              <div style={{ marginTop: '16px', marginBottom: '8px', fontSize: '11px', fontWeight: 700, color: '#8b5cf6', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span>🔁 Sub-Workflows & Modular Flow</span>
              </div>

              <div
                className="node-template-item execute_subflow"
                draggable
                onDragStart={(e) => onDragStart(e, 'execute_subflow')}
                style={{ borderLeft: '3px solid #8b5cf6', background: 'rgba(139, 92, 246, 0.08)' }}
              >
                <div className="node-template-icon">🔁</div>
                <div className="node-template-details">
                  <h4>Execute Sub-Workflow</h4>
                  <p>Call or forward to another WhatsApp workflow</p>
                </div>
              </div>

              <div
                className="node-template-item subflow_trigger"
                draggable
                onDragStart={(e) => onDragStart(e, 'subflow_trigger')}
                style={{ borderLeft: '3px solid #ec4899', background: 'rgba(236, 72, 153, 0.08)' }}
              >
                <div className="node-template-icon">📥</div>
                <div className="node-template-details">
                  <h4>Sub-Workflow Trigger</h4>
                  <p>Entry node for modular sub-flow</p>
                </div>
              </div>

              <div
                className="node-template-item subflow_return"
                draggable
                onDragStart={(e) => onDragStart(e, 'subflow_return')}
                style={{ borderLeft: '3px solid #10b981', background: 'rgba(16, 185, 129, 0.08)' }}
              >
                <div className="node-template-icon">📤</div>
                <div className="node-template-details">
                  <h4>Sub-Workflow Return</h4>
                  <p>Return result payload back to parent flow</p>
                </div>
              </div>
            </div>
          </div>

          {/* Center Visual Canvas Wrapper */}
          <div className="canvas-wrapper-flows" ref={reactFlowWrapper}>
            <ReactFlow
              nodes={nodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onInit={setReactFlowInstance}
              onDrop={onDrop}
              onDragOver={onDragOver}
              onNodeClick={onNodeClick}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              deleteKeyCode={['Backspace', 'Delete']}
              fitView
            >
              <Background color="rgba(30,77,59,0.07)" gap={20} />
              <Controls style={{ background: '#ffffff', border: '1px solid rgba(0,0,0,0.1)', borderRadius: '8px', boxShadow: '0 4px 12px rgba(0,0,0,0.08)' }} />
              <MiniMap style={{ background: '#f8fafc', border: '1px solid rgba(0,0,0,0.1)', borderRadius: '10px', boxShadow: '0 4px 12px rgba(0,0,0,0.08)' }} nodeColor={() => '#1e4d3b'} />
            </ReactFlow>
          </div>

          {/* Right Properties Drawer */}
          <div className="drawer-right-flows">
            {activeNodeData ? (
              <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <h3>Configure Node</h3>
                    <span className="node-id-label">ID: {activeNodeData.id} ({activeNodeData.type})</span>
                  </div>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    {activeNodeData.id !== 'schedule_start' && (
                      <>
                        <button className="btn-danger-flows" onClick={deleteSelectedNode} style={{ padding: '6px' }} title="Delete node">
                          <Trash2 size={14} />
                        </button>
                        <button
                          className="btn-secondary-flows"
                          onClick={duplicateSelectedNode}
                          style={{ padding: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                          title="Duplicate node"
                        >
                          <Copy size={14} />
                        </button>
                      </>
                    )}
                    <button
                      className="btn-secondary-flows"
                      onClick={() => setSelectedNodeId(null)}
                      style={{ padding: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                      title="Close properties panel"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>

                {/* Properties fields depending on Node Type */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '16px', flex: 1 }}>

                  {/* START NODE TYPE SELECTOR (CUSTOM DROPDOWN) */}
                  {activeNodeData.id === 'start' && (
                    <div className="form-group-flows" style={{ position: 'relative' }}>
                      <label>Node Type</label>

                      {/* Dropdown Trigger */}
                      <div
                        className="custom-select-trigger-flows"
                        onClick={() => setNodeTypeDropdownOpen(!nodeTypeDropdownOpen)}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '10px 14px',
                          background: '#ffffff',
                          border: '1px solid rgba(0, 0, 0, 0.15)',
                          borderRadius: '8px',
                          color: 'var(--text-main, #0f382c)',
                          fontSize: '13px',
                          cursor: 'pointer',
                          userSelect: 'none',
                          transition: 'all 0.2s ease',
                          marginTop: '6px'
                        }}
                      >
                        <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          {activeNodeData.type === 'text' ? '📄 Text Message' : '🔘 Reply Buttons'}
                        </span>
                        <ChevronDown size={14} style={{
                          color: 'var(--text-muted)',
                          transform: nodeTypeDropdownOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                          transition: 'transform 0.2s ease'
                        }} />
                      </div>

                      {/* Dropdown Options List */}
                      {nodeTypeDropdownOpen && (
                        <>
                          <div
                            style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 999 }}
                            onClick={() => setNodeTypeDropdownOpen(false)}
                          />
                          <div
                            className="custom-select-options-flows animate-fade-in"
                            style={{
                              position: 'absolute',
                              top: 'calc(100% + 4px)',
                              left: 0,
                              right: 0,
                              background: '#ffffff',
                              border: '1px solid rgba(0, 0, 0, 0.12)',
                              borderRadius: '8px',
                              boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.12), 0 4px 10px -4px rgba(0, 0, 0, 0.08)',
                              zIndex: 1000,
                              overflow: 'hidden',
                              padding: '4px'
                            }}
                          >
                            <div
                              className={`custom-select-option-flows ${activeNodeData.type === 'text' ? 'active' : ''}`}
                              onClick={() => {
                                handleStartNodeTypeChange('text');
                                setNodeTypeDropdownOpen(false);
                              }}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                padding: '10px 12px',
                                fontSize: '13px',
                                color: activeNodeData.type === 'text' ? 'var(--accent-primary)' : '#e5e7eb',
                                background: activeNodeData.type === 'text' ? 'rgba(168, 85, 247, 0.1)' : 'transparent',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                transition: 'all 0.15s ease'
                              }}
                            >
                              📄 Text Message
                            </div>
                            <div
                              className={`custom-select-option-flows ${activeNodeData.type === 'button' ? 'active' : ''}`}
                              onClick={() => {
                                handleStartNodeTypeChange('button');
                                setNodeTypeDropdownOpen(false);
                              }}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                padding: '10px 12px',
                                fontSize: '13px',
                                color: activeNodeData.type === 'button' ? 'var(--accent-primary)' : '#e5e7eb',
                                background: activeNodeData.type === 'button' ? 'rgba(168, 85, 247, 0.1)' : 'transparent',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                transition: 'all 0.15s ease'
                              }}
                            >
                              🔘 Reply Buttons
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* TEXT NODE CONFIG */}
                  {activeNodeData.type === 'capture' && (
                    <>
                      <div className="form-group-flows">
                        <label>Question to Ask</label>
                        <textarea
                          value={activeNodeData.text || ''}
                          onChange={(e) => updateSelectedNodeData({ text: e.target.value })}
                        />
                      </div>
                      <div className="form-group-flows">
                        <label>Save Response to Variable</label>
                        <input
                          type="text"
                          placeholder="e.g. customer_email"
                          value={activeNodeData.inputVariable || ''}
                          onChange={(e) => updateSelectedNodeData({ inputVariable: e.target.value.replace(/[^a-zA-Z0-9_]/g, '_') })}
                        />
                        <small>This response remains available to later nodes and Google Sheets.</small>
                      </div>
                      <div className="form-group-flows">
                        <label>Expected Response</label>
                        <CustomDropdown
                          value={activeNodeData.inputType || 'text'}
                          onChange={(e) => updateSelectedNodeData({ inputType: e.target.value as WorkflowNode['inputType'] })}
                          options={[
                            { value: 'text', label: 'Any text' },
                            { value: 'email', label: 'Email address' },
                            { value: 'phone', label: 'Phone number' },
                            { value: 'number', label: 'Number' },
                          ]}
                        />
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <input
                          type="checkbox"
                          checked={activeNodeData.required !== false}
                          onChange={(e) => updateSelectedNodeData({ required: e.target.checked })}
                        />
                        <label style={{ fontSize: '12px', cursor: 'pointer' }}>Response is required</label>
                      </div>
                      <div className="form-group-flows">
                        <label>Custom Validation Pattern (Optional)</label>
                        <input
                          type="text"
                          placeholder="e.g. ^[A-Z]{2}[0-9]{4}$"
                          value={activeNodeData.validationPattern || ''}
                          onChange={(e) => updateSelectedNodeData({ validationPattern: e.target.value })}
                        />
                      </div>
                      <div className="form-group-flows">
                        <label>Invalid Response Message</label>
                        <input
                          type="text"
                          value={activeNodeData.validationMessage || ''}
                          onChange={(e) => updateSelectedNodeData({ validationMessage: e.target.value })}
                        />
                      </div>
                    </>
                  )}

                  {/* AI / LLM NODE CONFIG */}
                  {activeNodeData.type === 'ai_llm' && (
                    <>
                      <div className="form-group-flows">
                        <label>AI Model</label>
                        <CustomDropdown
                          value={activeNodeData.model || 'gpt-4o-mini'}
                          onChange={(e) => updateSelectedNodeData({ model: e.target.value })}
                          options={[
                            { value: 'gpt-4o-mini', label: 'OpenAI GPT-4o Mini (Fast)' },
                            { value: 'gpt-4o', label: 'OpenAI GPT-4o (Advanced)' },
                            { value: 'gemini-1.5-flash', label: 'Google Gemini 1.5 Flash' },
                            { value: 'gemini-1.5-pro', label: 'Google Gemini 1.5 Pro' },
                            { value: 'deepseek-chat', label: 'DeepSeek Chat' },
                          ]}
                        />
                      </div>
                      <div className="form-group-flows">
                        <label>System Instructions / Persona</label>
                        <textarea
                          placeholder="e.g. You are an expert sales representative for WhatsApp CRM."
                          value={activeNodeData.systemPrompt || ''}
                          rows={3}
                          onChange={(e) => updateSelectedNodeData({ systemPrompt: e.target.value })}
                        />
                      </div>
                      <div className="form-group-flows">
                        <label>User Prompt Template (supports {'{{variable}}'})</label>
                        <textarea
                          placeholder="e.g. Customer asks: {{last_message}}. Answer concisely."
                          value={activeNodeData.userPrompt || ''}
                          rows={3}
                          onChange={(e) => updateSelectedNodeData({ userPrompt: e.target.value })}
                        />
                      </div>
                      <div className="form-group-flows">
                        <label>Save AI Response to Variable</label>
                        <input
                          type="text"
                          placeholder="e.g. ai_response"
                          value={activeNodeData.saveToVariable || 'ai_response'}
                          onChange={(e) => updateSelectedNodeData({ saveToVariable: e.target.value.replace(/[^a-zA-Z0-9_]/g, '_') })}
                        />
                        <small>Store generated response to send to customer or use in subsequent nodes.</small>
                      </div>
                      <div className="form-group-flows">
                        <label>Temperature (Creativity: {activeNodeData.temperature ?? 0.7})</label>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.1"
                          value={activeNodeData.temperature ?? 0.7}
                          onChange={(e) => updateSelectedNodeData({ temperature: parseFloat(e.target.value) })}
                        />
                      </div>
                    </>
                  )}

                  {/* TEXT NODE CONFIG */}
                  {activeNodeData.type === 'text' && (
                    <>
                      <div className="form-group-flows">
                        <label>Message Content (supports {`{name}`}, {`{phone}`})</label>
                        <textarea
                          value={activeNodeData.text || ''}
                          onChange={(e) => updateSelectedNodeData({ text: e.target.value })}
                        />
                      </div>
                      <div className="form-group-flows">
                        <label>Save response to Variable (Optional)</label>
                        <input
                          type="text"
                          placeholder="e.g. user_query"
                          value={activeNodeData.saveToVariable || ''}
                          onChange={(e) => updateSelectedNodeData({ saveToVariable: e.target.value })}
                        />
                        <small>Store whatever text the customer replies in this variable.</small>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <input
                          type="checkbox"
                          id="chk-autotran"
                          checked={activeNodeData.autoTransition === true}
                          onChange={(e) => updateSelectedNodeData({ autoTransition: e.target.checked })}
                        />
                        <label htmlFor="chk-autotran" style={{ fontSize: '12px', cursor: 'pointer' }}>
                          Auto-transition to next node instantly
                        </label>
                      </div>
                    </>
                  )}

                  {/* BUTTON NODE CONFIG */}
                  {activeNodeData.type === 'button' && (
                    <>
                      <div className="form-group-flows">
                        <label>Prompt Body text</label>
                        <textarea
                          value={activeNodeData.text || ''}
                          onChange={(e) => updateSelectedNodeData({ text: e.target.value })}
                        />
                      </div>

                      <div className="form-group-flows">
                        <label>Save clicked option title to Variable (Optional)</label>
                        <input
                          type="text"
                          placeholder="e.g. department"
                          value={activeNodeData.saveToVariable || ''}
                          onChange={(e) => updateSelectedNodeData({ saveToVariable: e.target.value })}
                        />
                        <small>Capture which option buttons the customer clicked.</small>
                      </div>

                      <div className="form-group-flows">
                        <label style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>Reply Buttons (Max 3)</span>
                          {(activeNodeData.buttons || []).length < 3 && (
                            <button
                              type="button"
                              className="btn-secondary-flows"
                              onClick={() => {
                                const list = [...(activeNodeData.buttons || [])];
                                list.push({ id: `btn_${Math.random().toString(36).substr(2, 5)}`, title: `Option ${list.length + 1}` });
                                updateSelectedNodeData({ buttons: list });
                              }}
                              style={{ padding: '2px 6px', fontSize: '10px' }}
                            >
                              + Add Option
                            </button>
                          )}
                        </label>
                        <div className="options-list-flows">
                          {(activeNodeData.buttons || []).map((btn, idx) => (
                            <div key={btn.id} className="option-item-flows">
                              <input
                                type="text"
                                value={btn.title}
                                onChange={(e) => {
                                  const list = [...activeNodeData.buttons!];
                                  list[idx].title = e.target.value;
                                  updateSelectedNodeData({ buttons: list });
                                }}
                                maxLength={20}
                              />
                              {(activeNodeData.buttons || []).length > 1 && (
                                <button
                                  type="button"
                                  className="btn-danger-flows"
                                  onClick={() => {
                                    const list = activeNodeData.buttons!.filter((b) => b.id !== btn.id);
                                    updateSelectedNodeData({ buttons: list });
                                  }}
                                  style={{ padding: '6px' }}
                                >
                                  <X size={12} />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {/* ACTION BUTTON NODE CONFIG */}
                  {activeNodeData.type === 'action_button' && (
                    <>
                      <div className="form-group-flows">
                        <label>Header Text (Optional)</label>
                        <input
                          type="text"
                          placeholder="e.g. Special Offer!"
                          value={activeNodeData.headerText || ''}
                          onChange={(e) => updateSelectedNodeData({ headerText: e.target.value })}
                        />
                      </div>

                      <div className="form-group-flows">
                        <label>Message Body Text</label>
                        <textarea
                          placeholder="Type message body text..."
                          value={activeNodeData.text || ''}
                          onChange={(e) => updateSelectedNodeData({ text: e.target.value })}
                          rows={3}
                        />
                        <small>Supports variable placeholders like &#123;wa_name&#125; or &#123;user_input&#125;</small>
                      </div>

                      <div className="form-group-flows">
                        <label>Footer Text (Optional)</label>
                        <input
                          type="text"
                          placeholder="e.g. Tap a button below to proceed"
                          value={activeNodeData.footerText || ''}
                          onChange={(e) => updateSelectedNodeData({ footerText: e.target.value })}
                        />
                      </div>

                      <div className="form-group-flows">
                        <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span>Action Buttons List</span>
                          <button
                            type="button"
                            className="btn-secondary-flows"
                            onClick={() => {
                              const list = [...(activeNodeData.actionButtons || [])];
                              list.push({
                                id: `btn_${Math.random().toString(36).substr(2, 5)}`,
                                type: 'url',
                                label: 'Visit Link',
                                url: 'https://example.com'
                              });
                              updateSelectedNodeData({ actionButtons: list });
                            }}
                            style={{ padding: '3px 8px', fontSize: '11px' }}
                          >
                            + Add Action Button
                          </button>
                        </label>
                        
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '8px' }}>
                          {(activeNodeData.actionButtons || []).map((btn, idx) => (
                            <div
                              key={btn.id}
                              className="action-button-card-flows"
                              style={{
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '8px',
                                position: 'relative'
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span style={{ fontSize: '11px', fontWeight: 700, color: '#2563eb' }}>
                                  Button #{idx + 1}
                                </span>
                                <button
                                  type="button"
                                  className="btn-danger-flows"
                                  onClick={() => {
                                    const list = (activeNodeData.actionButtons || []).filter((b) => b.id !== btn.id);
                                    updateSelectedNodeData({ actionButtons: list });
                                  }}
                                  style={{ padding: '4px' }}
                                  title="Remove button"
                                >
                                  <X size={12} />
                                </button>
                              </div>

                              {/* Stacked vertical layout for clean 100% width presentation */}
                              <div>
                                <label style={{ fontSize: '11px', fontWeight: 600, color: '#475569', marginBottom: '4px', display: 'block' }}>Button Type</label>
                                <CustomDropdown
                                  value={btn.type}
                                  onChange={(e) => {
                                    const list = [...(activeNodeData.actionButtons || [])];
                                    list[idx] = { ...list[idx], type: e.target.value as any };
                                    updateSelectedNodeData({ actionButtons: list });
                                  }}
                                  options={[
                                    { value: 'url', label: '🌐 Website URL' },
                                    { value: 'call', label: '📞 Phone Call Button' },
                                    { value: 'copy_code', label: '📋 Copy Code / Text' },
                                    { value: 'quick_reply', label: '💬 Quick Reply Option' }
                                  ]}
                                />
                              </div>

                              <div>
                                <label style={{ fontSize: '11px', fontWeight: 600, color: '#475569', marginBottom: '4px', display: 'block' }}>Button Label Text</label>
                                <input
                                  type="text"
                                  value={btn.label || ''}
                                  placeholder="e.g. Call Support"
                                  onChange={(e) => {
                                    const list = [...(activeNodeData.actionButtons || [])];
                                    list[idx].label = e.target.value;
                                    updateSelectedNodeData({ actionButtons: list });
                                  }}
                                  style={{ width: '100%', fontSize: '12px', padding: '8px 10px', boxSizing: 'border-box' }}
                                />
                              </div>

                              {btn.type === 'url' && (
                                <div>
                                  <label style={{ fontSize: '11px', fontWeight: 600, color: '#475569', marginBottom: '4px', display: 'block' }}>Target Web URL</label>
                                  <input
                                    type="text"
                                    value={btn.url || ''}
                                    placeholder="https://example.com/offer"
                                    onChange={(e) => {
                                      const list = [...(activeNodeData.actionButtons || [])];
                                      list[idx].url = e.target.value;
                                      updateSelectedNodeData({ actionButtons: list });
                                    }}
                                    style={{ width: '100%', fontSize: '12px', padding: '8px 10px', boxSizing: 'border-box' }}
                                  />
                                </div>
                              )}

                              {btn.type === 'call' && (
                                <div>
                                  <label style={{ fontSize: '11px', fontWeight: 600, color: '#475569', marginBottom: '4px', display: 'block' }}>
                                    Phone Number (E.164 format e.g. +15556549046)
                                  </label>
                                  <input
                                    type="text"
                                    value={btn.phoneNumber || ''}
                                    placeholder="+15556549046"
                                    onChange={(e) => {
                                      const list = [...(activeNodeData.actionButtons || [])];
                                      list[idx].phoneNumber = e.target.value;
                                      updateSelectedNodeData({ actionButtons: list });
                                    }}
                                    style={{ width: '100%', fontSize: '12px', padding: '8px 10px', boxSizing: 'border-box' }}
                                  />
                                </div>
                              )}

                              {btn.type === 'copy_code' && (
                                <div>
                                  <label style={{ fontSize: '10px', color: '#64748b', marginBottom: '2px', display: 'block' }}>Code / Text to Copy</label>
                                  <input
                                    type="text"
                                    value={btn.copyCode || ''}
                                    placeholder="PROMO2026"
                                    onChange={(e) => {
                                      const list = [...(activeNodeData.actionButtons || [])];
                                      list[idx].copyCode = e.target.value;
                                      updateSelectedNodeData({ actionButtons: list });
                                    }}
                                    style={{ fontSize: '12px', padding: '6px 8px', width: '100%' }}
                                  />
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {/* MEDIA NODE CONFIG */}
                  {activeNodeData.type === 'media' && (
                    <>
                      <div className="form-group-flows">
                        <label>Media Attachment Type</label>
                        <CustomDropdown
                          value={activeNodeData.mediaType || 'image'}
                          onChange={(e) => updateSelectedNodeData({ mediaType: e.target.value as any })}
                          options={[
                            { value: 'image', label: 'Image (jpg/png)' },
                            { value: 'video', label: 'Video (mp4)' },
                            { value: 'audio', label: 'Audio (mp3)' },
                            { value: 'document', label: 'Document (pdf)' },
                          ]}
                        />
                      </div>

                      <div className="form-group-flows">
                        <label>Media File URL (direct URL or Google Drive link)</label>
                        <input
                          type="text"
                          placeholder="https://..."
                          value={activeNodeData.mediaUrl || ''}
                          onChange={(e) => updateSelectedNodeData({ mediaUrl: e.target.value })}
                        />
                        <small>Relative path (e.g. `/uploads/file.pdf`) will resolve automatically.</small>
                      </div>

                      {activeNodeData.mediaType !== 'audio' && (
                        <div className="form-group-flows">
                          <label>Caption / Text body</label>
                          <textarea
                            placeholder="Optional caption text..."
                            value={activeNodeData.caption || ''}
                            onChange={(e) => updateSelectedNodeData({ caption: e.target.value })}
                          />
                        </div>
                      )}

                      {activeNodeData.mediaType === 'document' && (
                        <div className="form-group-flows">
                          <label>Filename (for pdf attachments)</label>
                          <input
                            type="text"
                            placeholder="invoice.pdf"
                            value={activeNodeData.filename || ''}
                            onChange={(e) => updateSelectedNodeData({ filename: e.target.value })}
                          />
                        </div>
                      )}
                    </>
                  )}

                  {/* CONDITION NODE CONFIG */}
                  {activeNodeData.type === 'condition' && (() => {
                    const condType = activeNodeData.conditionType || (activeNodeData.customFieldKey ? 'custom_field' : (activeNodeData.variable ? 'variable' : 'custom_field'));
                    const operator = activeNodeData.operator || 'equals';
                    const customFieldKey = activeNodeData.customFieldKey ?? 'label';
                    const compareValue = activeNodeData.value || '';
                    const variableName = activeNodeData.variable || 'user_choice';

                    return (
                      <>
                        <div style={{ background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.25)', borderRadius: '10px', padding: '12px', marginBottom: '12px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#b45309', fontWeight: 700, fontSize: '12px', marginBottom: '4px' }}>
                            <HelpCircle size={14} />
                            <span>Condition (If / Else) Evaluation</span>
                          </div>
                          <p style={{ margin: 0, fontSize: '11px', color: '#475569', lineHeight: 1.5 }}>
                            Branch your workflow based on contact custom fields, tags, or workflow variables. If the condition matches, the flow continues via <strong>True</strong>; otherwise via <strong>False</strong>.
                          </p>
                        </div>

                        {/* Condition Target Type Selection */}
                        <div className="form-group-flows">
                          <label>What would you like to evaluate?</label>
                          <CustomDropdown
                            value={condType}
                            onChange={(e) => {
                              const newType = e.target.value as any;
                              updateSelectedNodeData({
                                conditionType: newType,
                                customFieldKey: newType === 'custom_field' ? (activeNodeData.customFieldKey || 'label') : activeNodeData.customFieldKey
                              });
                            }}
                            options={[
                              { value: 'custom_field', label: '🔖 Contact Custom Field (Key & Value)' },
                              { value: 'variable', label: '💬 Workflow Variable (e.g. user_choice)' },
                              { value: 'contact_tag', label: '🏷️ Contact Tag (e.g. Interested)' }
                            ]}
                          />
                        </div>

                        {/* CASE 1: CUSTOM FIELD */}
                        {condType === 'custom_field' && (
                          <>
                            <div className="form-group-flows">
                              <label style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span>Custom Field Key *</span>
                                <small style={{ color: '#6366f1', fontWeight: 600 }}>e.g. label or category</small>
                              </label>
                              <input
                                type="text"
                                placeholder="e.g. label, category, status"
                                value={customFieldKey}
                                onChange={(e) => updateSelectedNodeData({ customFieldKey: e.target.value })}
                                style={{ borderColor: customFieldKey ? '#6366f1' : undefined, fontWeight: 600 }}
                              />
                              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' }}>
                                {['label', 'category', 'status', 'priority'].map((pk) => (
                                  <button
                                    key={pk}
                                    type="button"
                                    onClick={() => updateSelectedNodeData({ customFieldKey: pk })}
                                    style={{
                                      background: customFieldKey === pk ? '#6366f1' : 'rgba(99, 102, 241, 0.08)',
                                      color: customFieldKey === pk ? '#ffffff' : '#4338ca',
                                      border: `1px solid ${customFieldKey === pk ? '#6366f1' : 'rgba(99, 102, 241, 0.25)'}`,
                                      borderRadius: '6px',
                                      padding: '2px 6px',
                                      fontSize: '10px',
                                      fontWeight: 600,
                                      cursor: 'pointer'
                                    }}
                                  >
                                    {pk}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div className="form-group-flows">
                              <label>Comparison Rule</label>
                              <CustomDropdown
                                value={operator}
                                onChange={(e) => updateSelectedNodeData({ operator: e.target.value as any })}
                                options={[
                                  { value: 'equals', label: 'Key is equal to (=)' },
                                  { value: 'not_equals', label: 'Key is not equal to (!=)' },
                                  { value: 'contains', label: 'Key contains substring' },
                                  { value: 'not_contains', label: 'Key does not contain substring' },
                                  { value: 'starts_with', label: 'Key starts with' },
                                  { value: 'is_empty', label: 'Key is empty / blank / null' },
                                  { value: 'is_not_empty', label: 'Key is set / not empty' }
                                ]}
                              />
                            </div>

                            {operator !== 'is_empty' && operator !== 'is_not_empty' && (
                              <div className="form-group-flows">
                                <label style={{ display: 'flex', justifyContent: 'space-between' }}>
                                  <span>Comparison Value *</span>
                                  <small style={{ color: '#6366f1' }}>Supports {`{{var}}`}</small>
                                </label>
                                <input
                                  type="text"
                                  placeholder="e.g. new customer, Interested"
                                  value={compareValue}
                                  onChange={(e) => updateSelectedNodeData({ value: e.target.value })}
                                  style={{ fontWeight: 600 }}
                                />
                              </div>
                            )}
                          </>
                        )}

                        {/* CASE 2: WORKFLOW VARIABLE */}
                        {condType === 'variable' && (
                          <>
                            <div className="form-group-flows">
                              <label>Evaluate Variable name</label>
                              <input
                                type="text"
                                placeholder="e.g. user_choice"
                                value={variableName}
                                onChange={(e) => updateSelectedNodeData({ variable: e.target.value })}
                              />
                            </div>

                            <div className="form-group-flows">
                              <label>Comparison Rule</label>
                              <CustomDropdown
                                value={operator}
                                onChange={(e) => updateSelectedNodeData({ operator: e.target.value as any })}
                                options={[
                                  { value: 'equals', label: 'Equals' },
                                  { value: 'not_equals', label: 'Does Not Equal' },
                                  { value: 'contains', label: 'Contains substring' },
                                  { value: 'not_contains', label: 'Does not contain' },
                                  { value: 'starts_with', label: 'Starts with' },
                                  { value: 'is_empty', label: 'Is empty / not defined' },
                                  { value: 'is_not_empty', label: 'Is defined / not empty' }
                                ]}
                              />
                            </div>

                            {operator !== 'is_empty' && operator !== 'is_not_empty' && (
                              <div className="form-group-flows">
                                <label>Comparison Value</label>
                                <input
                                  type="text"
                                  placeholder="e.g. Sales"
                                  value={compareValue}
                                  onChange={(e) => updateSelectedNodeData({ value: e.target.value })}
                                />
                              </div>
                            )}
                          </>
                        )}

                        {/* CASE 3: CONTACT TAG */}
                        {condType === 'contact_tag' && (
                          <>
                            <div className="form-group-flows">
                              <label>Comparison Rule</label>
                              <CustomDropdown
                                value={operator === 'not_contains' ? 'not_contains' : 'contains'}
                                onChange={(e) => updateSelectedNodeData({ operator: e.target.value as any })}
                                options={[
                                  { value: 'contains', label: 'Contact has tag' },
                                  { value: 'not_contains', label: 'Contact does not have tag' }
                                ]}
                              />
                            </div>

                            <div className="form-group-flows">
                              <label>Tag Name</label>
                              <input
                                type="text"
                                placeholder="e.g. Interested, New Lead"
                                value={compareValue}
                                onChange={(e) => updateSelectedNodeData({ value: e.target.value })}
                              />
                            </div>
                          </>
                        )}

                        {/* Visual Summary Card */}
                        <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '10px', marginTop: '6px' }}>
                          <span style={{ fontSize: '10px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', display: 'block', marginBottom: '4px' }}>
                            Evaluation Logic Preview:
                          </span>
                          <div style={{ fontSize: '11px', color: '#1e293b', fontWeight: 600 }}>
                            {condType === 'custom_field' ? (
                              <span>IF contact custom field <code>[{customFieldKey || 'label'}]</code> {operator} {operator !== 'is_empty' && operator !== 'is_not_empty' ? `"${compareValue}"` : ''}</span>
                            ) : condType === 'contact_tag' ? (
                              <span>IF contact {operator === 'not_contains' ? 'does not have' : 'has'} tag <code>"{compareValue}"</code></span>
                            ) : (
                              <span>IF variable <code>{`{${variableName || '?'}}`}</code> {operator} {operator !== 'is_empty' && operator !== 'is_not_empty' ? `"${compareValue}"` : ''}</span>
                            )}
                          </div>
                          <div style={{ display: 'flex', gap: '12px', marginTop: '8px', fontSize: '10px' }}>
                            <span style={{ color: '#10b981', fontWeight: 600 }}>✅ True ➔ Green branch</span>
                            <span style={{ color: '#ef4444', fontWeight: 600 }}>❌ False ➔ Red branch</span>
                          </div>
                        </div>
                      </>
                    );
                  })()}

                  {/* GOOGLE SHEETS NODE CONFIG */}
                  {activeNodeData.type === 'sheets' && (
                    <>
                      <div className="form-group-flows">
                        <label>Google Spreadsheet ID</label>
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <input
                            type="text"
                            placeholder="1xyzABC..."
                            value={activeNodeData.googleSheets?.spreadsheetId || ''}
                            onChange={(e) => {
                              const gs = { ...(activeNodeData.googleSheets || { spreadsheetId: '', sheetName: '', mappings: {} }) };
                              gs.spreadsheetId = e.target.value;
                              updateSelectedNodeData({ googleSheets: gs as any });
                            }}
                            style={{ flex: 1 }}
                          />
                          <button
                            type="button"
                            className="btn-secondary-flows"
                            onClick={() => handleFetchSheets(activeNodeData.googleSheets?.spreadsheetId || '')}
                            style={{ padding: '6px' }}
                            title="Load sheet tabs"
                          >
                            {isLoadingTabs ? <RefreshCw size={14} className="animate-spin" /> : <FolderOpen size={14} />}
                          </button>
                        </div>
                      </div>

                      <div className="form-group-flows">
                        <label>Sheet Tab Name</label>
                        {sheetTabs.length > 0 ? (
                          <CustomDropdown
                            value={activeNodeData.googleSheets?.sheetName || ''}
                            onChange={(e) => {
                              const gs = { ...(activeNodeData.googleSheets || { spreadsheetId: '', sheetName: '', mappings: {} }) };
                              gs.sheetName = e.target.value;
                              updateSelectedNodeData({ googleSheets: gs as any });
                              handleFetchColumns(gs.spreadsheetId, e.target.value);
                            }}
                            placeholder="-- Choose Tab --"
                            options={[
                              { value: '', label: '-- Choose Tab --' },
                              ...sheetTabs.map(t => ({ value: t, label: t }))
                            ]}
                          />
                        ) : (
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <input
                              type="text"
                              placeholder="e.g. Sheet1"
                              value={activeNodeData.googleSheets?.sheetName || ''}
                              onChange={(e) => {
                                const gs = { ...(activeNodeData.googleSheets || { spreadsheetId: '', sheetName: '', mappings: {} }) };
                                gs.sheetName = e.target.value;
                                updateSelectedNodeData({ googleSheets: gs as any });
                              }}
                              style={{ flex: 1 }}
                            />
                            <button
                              type="button"
                              className="btn-secondary-flows"
                              onClick={() => handleFetchColumns(activeNodeData.googleSheets?.spreadsheetId || '', activeNodeData.googleSheets?.sheetName || '')}
                              style={{ padding: '6px' }}
                            >
                              {isLoadingColumns ? <RefreshCw size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Header columns mappings list */}
                      <div className="sheet-mappings-flows">
                        <label style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#475569', fontWeight: 600 }}>
                          Map columns to Flow Variables
                        </label>
                        {sheetColumns.length === 0 ? (
                          <div style={{ fontSize: '11px', color: '#64748b', fontStyle: 'italic', padding: '6px' }}>
                            Load headers from Sheet row 1.
                          </div>
                        ) : (
                          sheetColumns.map((col) => (
                            <div key={col} className="sheet-mapping-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                              <span style={{ fontSize: '12px', color: '#0f382c' }}>{col}</span>
                              <CustomDropdown
                                value={activeNodeData.googleSheets?.mappings?.[col] || ''}
                                onChange={(e) => {
                                  const gs = { ...(activeNodeData.googleSheets || { spreadsheetId: '', sheetName: '', mappings: {} }) };
                                  gs.mappings = { ...gs.mappings, [col]: e.target.value };
                                  updateSelectedNodeData({ googleSheets: gs as any });
                                }}
                                placeholder="[ None - Do not save ]"
                                style={{ fontSize: '12px', width: '155px', padding: '5px 10px' }}
                                options={[
                                  { value: '', label: '[ None - Do not save ]' },
                                  ...getAvailableVariables().map(v => ({ value: v, label: `{${v}}` }))
                                ]}
                              />
                            </div>
                          ))
                        )}
                      </div>
                    </>
                  )}

                  {/* GOOGLE SHEETS READ / LOOKUP NODE CONFIG ("Get Row(s) in Sheet") */}
                  {activeNodeData.type === 'sheets_lookup' && (
                    <>
                      <div className="form-group-flows">
                        <label>Google Spreadsheet ID / Document URL</label>
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <input
                            type="text"
                            placeholder="e.g. 1xyzABC... or https://docs.google.com/spreadsheets/d/..."
                            value={activeNodeData.spreadsheetId || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateSelectedNodeData({ spreadsheetId: val });
                              if (val.length > 20) {
                                handleFetchSheets(val);
                              }
                            }}
                            style={{ flex: 1 }}
                          />
                          <button
                            type="button"
                            className="btn-secondary-flows"
                            onClick={() => handleFetchSheets(activeNodeData.spreadsheetId || '')}
                            style={{ padding: '6px' }}
                            title="Load sheet tabs"
                          >
                            {isLoadingTabs ? <RefreshCw size={14} className="animate-spin" /> : <FolderOpen size={14} />}
                          </button>
                        </div>
                        <p style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>
                          Paste Spreadsheet ID or full Google Sheet URL. Click folder button to fetch tab list.
                        </p>
                      </div>

                      <div className="form-group-flows" style={{ marginTop: '12px' }}>
                        <label>Sheet Tab Name</label>
                        {sheetTabs.length > 0 ? (
                          <CustomDropdown
                            value={activeNodeData.sheetName || ''}
                            onChange={(e) => {
                              const tabName = e.target.value;
                              updateSelectedNodeData({ sheetName: tabName });
                              if (activeNodeData.spreadsheetId) {
                                handleFetchColumns(activeNodeData.spreadsheetId, tabName);
                              }
                            }}
                            placeholder="-- Choose Sheet Tab --"
                            options={[
                              { value: '', label: '-- Choose Sheet Tab --' },
                              ...sheetTabs.map(t => ({ value: t, label: t }))
                            ]}
                          />
                        ) : (
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <input
                              type="text"
                              placeholder="e.g. Sheet1 or main"
                              value={activeNodeData.sheetName || 'Sheet1'}
                              onChange={(e) => updateSelectedNodeData({ sheetName: e.target.value })}
                              style={{ flex: 1 }}
                            />
                            <button
                              type="button"
                              className="btn-secondary-flows"
                              onClick={() => handleFetchSheets(activeNodeData.spreadsheetId || '')}
                              style={{ padding: '6px' }}
                              title="Fetch sheet tabs"
                            >
                              <RefreshCw size={14} />
                            </button>
                          </div>
                        )}
                        <p style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>
                          Select tab name from the dropdown or type manually.
                        </p>
                      </div>

                      <div className="form-group-flows" style={{ marginTop: '12px' }}>
                        <label>Filter Column Header (Row 1)</label>
                        {sheetColumns.length > 0 ? (
                          <CustomDropdown
                            value={activeNodeData.lookupColumn || ''}
                            onChange={(e) => updateSelectedNodeData({ lookupColumn: e.target.value })}
                            placeholder="-- Choose Filter Column --"
                            options={[
                              { value: '', label: '-- Choose Filter Column --' },
                              ...sheetColumns.map(c => ({ value: c, label: `Row 1 Column: "${c}"` }))
                            ]}
                          />
                        ) : (
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <input
                              type="text"
                              placeholder="e.g. number or Phone or email"
                              value={activeNodeData.lookupColumn || 'number'}
                              onChange={(e) => updateSelectedNodeData({ lookupColumn: e.target.value })}
                              style={{ flex: 1 }}
                            />
                            <button
                              type="button"
                              className="btn-secondary-flows"
                              onClick={() => {
                                if (activeNodeData.spreadsheetId && activeNodeData.sheetName) {
                                  handleFetchColumns(activeNodeData.spreadsheetId, activeNodeData.sheetName);
                                }
                              }}
                              style={{ padding: '6px' }}
                              title="Fetch column headers from Row 1"
                            >
                              <RefreshCw size={14} />
                            </button>
                          </div>
                        )}
                        <p style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>
                          Select column header from Row 1 to match against (e.g. <code>number</code>, <code>Phone</code>, <code>wa_id</code>).
                        </p>
                      </div>

                      <div className="form-group-flows" style={{ marginTop: '12px' }}>
                        <label>Lookup Search Value</label>
                        <input
                          type="text"
                          placeholder="e.g. {{wa_phone}} or {{user_query}}"
                          value={activeNodeData.lookupValue ?? ''}
                          onChange={(e) => updateSelectedNodeData({ lookupValue: e.target.value })}
                        />
                        <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
                          <button
                            type="button"
                            className="btn-secondary-flows"
                            style={{ fontSize: '10px', padding: '3px 8px' }}
                            onClick={() => updateSelectedNodeData({ lookupValue: '{{wa_phone}}' })}
                          >
                            + Customer Phone
                          </button>
                          <button
                            type="button"
                            className="btn-secondary-flows"
                            style={{ fontSize: '10px', padding: '3px 8px' }}
                            onClick={() => updateSelectedNodeData({ lookupValue: '{{user_input}}' })}
                          >
                            + User Input
                          </button>
                        </div>
                        <p style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>
                          Data value to match against the column. Supports placeholders like <code>&#123;&#123;wa_phone&#125;&#125;</code>.
                        </p>
                      </div>

                      <div className="form-group-flows" style={{ marginTop: '12px' }}>
                        <label>Save Matched Row Data To Variable</label>
                        <input
                          type="text"
                          placeholder="e.g. sheet_row"
                          value={activeNodeData.saveToVariable || 'sheet_row'}
                          onChange={(e) => updateSelectedNodeData({ saveToVariable: e.target.value.replace(/[^a-zA-Z0-9_]/g, '_') })}
                        />
                        <p style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>
                          All column headers (e.g. <code>Date</code>, <code>Time</code>, <code>Doctor_name</code>, <code>Concern</code>) will also automatically be available as direct placeholders like <code>&#123;Date&#125;</code> or <code>&#123;Doctor_name&#125;</code> in text messages!
                        </p>
                      </div>

                      {/* LIVE SHEET DATA PREVIEW SECTION */}
                      <div style={{ marginTop: '16px', paddingTop: '14px', borderTop: '1px solid #e2e8f0' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                          <label style={{ fontWeight: 600, color: '#0d9488', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px' }}>
                            LIVE SHEET DATA
                          </label>
                          <button
                            type="button"
                            className="btn-secondary-flows"
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '6px',
                              fontSize: '12px',
                              padding: '5px 12px',
                              borderColor: '#2563eb',
                              color: '#2563eb',
                              fontWeight: 500,
                              borderRadius: '6px'
                            }}
                            onClick={() => handleFetchSheetData(activeNodeData.spreadsheetId || '', activeNodeData.sheetName || 'Sheet1')}
                            disabled={isPreviewingSheetData}
                          >
                            {isPreviewingSheetData ? (
                              <>
                                <RefreshCw size={14} className="animate-spin" /> Fetching Rows...
                              </>
                            ) : (
                              <>
                                <Eye size={14} /> Preview Sheet Data
                              </>
                            )}
                          </button>
                        </div>

                        {previewSheetData && (
                          <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '10px', marginTop: '8px' }}>
                            <div style={{ fontSize: '12px', fontWeight: 600, color: '#d97706', marginBottom: '8px' }}>
                              {previewSheetData.totalRows || previewSheetData.rows.length} rows found in {previewSheetData.sheetName}
                            </div>

                            <div style={{ overflowX: 'auto', maxHeight: '250px', overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: '6px', background: '#ffffff' }}>
                              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px', textAlign: 'left' }}>
                                <thead>
                                  <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #cbd5e1' }}>
                                    <th style={{ padding: '6px 8px', borderRight: '1px solid #e2e8f0', fontWeight: 600, color: '#1e293b', whiteSpace: 'nowrap' }}>Sr No.</th>
                                    {previewSheetData.headers.map((h, i) => (
                                      <th key={i} style={{ padding: '6px 8px', borderRight: '1px solid #e2e8f0', fontWeight: 600, color: '#1e293b', whiteSpace: 'nowrap' }}>
                                        {h}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {previewSheetData.rows.length === 0 ? (
                                    <tr>
                                      <td colSpan={(previewSheetData.headers.length || 1) + 1} style={{ padding: '12px', textAlign: 'center', color: '#94a3b8' }}>
                                        No data rows found in this sheet.
                                      </td>
                                    </tr>
                                  ) : (
                                    previewSheetData.rows.slice(0, 100).map((row, idx) => (
                                      <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9', background: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                                        <td style={{ padding: '6px 8px', borderRight: '1px solid #e2e8f0', fontWeight: 500, color: '#64748b' }}>{idx + 1}</td>
                                        {previewSheetData.headers.map((h, i) => (
                                          <td key={i} style={{ padding: '6px 8px', borderRight: '1px solid #e2e8f0', color: '#334155', whiteSpace: 'nowrap', maxWidth: '150px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                            {row[h] !== undefined && row[h] !== null && String(row[h]).trim() !== '' ? String(row[h]) : <span style={{ color: '#ef4444', fontStyle: 'italic' }}>empty</span>}
                                          </td>
                                        ))}
                                      </tr>
                                    ))
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {/* SCHEDULE TRIGGER CONFIG */}
                  {activeNodeData.type === 'schedule' && (() => {
                    const sch = activeNodeData.schedule || { frequency: 'daily', time: '09:00' };
                    return (
                      <>
                        <div className="form-group-flows">
                          <label>Execution Frequency</label>
                          <CustomDropdown
                            value={sch.frequency}
                            onChange={(e) => {
                              const newFreq = e.target.value as any;
                              const userTz = sch.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
                              const todayStr = new Date().toLocaleDateString('en-CA');
                              updateSelectedNodeData({
                                schedule: {
                                  ...sch,
                                  frequency: newFreq,
                                  timezone: userTz,
                                  onceDate: sch.onceDate || todayStr,
                                  isExecuted: false,
                                  status: 'SCHEDULED'
                                }
                              });
                            }}
                            options={[
                              { value: 'relative', label: '⏱️ Relative Delay (After Last Message/Campaign)' },
                              { value: 'daily', label: 'Every Day (Fixed Time)' },
                              { value: 'weekly', label: 'Days of the Week (Fixed Time)' },
                              { value: 'monthly', label: 'Dates of the Month (Fixed Time)' },
                              { value: 'once', label: 'Once (Single Date & Time)' },
                            ]}
                          />
                        </div>

                        {sch.frequency === 'relative' ? (
                          <>
                            <div className="form-group-flows">
                              <label>Trigger Reference Event</label>
                              <CustomDropdown
                                value={sch.relativeEvent || 'last_outgoing'}
                                onChange={(e) => {
                                  updateSelectedNodeData({
                                    schedule: { ...sch, relativeEvent: e.target.value as any }
                                  });
                                }}
                                options={[
                                  { value: 'last_outgoing', label: 'Last Outgoing Message (Any CRM / Bulk)' },
                                  { value: 'campaign_sent', label: 'Bulk Campaign Message Sent' }
                                ]}
                              />
                            </div>

                            <div className="form-group-flows">
                              <label>Relative Delay Time</label>
                              <div style={{ display: 'flex', gap: '8px' }}>
                                <input
                                  type="number"
                                  min={1}
                                  value={sch.relativeAmount !== undefined ? sch.relativeAmount : 2}
                                  onChange={(e) => {
                                    const val = Math.max(1, parseInt(e.target.value || '1', 10));
                                    updateSelectedNodeData({
                                      schedule: { ...sch, relativeAmount: val }
                                    });
                                  }}
                                  style={{ width: '80px' }}
                                />
                                <div style={{ flex: 1 }}>
                                  <CustomDropdown
                                    value={sch.relativeUnit || 'hours'}
                                    onChange={(e) => {
                                      updateSelectedNodeData({
                                        schedule: { ...sch, relativeUnit: e.target.value as any }
                                      });
                                    }}
                                    options={[
                                      { value: 'minutes', label: 'Minutes' },
                                      { value: 'hours', label: 'Hours' },
                                      { value: 'days', label: 'Days' }
                                    ]}
                                  />
                                </div>
                              </div>
                              <small style={{ color: '#94a3b8', fontSize: '11px', marginTop: '4px', display: 'block' }}>
                                Each customer receives this follow-up exactly {sch.relativeAmount || 2} {sch.relativeUnit || 'hours'} after their individual message was sent.
                              </small>
                            </div>

                            <div className="form-group-flows" style={{ marginTop: '12px' }}>
                              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', cursor: 'pointer', fontSize: '12px', color: '#f1f5f9' }}>
                                <input
                                  type="checkbox"
                                  checked={sch.skipIfReplied !== false}
                                  onChange={(e) => {
                                    updateSelectedNodeData({
                                      schedule: { ...sch, skipIfReplied: e.target.checked }
                                    });
                                  }}
                                  style={{ marginTop: '2px' }}
                                />
                                <div>
                                  <span style={{ fontWeight: 600 }}>Skip if customer already replied</span>
                                  <span style={{ display: 'block', fontSize: '11px', color: '#94a3b8', marginTop: '2px' }}>
                                    Automatically cancels reminder if customer sends any message before the delay expires.
                                  </span>
                                </div>
                              </label>
                            </div>
                          </>
                        ) : sch.frequency === 'once' ? (
                          <>
                            {/* Execution Status Banner if completed */}
                            {(sch.isExecuted === true || sch.status === 'COMPLETED') && (
                              <div style={{
                                padding: '10px 12px',
                                background: 'rgba(16, 185, 129, 0.12)',
                                border: '1px solid rgba(16, 185, 129, 0.35)',
                                borderRadius: '8px',
                                marginBottom: '12px',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '6px'
                              }}>
                                <div style={{ color: '#10b981', fontWeight: 600, fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <CheckCircle2 size={15} /> Completed Execution
                                </div>
                                <div style={{ color: '#cbd5e1', fontSize: '11px', lineHeight: '1.4' }}>
                                  This schedule executed on {sch.executedAt ? new Date(sch.executedAt).toLocaleString() : `${sch.onceDate} at ${sch.time}`}.
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    updateSelectedNodeData({
                                      schedule: {
                                        ...sch,
                                        isExecuted: false,
                                        status: 'SCHEDULED'
                                      }
                                    });
                                    showToast('Schedule reactivated for execution!', 'success');
                                  }}
                                  style={{
                                    alignSelf: 'flex-start',
                                    fontSize: '11px',
                                    fontWeight: 600,
                                    padding: '4px 10px',
                                    borderRadius: '6px',
                                    background: '#8b5cf6',
                                    color: '#fff',
                                    border: 'none',
                                    cursor: 'pointer'
                                  }}
                                >
                                  🔄 Reactivate / Reschedule
                                </button>
                              </div>
                            )}

                            {/* Quick Presets */}
                            <div className="form-group-flows" style={{ marginBottom: '10px' }}>
                              <label style={{ fontSize: '11px', color: '#94a3b8', display: 'block', marginBottom: '6px' }}>
                                Quick Presets:
                              </label>
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const d = new Date(Date.now() + 2 * 3600 * 1000);
                                    const ymd = d.toLocaleDateString('en-CA');
                                    const hm = `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
                                    updateSelectedNodeData({
                                      schedule: {
                                        ...sch,
                                        onceDate: ymd,
                                        time: hm,
                                        timezone: sch.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
                                        isExecuted: false,
                                        status: 'SCHEDULED'
                                      }
                                    });
                                  }}
                                  style={{
                                    padding: '6px 8px',
                                    background: 'rgba(139, 92, 246, 0.15)',
                                    border: '1px solid rgba(139, 92, 246, 0.3)',
                                    borderRadius: '6px',
                                    color: '#c4b5fd',
                                    fontSize: '11px',
                                    fontWeight: 500,
                                    cursor: 'pointer',
                                    textAlign: 'center'
                                  }}
                                >
                                  ⚡ +2 Hours
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const d = new Date(Date.now() + 4 * 3600 * 1000);
                                    const ymd = d.toLocaleDateString('en-CA');
                                    const hm = `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
                                    updateSelectedNodeData({
                                      schedule: {
                                        ...sch,
                                        onceDate: ymd,
                                        time: hm,
                                        timezone: sch.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
                                        isExecuted: false,
                                        status: 'SCHEDULED'
                                      }
                                    });
                                  }}
                                  style={{
                                    padding: '6px 8px',
                                    background: 'rgba(139, 92, 246, 0.15)',
                                    border: '1px solid rgba(139, 92, 246, 0.3)',
                                    borderRadius: '6px',
                                    color: '#c4b5fd',
                                    fontSize: '11px',
                                    fontWeight: 500,
                                    cursor: 'pointer',
                                    textAlign: 'center'
                                  }}
                                >
                                  ⚡ +4 Hours
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const d = new Date();
                                    d.setDate(d.getDate() + 1);
                                    const ymd = d.toLocaleDateString('en-CA');
                                    updateSelectedNodeData({
                                      schedule: {
                                        ...sch,
                                        onceDate: ymd,
                                        time: '10:00',
                                        timezone: sch.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
                                        isExecuted: false,
                                        status: 'SCHEDULED'
                                      }
                                    });
                                  }}
                                  style={{
                                    padding: '6px 8px',
                                    background: 'rgba(139, 92, 246, 0.15)',
                                    border: '1px solid rgba(139, 92, 246, 0.3)',
                                    borderRadius: '6px',
                                    color: '#c4b5fd',
                                    fontSize: '11px',
                                    fontWeight: 500,
                                    cursor: 'pointer',
                                    textAlign: 'center'
                                  }}
                                >
                                  📅 Tomorrow 10 AM
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const d = new Date();
                                    d.setDate(d.getDate() + 1);
                                    const ymd = d.toLocaleDateString('en-CA');
                                    updateSelectedNodeData({
                                      schedule: {
                                        ...sch,
                                        onceDate: ymd,
                                        time: '18:00',
                                        timezone: sch.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
                                        isExecuted: false,
                                        status: 'SCHEDULED'
                                      }
                                    });
                                  }}
                                  style={{
                                    padding: '6px 8px',
                                    background: 'rgba(139, 92, 246, 0.15)',
                                    border: '1px solid rgba(139, 92, 246, 0.3)',
                                    borderRadius: '6px',
                                    color: '#c4b5fd',
                                    fontSize: '11px',
                                    fontWeight: 500,
                                    cursor: 'pointer',
                                    textAlign: 'center'
                                  }}
                                >
                                  📅 Tomorrow 6 PM
                                </button>
                              </div>
                            </div>

                            {/* Execution Date & Time */}
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                              <div className="form-group-flows">
                                <label>Date</label>
                                <input
                                  type="date"
                                  value={sch.onceDate || ''}
                                  onChange={(e) => {
                                    updateSelectedNodeData({
                                      schedule: {
                                        ...sch,
                                        onceDate: e.target.value,
                                        timezone: sch.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
                                        isExecuted: false,
                                        status: 'SCHEDULED'
                                      }
                                    });
                                  }}
                                />
                              </div>
                              <div className="form-group-flows">
                                <label>Time</label>
                                <input
                                  type="time"
                                  value={sch.time || '09:00'}
                                  onChange={(e) => {
                                    updateSelectedNodeData({
                                      schedule: {
                                        ...sch,
                                        time: e.target.value,
                                        timezone: sch.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
                                        isExecuted: false,
                                        status: 'SCHEDULED'
                                      }
                                    });
                                  }}
                                />
                              </div>
                            </div>

                            {/* Live Countdown & Timezone Info */}
                            {(() => {
                              if (!sch.onceDate || !sch.time) return null;
                              try {
                                const targetDate = new Date(`${sch.onceDate}T${sch.time}:00`);
                                const now = new Date();
                                const diffMs = targetDate.getTime() - now.getTime();
                                const isPast = diffMs < 0;
                                const diffMinutes = Math.round(Math.abs(diffMs) / 60000);
                                const diffHours = Math.floor(diffMinutes / 60);
                                const remMins = diffMinutes % 60;
                                const timeStr = diffHours > 0 ? `${diffHours}h ${remMins}m` : `${remMins}m`;

                                return (
                                  <div style={{
                                    marginTop: '8px',
                                    padding: '8px 10px',
                                    borderRadius: '6px',
                                    fontSize: '11px',
                                    background: isPast ? 'rgba(239, 68, 68, 0.1)' : 'rgba(59, 130, 246, 0.1)',
                                    border: `1px solid ${isPast ? 'rgba(239, 68, 68, 0.3)' : 'rgba(59, 130, 246, 0.3)'}`,
                                    color: isPast ? '#f87171' : '#60a5fa'
                                  }}>
                                    {isPast ? (
                                      <span>⚠️ <strong>Selected time is in the past!</strong> ({timeStr} ago) Please pick a future time.</span>
                                    ) : (
                                      <span>⏱️ <strong>Trigger in ~{timeStr}</strong> ({targetDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} at {sch.time})</span>
                                    )}
                                    <div style={{ color: '#94a3b8', marginTop: '4px', fontSize: '10px' }}>
                                      Timezone: <span style={{ color: '#c084fc', fontWeight: 600 }}>{sch.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata'}</span>
                                    </div>
                                  </div>
                                );
                              } catch {
                                return null;
                              }
                            })()}
                          </>
                        ) : (
                          <>
                            <div className="form-group-flows">
                              <label>Time to Trigger (HH:MM)</label>
                              <input
                                type="time"
                                value={sch.time || '09:00'}
                                onChange={(e) => {
                                  updateSelectedNodeData({
                                    schedule: {
                                      ...sch,
                                      time: e.target.value,
                                      timezone: sch.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata'
                                    }
                                  });
                                }}
                              />
                            </div>
                            <div style={{ fontSize: '10px', color: '#94a3b8', marginTop: '-4px', marginBottom: '8px' }}>
                              Timezone: <span style={{ color: '#c084fc', fontWeight: 600 }}>{sch.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata'}</span>
                            </div>
                          </>
                        )}

                        {sch.frequency === 'weekly' && (
                          <div className="form-group-flows">
                            <label>Days of the Week</label>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px', marginTop: '6px' }}>
                              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((dayName, idx) => {
                                const activeDays = sch.days || [];
                                const checked = activeDays.includes(idx);
                                return (
                                  <label key={dayName} style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', cursor: 'pointer' }}>
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={(e) => {
                                        let nextDays = [...activeDays];
                                        if (e.target.checked) {
                                          nextDays.push(idx);
                                        } else {
                                          nextDays = nextDays.filter((d) => d !== idx);
                                        }
                                        updateSelectedNodeData({
                                          schedule: { ...sch, days: nextDays.sort() }
                                        });
                                      }}
                                    />
                                    {dayName}
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {sch.frequency === 'monthly' && (
                          <div className="form-group-flows">
                            <label>Dates of the Month (Comma separated: e.g. 1, 15, 30)</label>
                            <input
                              type="text"
                              placeholder="e.g. 1, 15, 30"
                              value={(sch.dates || []).join(', ')}
                              onChange={(e) => {
                                const parsed = e.target.value
                                  .split(',')
                                  .map((x) => parseInt(x.trim(), 10))
                                  .filter((x) => !isNaN(x) && x >= 1 && x <= 31);
                                updateSelectedNodeData({
                                  schedule: { ...sch, dates: parsed }
                                });
                              }}
                            />
                          </div>
                        )}
                      </>
                    );
                  })()}

                  {/* SELECT LEADS FILTER CONFIG */}
                  {activeNodeData.type === 'select_leads' && (() => {
                    const filter = activeNodeData.leadsFilter || { field: 'status', operator: 'equals', value: 'Initial' };
                    const statuses = [
                      'Initial', 'Follow up', 'Active', 'Booked', 'Disputed',
                      'Waiting Information', 'Partial Payment Received', 'Site Visit', 'Payment Pending'
                    ];
                    return (
                      <>
                        <div className="form-group-flows">
                          <label>Lead Field to Filter</label>
                          <CustomDropdown
                            value={filter.field || 'status'}
                            onChange={(e) => {
                              updateSelectedNodeData({
                                leadsFilter: { ...filter, field: e.target.value }
                              });
                            }}
                            options={[
                              { value: 'status', label: 'Lead Status (CRM)' },
                              { value: 'tags', label: 'Contact Tags' },
                              { value: 'label', label: 'Contact Custom Field (Label)' }
                            ]}
                          />
                        </div>

                        <div className="form-group-flows">
                          <label>Operator</label>
                          <CustomDropdown
                            value={filter.operator || 'equals'}
                            onChange={(e) => {
                              updateSelectedNodeData({
                                leadsFilter: { ...filter, operator: e.target.value as any }
                              });
                            }}
                            options={[
                              { value: 'equals', label: 'Equals' },
                              { value: 'not_equals', label: 'Does Not Equal' },
                              { value: 'contains', label: 'Contains' },
                              { value: 'not_contains', label: 'Does Not Contain' }
                            ]}
                          />
                        </div>

                        <div className="form-group-flows">
                          <label>Filter Value</label>
                          {filter.field === 'status' ? (
                            <CustomDropdown
                              value={filter.value || 'Initial'}
                              onChange={(e) => {
                                updateSelectedNodeData({
                                  leadsFilter: { ...filter, value: e.target.value }
                                });
                              }}
                              options={statuses.map(st => ({ value: st, label: st }))}
                            />
                          ) : (
                            <input
                              type="text"
                              placeholder={filter.field === 'label' ? "e.g. new customer, Customer" : "e.g. VIP, Bulk Lead"}
                              value={filter.value || ''}
                              onChange={(e) => {
                                updateSelectedNodeData({
                                  leadsFilter: { ...filter, value: e.target.value }
                                });
                              }}
                            />
                          )}
                        </div>
                      </>
                    );
                  })()}

                  {/* TEMPLATE NODE CONFIG */}
                  {activeNodeData.type === 'template' && (() => {
                    const activeTemplateId = activeNodeData.templateId || '';
                    const matchedTemplate = templates.find((t) => t._id === activeTemplateId || t.templateId === activeTemplateId);

                    const headerType = (
                      matchedTemplate?.header?.type || 
                      matchedTemplate?.header?.format || 
                      (matchedTemplate?.components?.find((c: any) => c.type === 'HEADER')?.format) || 
                      ''
                    ).toUpperCase();

                    const isMediaHeader = ['IMAGE', 'DOCUMENT', 'VIDEO', 'AUDIO'].includes(headerType);
                    const fileAccept = headerType === 'IMAGE'
                      ? '.png,.jpg,.jpeg,.webp'
                      : headerType === 'VIDEO'
                      ? '.mp4,.3gp,.mov'
                      : headerType === 'AUDIO'
                      ? '.mp3,.ogg,.aac,.m4a,.wav,.amr'
                      : '.pdf,.doc,.docx,.xls,.xlsx,.txt,.csv';

                    const formatHint = headerType === 'IMAGE'
                      ? 'PNG, JPG, WEBP (Max 20MB)'
                      : headerType === 'VIDEO'
                      ? 'MP4, 3GP (H.264, Max 16MB)'
                      : headerType === 'AUDIO'
                      ? 'MP3, OGG, AAC, AMR (Max 16MB)'
                      : 'PDF, DOC, DOCX, XLS (Max 100MB)';

                    const currentMediaUrl = activeNodeData.headerParam || activeNodeData.mediaUrl || '';
                    const hasUploadedMedia = !!currentMediaUrl;

                    const bodyText = matchedTemplate?.body || '';
                    const rawMatches = bodyText.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [];
                    const placeholders: string[] = Array.from(new Set(rawMatches.map((m: string) => m.replace(/[{}]/g, '').trim())));

                    return (
                      <>
                        <div className="form-group-flows">
                          <label>Select WhatsApp Template</label>
                          <CustomDropdown
                            value={activeTemplateId}
                            onChange={(e) => {
                              const selectedId = e.target.value;
                              const t = templates.find((x) => x._id === selectedId);
                              const isDifferent = selectedId !== activeTemplateId;
                              updateSelectedNodeData({
                                templateId: selectedId,
                                templateName: t ? t.name : '',
                                templateParams: {}, // reset param mapping
                                ...(isDifferent ? { headerParam: '', mediaUrl: '', headerFileName: '', mediaType: undefined } : {})
                              });
                            }}
                            placeholder="[ Select Template ]"
                            options={[
                              { value: '', label: '[ Select Template ]' },
                              ...templates.map(t => ({ value: t._id, label: `${t.name} (${t.type})` }))
                            ]}
                          />
                        </div>

                        {matchedTemplate && (
                          <div style={{ background: 'rgba(30,77,59,0.05)', padding: '10px', borderRadius: '8px', border: '1px solid rgba(30,77,59,0.12)', marginBottom: '12px' }}>
                            <label style={{ fontSize: '10px', textTransform: 'uppercase', color: '#475569', marginBottom: '4px', display: 'block', fontWeight: 600, letterSpacing: '0.5px' }}>Template Body Preview</label>
                            <p style={{ fontSize: '11px', color: '#334155', margin: 0, whiteSpace: 'pre-wrap', lineHeight: '1.5' }}>{matchedTemplate.body}</p>
                          </div>
                        )}

                        {matchedTemplate?.header?.type === 'TEXT' && (
                          <div className="form-group-flows">
                            <label>Header Parameter Value</label>
                            <input
                              type="text"
                              placeholder="e.g. dynamic text or variable"
                              value={activeNodeData.headerParam || ''}
                              onChange={(e) => {
                                updateSelectedNodeData({ headerParam: e.target.value });
                              }}
                            />
                          </div>
                        )}

                        {isMediaHeader && (
                          <div className="form-group-flows" style={{ marginBottom: '14px' }}>
                            <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                              <span>Template {headerType} Header File</span>
                              <span style={{ fontSize: '10px', color: '#00a884', fontWeight: 600, background: 'rgba(0,168,132,0.1)', padding: '2px 6px', borderRadius: '4px' }}>
                                REQUIRED BY META
                              </span>
                            </label>

                            <input
                              type="file"
                              ref={templateFileInputRef}
                              style={{ display: 'none' }}
                              accept={fileAccept}
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) {
                                  handleTemplateMediaFileUpload(f, headerType);
                                  e.target.value = '';
                                }
                              }}
                            />

                            {hasUploadedMedia ? (
                              <div style={{
                                background: '#f0fdf4',
                                borderRadius: '10px',
                                border: '1px solid #86efac',
                                padding: '12px',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '10px',
                                boxShadow: '0 1px 4px rgba(22,163,74,0.08)'
                              }}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <CheckCircle2 size={15} style={{ color: '#16a34a' }} />
                                    <span style={{ fontSize: '11px', fontWeight: 700, color: '#15803d' }}>
                                      File Saved on Server (Permanently Reusable)
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      updateSelectedNodeData({ headerParam: '', mediaUrl: '', headerFileName: '', mediaType: undefined });
                                    }}
                                    title="Remove this media attachment"
                                    style={{
                                      background: 'transparent',
                                      border: 'none',
                                      color: '#ef4444',
                                      cursor: 'pointer',
                                      padding: '3px 6px',
                                      borderRadius: '4px',
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '3px',
                                      fontSize: '11px'
                                    }}
                                  >
                                    <Trash2 size={13} /> Remove
                                  </button>
                                </div>

                                {headerType === 'IMAGE' && (
                                  <div style={{
                                    width: '100%',
                                    height: '120px',
                                    borderRadius: '6px',
                                    overflow: 'hidden',
                                    background: '#ffffff',
                                    border: '1px solid #bbf7d0',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center'
                                  }}>
                                    <img
                                      src={currentMediaUrl}
                                      alt="Header attachment preview"
                                      style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                                      onError={(e) => {
                                        (e.target as HTMLElement).style.display = 'none';
                                      }}
                                    />
                                  </div>
                                )}

                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#ffffff', padding: '8px 10px', borderRadius: '6px', border: '1px solid #dcfce7' }}>
                                  <div style={{
                                    width: '28px',
                                    height: '28px',
                                    borderRadius: '6px',
                                    background: headerType === 'IMAGE' ? '#e0f2fe' : (headerType === 'VIDEO' ? '#fce7f3' : '#fef3c7'),
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    color: headerType === 'IMAGE' ? '#0284c7' : (headerType === 'VIDEO' ? '#db2777' : '#d97706')
                                  }}>
                                    {headerType === 'IMAGE' && <Image size={15} />}
                                    {headerType === 'VIDEO' && <Video size={15} />}
                                    {headerType === 'AUDIO' && <Music size={15} />}
                                    {headerType === 'DOCUMENT' && <File size={15} />}
                                  </div>
                                  <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ fontSize: '11.5px', fontWeight: 600, color: '#1e293b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                      {activeNodeData.headerFileName || 'Template Header File'}
                                    </div>
                                    <div style={{ fontSize: '10px', color: '#64748b' }}>
                                      Saved in flow MongoDB • Reused for every customer contact
                                    </div>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => templateFileInputRef.current?.click()}
                                  style={{
                                    background: '#ffffff',
                                    border: '1px solid #86efac',
                                    color: '#15803d',
                                    fontSize: '11px',
                                    fontWeight: 600,
                                    padding: '6px 12px',
                                    borderRadius: '6px',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: '6px'
                                  }}
                                >
                                  <RefreshCw size={12} /> Replace with New File
                                </button>
                              </div>
                            ) : (
                              <div style={{
                                background: '#f8fafc',
                                border: '2px dashed #cbd5e1',
                                borderRadius: '10px',
                                padding: '16px 14px',
                                textAlign: 'center'
                              }}>
                                <div style={{
                                  width: '38px',
                                  height: '38px',
                                  borderRadius: '50%',
                                  background: '#e2e8f0',
                                  color: '#475569',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  margin: '0 auto 8px'
                                }}>
                                  <Upload size={18} />
                                </div>

                                <div style={{ fontSize: '12px', fontWeight: 600, color: '#1e293b', marginBottom: '3px' }}>
                                  Upload {headerType} Header
                                </div>
                                <div style={{ fontSize: '10.5px', color: '#64748b', marginBottom: '12px', lineHeight: '1.4' }}>
                                  {formatHint}
                                  <br />
                                  <span style={{ color: '#059669', fontWeight: 500 }}>
                                    Upload once — stored on server & reused forever across all runs
                                  </span>
                                </div>

                                {isUploadingTemplateMedia || isImportingRemoteUrl ? (
                                  <div style={{ marginTop: '8px', padding: '0 12px' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#00a884', fontWeight: 600, marginBottom: '4px' }}>
                                      <span>Saving file to server...</span>
                                      <span>{templateMediaProgress}%</span>
                                    </div>
                                    <div style={{ width: '100%', height: '6px', background: '#e2e8f0', borderRadius: '3px', overflow: 'hidden' }}>
                                      <div style={{ width: `${templateMediaProgress}%`, height: '100%', background: '#00a884', transition: 'width 0.3s ease' }} />
                                    </div>
                                  </div>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => templateFileInputRef.current?.click()}
                                      style={{
                                        background: '#00a884',
                                        color: '#ffffff',
                                        border: 'none',
                                        borderRadius: '6px',
                                        padding: '7px 16px',
                                        fontSize: '12px',
                                        fontWeight: 600,
                                        cursor: 'pointer',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '6px',
                                        boxShadow: '0 2px 6px rgba(0, 168, 132, 0.25)'
                                      }}
                                    >
                                      <Upload size={13} /> Select {headerType} from Device
                                    </button>

                                    <div style={{ margin: '12px 0 8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                      <div style={{ flex: 1, height: '1px', background: '#e2e8f0' }} />
                                      <span style={{ fontSize: '10px', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.5px' }}>or import from URL</span>
                                      <div style={{ flex: 1, height: '1px', background: '#e2e8f0' }} />
                                    </div>

                                    <div style={{ display: 'flex', gap: '6px' }}>
                                      <input
                                        type="url"
                                        placeholder="https://example.com/file.png"
                                        value={templateRemoteUrlInput}
                                        onChange={(e) => setTemplateRemoteUrlInput(e.target.value)}
                                        style={{
                                          flex: 1,
                                          padding: '6px 8px',
                                          fontSize: '11px',
                                          borderRadius: '6px',
                                          border: '1px solid #cbd5e1'
                                        }}
                                      />
                                      <button
                                        type="button"
                                        onClick={() => handleTemplateRemoteUrlImport(headerType)}
                                        disabled={!templateRemoteUrlInput.trim()}
                                        style={{
                                          background: '#0284c7',
                                          color: '#ffffff',
                                          border: 'none',
                                          borderRadius: '6px',
                                          padding: '6px 10px',
                                          fontSize: '11px',
                                          fontWeight: 600,
                                          cursor: templateRemoteUrlInput.trim() ? 'pointer' : 'not-allowed',
                                          opacity: templateRemoteUrlInput.trim() ? 1 : 0.6
                                        }}
                                      >
                                        Save
                                      </button>
                                    </div>
                                  </>
                                )}

                                {templateMediaError && (
                                  <div style={{ marginTop: '8px', color: '#ef4444', fontSize: '11px', fontWeight: 500 }}>
                                    ⚠️ {templateMediaError}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {placeholders.length > 0 && (
                          <div className="form-group-flows" style={{ marginTop: '12px' }}>
                            <label style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                              Map variables to placeholders
                            </label>
                            {placeholders.map((keyName) => {
                              const currentParams = activeNodeData.templateParams || {};
                              const currentVal = currentParams[keyName] || '';
                              return (
                                <div key={keyName} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                                  <span style={{ fontSize: '12px', color: '#334155', fontWeight: 500 }}>{`{{${keyName}}}`}</span>
                                  <CustomDropdown
                                    value={currentVal}
                                    onChange={(e) => {
                                      const nextParams = { ...currentParams, [keyName]: e.target.value };
                                      updateSelectedNodeData({ templateParams: nextParams });
                                    }}
                                    placeholder="[ None - Empty ]"
                                    style={{ fontSize: '12px', width: '185px', padding: '5px 10px' }}
                                    options={[
                                      { value: '', label: '[ None - Empty ]' },
                                      ...getAvailableVariables().map(v => ({ value: v, label: `{${v}}` }))
                                    ]}
                                  />
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </>
                    );
                  })()}

                  {/* CATALOG NODE CONFIG */}
                  {activeNodeData.type === 'catalog' && (() => {
                    const catalogType = activeNodeData.catalogType || 'SINGLE';
                    const catalogProducts = activeNodeData.catalogProducts || [];
                    const selectedSingleProd = activeNodeData.catalogProduct;

                    return (
                      <>
                        <div className="form-group-flows">
                          <label style={{ fontSize: '12px', fontWeight: 600 }}>Catalog Message Type</label>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '6px' }}>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', cursor: 'pointer', padding: '6px 10px', background: catalogType === 'SINGLE' ? 'rgba(16, 185, 129, 0.12)' : 'transparent', border: '1px solid ' + (catalogType === 'SINGLE' ? '#10b981' : 'rgba(0,0,0,0.1)'), borderRadius: '8px' }}>
                              <input
                                type="radio"
                                name="catalogType"
                                checked={catalogType === 'SINGLE'}
                                onChange={() => updateSelectedNodeData({ catalogType: 'SINGLE' })}
                              />
                              <div>
                                <strong>📦 Single Product (SPM)</strong>
                                <div style={{ fontSize: '10px', color: '#64748b' }}>Send 1 product card with buy button</div>
                              </div>
                            </label>

                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', cursor: 'pointer', padding: '6px 10px', background: catalogType === 'MULTI' ? 'rgba(16, 185, 129, 0.12)' : 'transparent', border: '1px solid ' + (catalogType === 'MULTI' ? '#10b981' : 'rgba(0,0,0,0.1)'), borderRadius: '8px' }}>
                              <input
                                type="radio"
                                name="catalogType"
                                checked={catalogType === 'MULTI'}
                                onChange={() => updateSelectedNodeData({ catalogType: 'MULTI' })}
                              />
                              <div>
                                <strong>📚 Multi-Product List (MPM)</strong>
                                <div style={{ fontSize: '10px', color: '#64748b' }}>Send section list with multiple products</div>
                              </div>
                            </label>

                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', cursor: 'pointer', padding: '6px 10px', background: catalogType === 'CAROUSEL' ? 'rgba(16, 185, 129, 0.12)' : 'transparent', border: '1px solid ' + (catalogType === 'CAROUSEL' ? '#10b981' : 'rgba(0,0,0,0.1)'), borderRadius: '8px' }}>
                              <input
                                type="radio"
                                name="catalogType"
                                checked={catalogType === 'CAROUSEL'}
                                onChange={() => updateSelectedNodeData({ catalogType: 'CAROUSEL' })}
                              />
                              <div>
                                <strong>🎠 Product Carousel</strong>
                                <div style={{ fontSize: '10px', color: '#64748b' }}>Send swipeable cards of products</div>
                              </div>
                            </label>
                          </div>
                        </div>

                        <div className="form-group-flows">
                          <label>Header Title</label>
                          <input
                            type="text"
                            placeholder="e.g. Our Featured Collection"
                            value={activeNodeData.headerText || ''}
                            onChange={(e) => updateSelectedNodeData({ headerText: e.target.value })}
                          />
                        </div>

                        <div className="form-group-flows">
                          <label>Body Description</label>
                          <textarea
                            placeholder="e.g. Check out our amazing product lineup below!"
                            value={activeNodeData.text || ''}
                            onChange={(e) => updateSelectedNodeData({ text: e.target.value })}
                            rows={2}
                          />
                        </div>

                        <div className="form-group-flows">
                          <label>Footer Text</label>
                          <input
                            type="text"
                            placeholder="e.g. Tap View to order directly"
                            value={activeNodeData.footerText || ''}
                            onChange={(e) => updateSelectedNodeData({ footerText: e.target.value })}
                          />
                        </div>

                        {catalogType === 'MULTI' && (
                          <div className="form-group-flows">
                            <label>Section Header Title</label>
                            <input
                              type="text"
                              placeholder="e.g. Featured Items"
                              value={activeNodeData.catalogSectionTitle || ''}
                              onChange={(e) => updateSelectedNodeData({ catalogSectionTitle: e.target.value })}
                            />
                          </div>
                        )}

                        {/* PRODUCT SELECTION UI */}
                        <div className="form-group-flows" style={{ marginTop: '12px', borderTop: '1px solid rgba(0,0,0,0.08)', paddingTop: '12px' }}>
                          <label style={{ fontSize: '12px', fontWeight: 600, color: '#10b981', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <ShoppingBag size={14} />
                            {catalogType === 'SINGLE' ? 'Select 1 Product' : `Select Products (${catalogProducts.length} chosen)`}
                          </label>

                          {isLoadingProducts ? (
                            <div style={{ fontSize: '11px', color: '#64748b', fontStyle: 'italic', padding: '8px' }}>
                              Loading catalog products...
                            </div>
                          ) : syncedProducts.length === 0 ? (
                            <div style={{ fontSize: '11px', color: '#ef4444', background: 'rgba(239, 68, 68, 0.08)', padding: '8px', borderRadius: '6px', marginTop: '6px' }}>
                              No synced catalog products found. Please sync products under Catalog tab first.
                            </div>
                          ) : (
                            <div style={{ maxHeight: '220px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '8px' }}>
                              {syncedProducts.map((p) => {
                                const pId = p._id || p.id;
                                const pSku = p.retailerId || p.retailer_id || pId;
                                const isSelected = catalogType === 'SINGLE'
                                  ? selectedSingleProd?.id === pId || selectedSingleProd?.retailer_id === pSku || selectedSingleProd?.retailerId === pSku
                                  : catalogProducts.some((item: any) => item.id === pId || item.retailer_id === pSku || item.retailerId === pSku);

                                return (
                                  <div
                                    key={pId || pSku}
                                    onClick={() => {
                                      const prodObj = {
                                        id: pId,
                                        retailer_id: pSku,
                                        retailerId: pSku,
                                        name: p.name || p.title || '',
                                        price: p.price || '',
                                        image_url: p.imageUrl || p.image_url || ''
                                      };

                                      if (catalogType === 'SINGLE') {
                                        updateSelectedNodeData({ catalogProduct: prodObj });
                                      } else {
                                        let nextList = [...catalogProducts];
                                        const existIdx = nextList.findIndex((x: any) => x.id === prodObj.id || x.retailer_id === prodObj.retailer_id || x.retailerId === prodObj.retailerId);
                                        if (existIdx >= 0) {
                                          nextList.splice(existIdx, 1);
                                        } else {
                                          nextList.push(prodObj);
                                        }
                                        updateSelectedNodeData({ catalogProducts: nextList });
                                      }
                                    }}
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '10px',
                                      padding: '6px 10px',
                                      borderRadius: '8px',
                                      cursor: 'pointer',
                                      border: '1px solid ' + (isSelected ? '#10b981' : 'rgba(0,0,0,0.08)'),
                                      background: isSelected ? 'rgba(16, 185, 129, 0.08)' : '#fff',
                                      transition: 'all 0.15s ease'
                                    }}
                                  >
                                    <input
                                      type={catalogType === 'SINGLE' ? 'radio' : 'checkbox'}
                                      checked={isSelected}
                                      onChange={() => {}}
                                      style={{ cursor: 'pointer' }}
                                    />
                                    {p.image_url || p.imageUrl ? (
                                      <img src={p.image_url || p.imageUrl} alt="" style={{ width: 28, height: 28, borderRadius: 4, objectFit: 'cover' }} />
                                    ) : (
                                      <div style={{ width: 28, height: 28, borderRadius: 4, background: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12 }}>🛍️</div>
                                    )}
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                      <div style={{ fontSize: '11.5px', fontWeight: 600, color: '#1e293b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                        {p.name || p.title}
                                      </div>
                                      <div style={{ fontSize: '10px', color: '#64748b' }}>
                                        {p.price ? `₹${p.price}` : p.retailer_id}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </>
                    );
                  })()}

                  {/* PRODUCT SET NODE CONFIG */}
                  {activeNodeData.type === 'product_set' && (
                    <>
                      <div className="form-group-flows">
                        <label>Select Product Set (From Meta Catalog) *</label>
                        {isLoadingProductSets ? (
                          <div style={{ fontSize: '12px', color: '#64748b' }}>Loading Product Sets...</div>
                        ) : (
                          <CustomDropdown
                            value={activeNodeData.productSetId || ''}
                            onChange={(e) => {
                              const setId = e.target.value;
                              const matched = syncedProductSets.find((s: any) => s._id === setId || s.metaProductSetId === setId);
                              updateSelectedNodeData({
                                productSetId: setId,
                                productSetName: matched ? matched.name : '',
                                sectionTitle: matched ? matched.name : 'Collection Items'
                              });
                            }}
                            placeholder="-- Choose Product Set --"
                            options={[
                              { value: '', label: '-- Choose Product Set --' },
                              ...syncedProductSets.map((s: any) => ({
                                value: s._id,
                                label: `${s.name} (${s.productCount || 0} items)`
                              }))
                            ]}
                          />
                        )}
                      </div>

                      <div className="form-group-flows">
                        <label>Header Title</label>
                        <input
                          type="text"
                          placeholder="e.g. Featured Collection"
                          value={activeNodeData.headerText || ''}
                          onChange={(e) => updateSelectedNodeData({ headerText: e.target.value })}
                        />
                      </div>

                      <div className="form-group-flows">
                        <label>Body Description</label>
                        <textarea
                          placeholder="e.g. Browse items in this collection:"
                          value={activeNodeData.text || ''}
                          onChange={(e) => updateSelectedNodeData({ text: e.target.value })}
                          rows={2}
                        />
                      </div>

                      <div className="form-group-flows">
                        <label>Footer Text</label>
                        <input
                          type="text"
                          placeholder="e.g. Tap View Collection"
                          value={activeNodeData.footerText || ''}
                          onChange={(e) => updateSelectedNodeData({ footerText: e.target.value })}
                        />
                      </div>

                      <div className="form-group-flows">
                        <label>Section Title</label>
                        <input
                          type="text"
                          placeholder="e.g. Collection Items"
                          value={activeNodeData.sectionTitle || ''}
                          onChange={(e) => updateSelectedNodeData({ sectionTitle: e.target.value })}
                        />
                      </div>
                    </>
                  )}

                  {/* HTTP REQUEST NODE CONFIG */}
                  {activeNodeData.type === 'http_request' && (() => {
                    const method = activeNodeData.httpMethod || 'GET';
                    const authType = activeNodeData.httpAuthType || 'none';
                    const sendQueryParams = activeNodeData.httpSendQueryParams || false;
                    const queryParams = activeNodeData.httpQueryParams || [];
                    const sendHeaders = activeNodeData.httpSendHeaders || false;
                    const headersList = activeNodeData.httpHeaders || [];
                    const sendBody = activeNodeData.httpSendBody !== false;
                    const contentType = activeNodeData.httpContentType || 'JSON';
                    const specifyBody = activeNodeData.httpSpecifyBody || 'JSON';
                    const bodyJson = activeNodeData.httpBodyJson || '';

                    return (
                      <>
                        {/* Execute Step Button */}
                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '8px' }}>
                          <button
                            type="button"
                            className="btn-primary-flows"
                            disabled={isTestingHttp || !activeNodeData.httpUrl}
                            onClick={() => handleRunTestHttp(activeNodeData)}
                            style={{
                              padding: '6px 14px',
                              fontSize: '12px',
                              fontWeight: 600,
                              backgroundColor: '#ef4444',
                              color: '#ffffff',
                              borderRadius: '6px',
                              border: 'none',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '6px'
                            }}
                          >
                            {isTestingHttp ? <RefreshCw size={14} className="animate-spin" /> : <Play size={14} />}
                            {isTestingHttp ? 'Executing step...' : 'Execute step'}
                          </button>
                        </div>

                        {/* Method */}
                        <div className="form-group-flows">
                          <label>Method</label>
                          <CustomDropdown
                            value={method}
                            onChange={(e) => updateSelectedNodeData({ httpMethod: e.target.value as any })}
                            options={[
                              { value: 'GET', label: 'GET' },
                              { value: 'POST', label: 'POST' },
                              { value: 'PUT', label: 'PUT' },
                              { value: 'DELETE', label: 'DELETE' },
                              { value: 'PATCH', label: 'PATCH' }
                            ]}
                          />
                        </div>

                        {/* URL */}
                        <div className="form-group-flows">
                          <label>URL *</label>
                          <input
                            type="url"
                            placeholder="http://example.com/api"
                            value={activeNodeData.httpUrl || ''}
                            onChange={(e) => updateSelectedNodeData({ httpUrl: e.target.value })}
                          />
                          <small style={{ fontSize: '10px', color: '#64748b' }}>Supports variables: e.g. https://api.com/users/{"{{wa_phone}}"}</small>
                        </div>

                        {/* Authentication */}
                        <div className="form-group-flows">
                          <label>Authentication</label>
                          <CustomDropdown
                            value={authType}
                            onChange={(e) => updateSelectedNodeData({ httpAuthType: e.target.value as any })}
                            options={[
                              { value: 'none', label: 'None' },
                              { value: 'basic', label: 'Basic Auth' },
                              { value: 'bearer', label: 'Bearer Token' },
                              { value: 'custom_header', label: 'Custom Header' }
                            ]}
                          />
                        </div>

                        {authType === 'basic' && (
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <input
                              type="text"
                              placeholder="Username"
                              value={activeNodeData.httpAuthUsername || ''}
                              onChange={(e) => updateSelectedNodeData({ httpAuthUsername: e.target.value })}
                            />
                            <input
                              type="password"
                              placeholder="Password"
                              value={activeNodeData.httpAuthPassword || ''}
                              onChange={(e) => updateSelectedNodeData({ httpAuthPassword: e.target.value })}
                            />
                          </div>
                        )}

                        {authType === 'bearer' && (
                          <div className="form-group-flows">
                            <input
                              type="text"
                              placeholder="Bearer Token"
                              value={activeNodeData.httpAuthToken || ''}
                              onChange={(e) => updateSelectedNodeData({ httpAuthToken: e.target.value })}
                            />
                          </div>
                        )}

                        {authType === 'custom_header' && (
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <input
                              type="text"
                              placeholder="Header Name"
                              value={activeNodeData.httpCustomHeaderName || ''}
                              onChange={(e) => updateSelectedNodeData({ httpCustomHeaderName: e.target.value })}
                            />
                            <input
                              type="text"
                              placeholder="Header Value"
                              value={activeNodeData.httpCustomHeaderValue || ''}
                              onChange={(e) => updateSelectedNodeData({ httpCustomHeaderValue: e.target.value })}
                            />
                          </div>
                        )}

                        {/* Send Query Parameters Toggle */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '10px' }}>
                          <label style={{ fontSize: '12px', fontWeight: 600 }}>Send Query Parameters</label>
                          <input
                            type="checkbox"
                            checked={sendQueryParams}
                            onChange={(e) => updateSelectedNodeData({ httpSendQueryParams: e.target.checked })}
                          />
                        </div>
                        {sendQueryParams && (
                          <div style={{ background: '#f8fafc', padding: '10px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                            {queryParams.map((q, idx) => (
                              <div key={idx} style={{ display: 'flex', gap: '6px', marginBottom: '6px' }}>
                                <input
                                  type="text"
                                  placeholder="Key"
                                  value={q.key}
                                  onChange={(e) => {
                                    const nextQ = [...queryParams];
                                    nextQ[idx].key = e.target.value;
                                    updateSelectedNodeData({ httpQueryParams: nextQ });
                                  }}
                                  style={{ flex: 1, fontSize: '11px' }}
                                />
                                <input
                                  type="text"
                                  placeholder="Value"
                                  value={q.value}
                                  onChange={(e) => {
                                    const nextQ = [...queryParams];
                                    nextQ[idx].value = e.target.value;
                                    updateSelectedNodeData({ httpQueryParams: nextQ });
                                  }}
                                  style={{ flex: 1, fontSize: '11px' }}
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextQ = queryParams.filter((_, i) => i !== idx);
                                    updateSelectedNodeData({ httpQueryParams: nextQ });
                                  }}
                                  style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}
                                >
                                  <X size={14} />
                                </button>
                              </div>
                            ))}
                            <button
                              type="button"
                              onClick={() => {
                                updateSelectedNodeData({ httpQueryParams: [...queryParams, { key: '', value: '' }] });
                              }}
                              style={{ fontSize: '11px', color: '#2563eb', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600 }}
                            >
                              + Add Query Parameter
                            </button>
                          </div>
                        )}

                        {/* Send Headers Toggle */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '10px' }}>
                          <label style={{ fontSize: '12px', fontWeight: 600 }}>Send Headers</label>
                          <input
                            type="checkbox"
                            checked={sendHeaders}
                            onChange={(e) => updateSelectedNodeData({ httpSendHeaders: e.target.checked })}
                          />
                        </div>
                        {sendHeaders && (
                          <div style={{ background: '#f8fafc', padding: '10px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                            {headersList.map((h, idx) => (
                              <div key={idx} style={{ display: 'flex', gap: '6px', marginBottom: '6px' }}>
                                <input
                                  type="text"
                                  placeholder="Header Name"
                                  value={h.key}
                                  onChange={(e) => {
                                    const nextH = [...headersList];
                                    nextH[idx].key = e.target.value;
                                    updateSelectedNodeData({ httpHeaders: nextH });
                                  }}
                                  style={{ flex: 1, fontSize: '11px' }}
                                />
                                <input
                                  type="text"
                                  placeholder="Header Value"
                                  value={h.value}
                                  onChange={(e) => {
                                    const nextH = [...headersList];
                                    nextH[idx].value = e.target.value;
                                    updateSelectedNodeData({ httpHeaders: nextH });
                                  }}
                                  style={{ flex: 1, fontSize: '11px' }}
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextH = headersList.filter((_, i) => i !== idx);
                                    updateSelectedNodeData({ httpHeaders: nextH });
                                  }}
                                  style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}
                                >
                                  <X size={14} />
                                </button>
                              </div>
                            ))}
                            <button
                              type="button"
                              onClick={() => {
                                updateSelectedNodeData({ httpHeaders: [...headersList, { key: '', value: '' }] });
                              }}
                              style={{ fontSize: '11px', color: '#2563eb', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600 }}
                            >
                              + Add Header
                            </button>
                          </div>
                        )}

                        {/* Send Body Toggle */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '10px' }}>
                          <label style={{ fontSize: '12px', fontWeight: 600 }}>Send Body</label>
                          <input
                            type="checkbox"
                            checked={sendBody}
                            onChange={(e) => updateSelectedNodeData({ httpSendBody: e.target.checked })}
                          />
                        </div>

                        {sendBody && (
                          <>
                            <div className="form-group-flows">
                              <label>Body Content Type</label>
                              <CustomDropdown
                                value={contentType}
                                onChange={(e) => updateSelectedNodeData({ httpContentType: e.target.value as any })}
                                options={[
                                  { value: 'JSON', label: 'JSON' },
                                  { value: 'Form-Urlencoded', label: 'Form-Urlencoded' },
                                  { value: 'Raw', label: 'Raw Text' }
                                ]}
                              />
                            </div>

                            <div className="form-group-flows">
                              <label>Specify Body</label>
                              <CustomDropdown
                                value={specifyBody}
                                onChange={(e) => updateSelectedNodeData({ httpSpecifyBody: e.target.value as any })}
                                options={[
                                  { value: 'JSON', label: 'Using JSON' },
                                  { value: 'Fields', label: 'Using Fields Below' }
                                ]}
                              />
                            </div>

                            {specifyBody === 'JSON' ? (
                              <div className="form-group-flows">
                                <label>JSON Payload</label>
                                <textarea
                                  rows={5}
                                  style={{ fontFamily: 'monospace', fontSize: '11px', background: '#0f172a', color: '#f8fafc', padding: '8px' }}
                                  value={bodyJson}
                                  onChange={(e) => updateSelectedNodeData({ httpBodyJson: e.target.value })}
                                  placeholder={`{\n  "phone": "{{wa_phone}}",\n  "name": "{{wa_name}}"\n}`}
                                />
                              </div>
                            ) : (
                              <div style={{ background: '#f8fafc', padding: '10px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                                {(activeNodeData.httpBodyFields || []).map((f, idx) => (
                                  <div key={idx} style={{ display: 'flex', gap: '6px', marginBottom: '6px' }}>
                                    <input
                                      type="text"
                                      placeholder="Field Name"
                                      value={f.key}
                                      onChange={(e) => {
                                        const nextF = [...(activeNodeData.httpBodyFields || [])];
                                        nextF[idx].key = e.target.value;
                                        updateSelectedNodeData({ httpBodyFields: nextF });
                                      }}
                                      style={{ flex: 1, fontSize: '11px' }}
                                    />
                                    <input
                                      type="text"
                                      placeholder="Value"
                                      value={f.value}
                                      onChange={(e) => {
                                        const nextF = [...(activeNodeData.httpBodyFields || [])];
                                        nextF[idx].value = e.target.value;
                                        updateSelectedNodeData({ httpBodyFields: nextF });
                                      }}
                                      style={{ flex: 1, fontSize: '11px' }}
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextF = (activeNodeData.httpBodyFields || []).filter((_, i) => i !== idx);
                                        updateSelectedNodeData({ httpBodyFields: nextF });
                                      }}
                                      style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}
                                    >
                                      <X size={14} />
                                    </button>
                                  </div>
                                ))}
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextF = [...(activeNodeData.httpBodyFields || []), { key: '', value: '' }];
                                    updateSelectedNodeData({ httpBodyFields: nextF });
                                  }}
                                  style={{ fontSize: '11px', color: '#2563eb', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600 }}
                                >
                                  + Add Body Parameter
                                </button>
                              </div>
                            )}
                          </>
                        )}

                        {/* Save Response Variable */}
                        <div className="form-group-flows" style={{ marginTop: '12px' }}>
                          <label>Save Response to Variable</label>
                          <input
                            type="text"
                            placeholder="e.g. http_response"
                            value={activeNodeData.saveToVariable || 'http_response'}
                            onChange={(e) => updateSelectedNodeData({ saveToVariable: e.target.value.replace(/[^a-zA-Z0-9_]/g, '_') })}
                          />
                        </div>

                        {/* Output Test Result Box */}
                        {httpTestResult && (
                          <div style={{ marginTop: '14px', borderTop: '1px solid #e2e8f0', paddingTop: '10px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                              <span style={{ fontSize: '12px', fontWeight: 700, color: '#0f382c' }}>OUTPUT DATA</span>
                              <span style={{ fontSize: '11px', fontWeight: 600, color: httpTestResult.success ? '#16a34a' : '#dc2626' }}>
                                {httpTestResult.status ? `${httpTestResult.status} ${httpTestResult.statusText || ''}` : (httpTestResult.success ? 'Success' : 'Failed')}
                                {httpTestResult.responseTimeMs ? ` (${httpTestResult.responseTimeMs}ms)` : ''}
                              </span>
                            </div>
                            <pre style={{ maxHeight: '180px', overflowY: 'auto', background: '#0f172a', color: '#38bdf8', padding: '10px', borderRadius: '8px', fontSize: '11px', whiteSpace: 'pre-wrap', margin: 0 }}>
                              {JSON.stringify(httpTestResult.data || httpTestResult.error || httpTestResult, null, 2)}
                            </pre>
                          </div>
                        )}
                      </>
                    );
                  })()}

                  {/* EXECUTE SUB-WORKFLOW NODE CONFIG */}
                  {activeNodeData.type === 'execute_subflow' && (() => {
                    const subflowOptions = workflows
                      .filter(wf => wf._id !== selectedWorkflow?._id && wf.type !== 'schedule')
                      .map(wf => ({
                        value: wf._id,
                        label: `${wf.name} ${wf.isActive ? '🟢 Active' : '⚪ Draft'}`
                      }));

                    return (
                      <>
                        <div className="form-group-flows">
                          <label>Target Sub-Workflow</label>
                          <CustomDropdown
                            value={activeNodeData.targetWorkflowId || ''}
                            onChange={(e) => {
                              const selectedWf = workflows.find(w => w._id === e.target.value);
                              updateSelectedNodeData({
                                targetWorkflowId: e.target.value,
                                targetWorkflowName: selectedWf ? selectedWf.name : ''
                              });
                            }}
                            options={[
                              { value: '', label: '-- Select Sub-Workflow --' },
                              ...subflowOptions
                            ]}
                          />
                          <p style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>
                            Select the WhatsApp workflow that should be triggered.
                          </p>
                        </div>

                        <div className="form-group-flows" style={{ marginTop: '12px' }}>
                          <label>Execution Mode</label>
                          <CustomDropdown
                            value={activeNodeData.subflowExecutionMode || 'sync'}
                            onChange={(e) => updateSelectedNodeData({ subflowExecutionMode: e.target.value as any })}
                            options={[
                              { value: 'sync', label: 'Sync (Wait for Sub-Workflow Return)' },
                              { value: 'forward', label: 'Forward (Transfer Flow Permanently)' }
                            ]}
                          />
                          <p style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>
                            {activeNodeData.subflowExecutionMode === 'forward'
                              ? 'Flow will transfer to the target sub-workflow and will NOT return.'
                              : 'Flow will pause parent workflow, run sub-workflow, and resume when Sub-Workflow Return is reached.'}
                          </p>
                        </div>

                        {activeNodeData.subflowExecutionMode !== 'forward' && (
                          <div className="form-group-flows" style={{ marginTop: '12px' }}>
                            <label>Save Sub-Workflow Return Output To Variable</label>
                            <input
                              type="text"
                              placeholder="e.g. subflow_result"
                              value={activeNodeData.subflowReturnVariable || 'subflow_result'}
                              onChange={(e) => updateSelectedNodeData({ subflowReturnVariable: e.target.value.replace(/[^a-zA-Z0-9_]/g, '_') })}
                            />
                            <p style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>
                              The output data returned by the sub-workflow will be saved under this variable name.
                            </p>
                          </div>
                        )}
                      </>
                    );
                  })()}

                  {/* SUBFLOW TRIGGER NODE CONFIG */}
                  {activeNodeData.type === 'subflow_trigger' && (
                    <div style={{ background: 'rgba(236, 72, 153, 0.08)', padding: '12px', borderRadius: '8px', border: '1px solid rgba(236, 72, 153, 0.3)', marginTop: '10px' }}>
                      <h4 style={{ margin: '0 0 6px 0', fontSize: '13px', color: '#ec4899', fontWeight: 700 }}>📥 Sub-Workflow Entry Trigger</h4>
                      <p style={{ margin: 0, fontSize: '11px', color: '#64748b', lineHeight: '1.5' }}>
                        This node serves as the custom starting point when another workflow executes this flow as a sub-workflow. It automatically receives contact phone, name, and all parent session variables.
                      </p>
                    </div>
                  )}

                  {/* SUBFLOW RETURN NODE CONFIG */}
                  {activeNodeData.type === 'subflow_return' && (
                    <>
                      <div className="form-group-flows" style={{ marginTop: '10px' }}>
                        <label>Sub-Workflow Output Return Payload</label>
                        <input
                          type="text"
                          placeholder="e.g. {{appointment_details}} or {{captured_data}}"
                          value={activeNodeData.subflowOutputPayload || '{{subflow_result}}'}
                          onChange={(e) => updateSelectedNodeData({ subflowOutputPayload: e.target.value })}
                        />
                        <p style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>
                          Specify the result expression or variable to send back to the parent calling workflow upon completion.
                        </p>
                      </div>
                    </>
                  )}

                  {/* DELAY NODE CONFIG */}
                  {activeNodeData.type === 'delay' && (
                    <>
                      <div className="form-group-flows">
                        <label>Delay Duration (Seconds)</label>
                        <input
                          type="number"
                          min={1}
                          max={30}
                          value={activeNodeData.duration !== undefined ? activeNodeData.duration : ''}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === '') {
                              updateSelectedNodeData({ duration: '' as any });
                              return;
                            }
                            let val = parseInt(raw, 10);
                            if (!isNaN(val)) {
                              if (val < 1) val = 1;
                              if (val > 30) val = 30;
                              updateSelectedNodeData({ duration: val });
                            }
                          }}
                          onBlur={(e) => {
                            let val = parseInt(e.target.value, 10);
                            if (isNaN(val) || val < 1) {
                              updateSelectedNodeData({ duration: 3 });
                            } else if (val > 30) {
                              updateSelectedNodeData({ duration: 30 });
                            }
                          }}
                        />
                        <small style={{ color: '#6b7280', fontSize: '10px', marginTop: '2px', display: 'block' }}>
                          Pause duration between 1 and 30 seconds.
                        </small>
                      </div>
                    </>
                  )}

                  {/* LIST NODE CONFIG */}
                  {activeNodeData.type === 'list' && (() => {
                    const totalRows = (activeNodeData.sections || []).reduce((sum: number, s: any) => sum + (s.rows || []).length, 0);
                    return (
                      <>
                        <div className="form-group-flows">
                          <label>Prompt Message</label>
                          <textarea
                            value={activeNodeData.text || ''}
                            onChange={(e) => updateSelectedNodeData({ text: e.target.value })}
                            placeholder="Please select an option from the menu below:"
                          />
                        </div>
                        <div className="form-group-flows">
                          <label>Menu Button Label <small style={{ color: '#6b7280' }}>(max 20 chars)</small></label>
                          <input
                            type="text"
                            maxLength={20}
                            placeholder="Select Option"
                            value={activeNodeData.buttonText || ''}
                            onChange={(e) => updateSelectedNodeData({ buttonText: e.target.value })}
                          />
                        </div>
                        <div className="form-group-flows">
                          <label>Save Selection to Variable <small style={{ color: '#6b7280' }}>(optional)</small></label>
                          <input
                            type="text"
                            placeholder="e.g. user_plan"
                            value={activeNodeData.saveToVariable || ''}
                            onChange={(e) => updateSelectedNodeData({ saveToVariable: e.target.value })}
                          />
                        </div>

                        {/* Sections & Rows Builder */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                          <label style={{ margin: 0, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#475569', fontWeight: 600 }}>
                            Sections &amp; Options ({totalRows}/10)
                          </label>
                          <button
                            className="btn-secondary-flows"
                            style={{ padding: '4px 10px', fontSize: '11px' }}
                            onClick={() => {
                              const newSecs = [...(activeNodeData.sections || []), {
                                id: `sec_${Math.random().toString(36).substr(2, 5)}`,
                                title: `Section ${(activeNodeData.sections || []).length + 1}`,
                                rows: []
                              }];
                              updateSelectedNodeData({ sections: newSecs });
                            }}
                          >
                            + Section
                          </button>
                        </div>

                        {(activeNodeData.sections || []).map((sec: any) => (
                          <div
                            key={sec.id}
                            style={{
                              background: 'rgba(30, 77, 59, 0.04)',
                              border: '1px solid rgba(30, 77, 59, 0.12)',
                              borderRadius: '8px',
                              padding: '10px',
                              marginBottom: '8px'
                            }}
                          >
                            {/* Section Header */}
                            <div style={{ display: 'flex', gap: '6px', alignItems: 'center', marginBottom: '8px' }}>
                              <input
                                type="text"
                                maxLength={24}
                                placeholder="Section title"
                                value={sec.title}
                                onChange={(e) => {
                                  const newSecs = (activeNodeData.sections || []).map((s: any) =>
                                    s.id === sec.id ? { ...s, title: e.target.value } : s
                                  );
                                  updateSelectedNodeData({ sections: newSecs });
                                }}
                                className="list-menu-custom-input"
                                style={{ flex: 1, fontSize: '12px', fontWeight: 600 }}
                              />
                              {(activeNodeData.sections || []).length > 1 && (
                                <button
                                  className="btn-danger-flows"
                                  style={{ padding: '4px 8px', fontSize: '11px' }}
                                  onClick={() => {
                                    const newSecs = (activeNodeData.sections || []).filter((s: any) => s.id !== sec.id);
                                    updateSelectedNodeData({ sections: newSecs });
                                  }}
                                >
                                  <X size={12} />
                                </button>
                              )}
                            </div>

                            {/* Rows inside section */}
                            {(sec.rows || []).map((row: any) => (
                              <div key={row.id} style={{ marginBottom: '6px', padding: '6px', background: 'rgba(5, 150, 105, 0.06)', borderRadius: '6px', border: '1px solid rgba(5, 150, 105, 0.15)' }}>
                                <div style={{ display: 'flex', gap: '6px', marginBottom: '4px' }}>
                                  <input
                                    type="text"
                                    maxLength={24}
                                    placeholder="Option title (max 24)"
                                    value={row.title}
                                    onChange={(e) => {
                                      const newSecs = (activeNodeData.sections || []).map((s: any) =>
                                        s.id === sec.id
                                          ? { ...s, rows: s.rows.map((r: any) => r.id === row.id ? { ...r, title: e.target.value } : r) }
                                          : s
                                      );
                                      updateSelectedNodeData({ sections: newSecs });
                                    }}
                                    className="list-menu-custom-input"
                                    style={{ flex: 1, fontSize: '11px' }}
                                  />
                                  {(sec.rows || []).length > 1 || (activeNodeData.sections || []).length > 1 ? (
                                    <button
                                      className="btn-danger-flows"
                                      style={{ padding: '3px 6px' }}
                                      onClick={() => {
                                        const newSecs = (activeNodeData.sections || []).map((s: any) =>
                                          s.id === sec.id
                                            ? { ...s, rows: s.rows.filter((r: any) => r.id !== row.id) }
                                            : s
                                        );
                                        updateSelectedNodeData({ sections: newSecs });
                                      }}
                                    >
                                      <X size={10} />
                                    </button>
                                  ) : null}
                                </div>
                                <input
                                  type="text"
                                  maxLength={72}
                                  placeholder="Description (optional, max 72)"
                                  value={row.description || ''}
                                  onChange={(e) => {
                                    const newSecs = (activeNodeData.sections || []).map((s: any) =>
                                      s.id === sec.id
                                        ? { ...s, rows: s.rows.map((r: any) => r.id === row.id ? { ...r, description: e.target.value } : r) }
                                        : s
                                    );
                                    updateSelectedNodeData({ sections: newSecs });
                                  }}
                                  className="list-menu-custom-input"
                                  style={{ width: '100%', fontSize: '10px', color: '#64748b', marginTop: '4px' }}
                                />
                              </div>
                            ))}

                            {/* Add Row button */}
                            {totalRows < 10 && (
                              <button
                                className="btn-secondary-flows"
                                style={{ width: '100%', padding: '5px', fontSize: '11px', marginTop: '4px' }}
                                onClick={() => {
                                  const newRow = { id: `row_${Math.random().toString(36).substr(2, 5)}`, title: `Option ${totalRows + 1}`, description: '' };
                                  const newSecs = (activeNodeData.sections || []).map((s: any) =>
                                    s.id === sec.id ? { ...s, rows: [...(s.rows || []), newRow] } : s
                                  );
                                  updateSelectedNodeData({ sections: newSecs });
                                }}
                              >
                                + Add Option
                              </button>
                            )}
                          </div>
                        ))}
                      </>
                    );
                  })()}

                  {/* CHANGE CONTACT TAG NODE CONFIG */}
                  {activeNodeData.type === 'update_contact_tag' && (() => {
                    const currentTag = activeNodeData.tagValue || '';
                    const tagAction = activeNodeData.tagAction || 'replace';
                    const presets = ['Hot Lead', 'Interested', 'Follow Up', 'Converted', 'Closed', 'Not Interested', 'VIP Client'];

                    return (
                      <>
                        <div style={{ background: 'rgba(13, 148, 136, 0.08)', border: '1px solid rgba(13, 148, 136, 0.25)', borderRadius: '10px', padding: '12px', marginBottom: '8px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#0f766e', fontWeight: 700, fontSize: '12px', marginBottom: '4px' }}>
                            <Tag size={14} />
                            <span>Contact Tag Automation</span>
                          </div>
                          <p style={{ margin: 0, fontSize: '11px', color: '#475569', lineHeight: 1.5 }}>
                            When a customer interacts with this flow and reaches this step, their contact tags (like <strong>New Lead</strong> or <strong>Bulk Lead</strong>) will be updated automatically.
                          </p>
                        </div>

                        {/* Tag Name Input */}
                        <div className="form-group-flows">
                          <label style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span>Tag Name *</span>
                            <small style={{ color: '#0d9488', fontWeight: 600 }}>Supports variables like {`{{var}}`}</small>
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. Hot Lead, Interested, VIP"
                            value={currentTag}
                            onChange={(e) => updateSelectedNodeData({ tagValue: e.target.value })}
                            style={{
                              borderColor: currentTag ? '#0d9488' : undefined,
                              fontWeight: 600
                            }}
                          />
                          <small style={{ fontSize: '10px', color: '#64748b', marginTop: '4px', display: 'block' }}>
                            Enter a tag or multiple comma-separated tags (e.g. <em>Interested, Priority</em>).
                          </small>
                        </div>

                        {/* Quick Presets */}
                        <div className="form-group-flows">
                          <label style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#64748b' }}>
                            Quick Suggestion Presets:
                          </label>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '4px' }}>
                            {presets.map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => updateSelectedNodeData({ tagValue: preset })}
                                style={{
                                  background: currentTag === preset ? '#0d9488' : 'rgba(13, 148, 136, 0.08)',
                                  color: currentTag === preset ? '#ffffff' : '#0f766e',
                                  border: `1px solid ${currentTag === preset ? '#0d9488' : 'rgba(13, 148, 136, 0.25)'}`,
                                  borderRadius: '6px',
                                  padding: '4px 8px',
                                  fontSize: '11px',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  transition: 'all 0.15s ease'
                                }}
                              >
                                + {preset}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Update Action Mode */}
                        <div className="form-group-flows">
                          <label>Update Action Mode</label>
                          <CustomDropdown
                            value={tagAction}
                            onChange={(e) => updateSelectedNodeData({ tagAction: e.target.value as 'replace' | 'add' })}
                            options={[
                              { value: 'replace', label: '🔄 Replace Old Tags (New Lead / Bulk Lead -> New Tag)' },
                              { value: 'add', label: '➕ Append / Add Tag (Keep existing tags)' },
                            ]}
                          />
                          <small style={{ fontSize: '10px', color: '#64748b', marginTop: '4px', display: 'block' }}>
                            {tagAction === 'replace'
                              ? 'Old automatic tags like "New Lead" or "Bulk Lead" will be completely replaced by this tag.'
                              : 'This tag will be added alongside existing tags.'}
                          </small>
                        </div>

                        {/* Live CRM Badge Preview */}
                        <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px', marginTop: '6px' }}>
                          <span style={{ fontSize: '10px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', display: 'block', marginBottom: '6px' }}>
                            CRM Badge Preview:
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '3px 8px',
                              borderRadius: '6px',
                              background: 'rgba(13, 148, 136, 0.12)',
                              color: '#0f766e',
                              fontWeight: 700,
                              fontSize: '11.5px',
                              border: '1px solid rgba(13, 148, 136, 0.3)'
                            }}>
                              🏷️ {currentTag || 'Interested'}
                            </span>
                          </div>
                        </div>
                      </>
                    );
                  })()}

                  {/* SET / UPDATE CUSTOM FIELD (LABEL) NODE CONFIG */}
                  {activeNodeData.type === 'update_custom_field' && (() => {
                    const currentKey = activeNodeData.customFieldKey ?? 'label';
                    const currentValue = activeNodeData.customFieldValue ?? 'new customer';
                    const customFieldAction = activeNodeData.customFieldAction || 'replace';
                    const presets = [
                      { key: 'label', value: 'new customer' },
                      { key: 'label', value: 'VIP Client' },
                      { key: 'category', value: 'Interested' },
                      { key: 'lead_stage', value: 'Qualified' },
                      { key: 'status', value: 'Active' },
                      { key: 'priority', value: 'High' }
                    ];

                    return (
                      <>
                        <div style={{ background: 'rgba(99, 102, 241, 0.08)', border: '1px solid rgba(99, 102, 241, 0.25)', borderRadius: '10px', padding: '12px', marginBottom: '8px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#4338ca', fontWeight: 700, fontSize: '12px', marginBottom: '4px' }}>
                            <Bookmark size={14} />
                            <span>Contact Custom Field (Label) Automation</span>
                          </div>
                          <p style={{ margin: 0, fontSize: '11px', color: '#475569', lineHeight: 1.5 }}>
                            Automatically sets or updates a custom attribute on the contact. By default, it sets <strong>key: label</strong> and <strong>value: new customer</strong>, but you can change or customize any field key and value.
                          </p>
                        </div>

                        {/* Custom Field Key Input */}
                        <div className="form-group-flows">
                          <label style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span>Field Key / Name *</span>
                            <small style={{ color: '#6366f1', fontWeight: 600 }}>Default: label</small>
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. label, category, status"
                            value={currentKey}
                            onChange={(e) => updateSelectedNodeData({ customFieldKey: e.target.value })}
                            style={{
                              borderColor: currentKey ? '#6366f1' : undefined,
                              fontWeight: 600
                            }}
                          />
                          <small style={{ fontSize: '10px', color: '#64748b', marginTop: '4px', display: 'block' }}>
                            The attribute name saved in contact details. Supports variables like {`{{var}}`}.
                          </small>
                        </div>

                        {/* Custom Field Value Input */}
                        <div className="form-group-flows">
                          <label style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span>Field Value *</span>
                            <small style={{ color: '#6366f1', fontWeight: 600 }}>Default: new customer</small>
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. new customer, VIP, lead_stage"
                            value={currentValue}
                            onChange={(e) => updateSelectedNodeData({ customFieldValue: e.target.value })}
                            style={{
                              borderColor: currentValue ? '#6366f1' : undefined,
                              fontWeight: 600
                            }}
                          />
                          <small style={{ fontSize: '10px', color: '#64748b', marginTop: '4px', display: 'block' }}>
                            The value to assign to this contact. Supports variables like {`{{var}}`}.
                          </small>
                        </div>

                        {/* Quick Presets */}
                        <div className="form-group-flows">
                          <label style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#64748b' }}>
                            Quick Suggestion Presets:
                          </label>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '4px' }}>
                            {presets.map((preset, pIdx) => {
                              const isSelected = currentKey === preset.key && currentValue === preset.value;
                              return (
                                <button
                                  key={pIdx}
                                  type="button"
                                  onClick={() => updateSelectedNodeData({ customFieldKey: preset.key, customFieldValue: preset.value })}
                                  style={{
                                    background: isSelected ? '#6366f1' : 'rgba(99, 102, 241, 0.08)',
                                    color: isSelected ? '#ffffff' : '#4338ca',
                                    border: `1px solid ${isSelected ? '#6366f1' : 'rgba(99, 102, 241, 0.25)'}`,
                                    borderRadius: '6px',
                                    padding: '4px 8px',
                                    fontSize: '11px',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    transition: 'all 0.15s ease'
                                  }}
                                >
                                  + {preset.key}: "{preset.value}"
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Update Action Mode */}
                        <div className="form-group-flows">
                          <label>Update Action Mode</label>
                          <CustomDropdown
                            value={customFieldAction}
                            onChange={(e) => updateSelectedNodeData({ customFieldAction: e.target.value as 'replace' | 'if_empty' })}
                            options={[
                              { value: 'replace', label: '🔄 Always Set / Replace (Overwrite old, null or empty value)' },
                              { value: 'if_empty', label: '❓ Set Only If Blank / Empty (Keep existing value if present)' },
                            ]}
                          />
                          <small style={{ fontSize: '10px', color: '#64748b', marginTop: '4px', display: 'block' }}>
                            {customFieldAction === 'replace'
                              ? 'Any old, null, or blank value will be overwritten with the new value.'
                              : 'If this field already exists on the contact, it will be preserved.'}
                          </small>
                        </div>

                        {/* Live CRM Custom Field Preview */}
                        <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px', marginTop: '6px' }}>
                          <span style={{ fontSize: '10px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', display: 'block', marginBottom: '6px' }}>
                            Live CRM Custom Field Preview:
                          </span>
                          <div style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            background: 'rgba(99, 102, 241, 0.06)',
                            border: '1px solid rgba(99, 102, 241, 0.2)',
                            padding: '8px 12px',
                            borderRadius: '6px',
                            fontSize: '12px'
                          }}>
                            <span style={{ color: '#64748b', fontWeight: 600 }}>{currentKey || 'label'}</span>
                            <span style={{ color: '#4338ca', fontWeight: 700 }}>{currentValue || 'new customer'}</span>
                          </div>
                        </div>
                      </>
                    );
                  })()}

                  {/* WHATSAPP NATIVE FORM (META FLOW) NODE CONFIG */}
                  {activeNodeData.type === 'native_flow' && (() => {
                    const selectedFlowId = activeNodeData.flowId || '';
                    const headerText = activeNodeData.flowHeaderText !== undefined ? activeNodeData.flowHeaderText : (activeNodeData.flowTitle || 'Basic Information');
                    const bodyText = activeNodeData.flowBodyText !== undefined ? activeNodeData.flowBodyText : 'Please fill out the form below to proceed.';
                    const ctaText = activeNodeData.flowCtaText !== undefined ? activeNodeData.flowCtaText : 'Open Form';
                    const footerText = activeNodeData.flowFooterText || '';
                    const waitForSubmit = activeNodeData.flowWaitForSubmission !== false;

                    const handleSelectFlow = (id: string) => {
                      const matched = publishedNativeFlows.find((f: any) => f._id === id);
                      if (matched) {
                        updateSelectedNodeData({
                          flowId: matched._id,
                          metaFlowId: matched.metaFlowId || '',
                          flowName: matched.name,
                          flowTitle: matched.headerText || matched.title || matched.name,
                          flowHeaderText: matched.headerText || matched.title || matched.name,
                          flowBodyText: matched.bodyText || 'Please fill out the form below to proceed.',
                          flowCtaText: matched.ctaText || 'Open Form',
                          flowFooterText: matched.footerText || ''
                        });
                      } else {
                        updateSelectedNodeData({ flowId: id });
                      }
                    };

                    return (
                      <>
                        <div style={{ background: 'rgba(0, 168, 132, 0.08)', border: '1px solid rgba(0, 168, 132, 0.25)', borderRadius: '10px', padding: '12px', marginBottom: '12px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#065f46', fontWeight: 700, fontSize: '12px', marginBottom: '4px' }}>
                            <span>📋</span>
                            <span>WhatsApp Native Form (Meta Flow)</span>
                          </div>
                          <p style={{ margin: 0, fontSize: '11px', color: '#475569', lineHeight: 1.5 }}>
                            Sends an interactive, native in-app form directly in WhatsApp. Customers fill it out with 1 tap, and answers are saved automatically into session variables.
                          </p>
                        </div>

                        {/* Flow Selection Dropdown */}
                        <div className="form-group-flows">
                          <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span>Select Published Form *</span>
                            {isLoadingNativeFlows && <span style={{ fontSize: '10px', color: '#00a884' }}>Refreshing...</span>}
                          </label>
                          {publishedNativeFlows.length === 0 ? (
                            <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px', padding: '10px', fontSize: '11px', color: '#92400e' }}>
                              ⚠️ No published forms found. Go to <strong>Native Forms (Meta Flows)</strong> tab and publish a form to Meta first.
                            </div>
                          ) : (
                            <CustomDropdown
                              value={selectedFlowId}
                              onChange={(e) => handleSelectFlow(e.target.value)}
                              options={[
                                { value: '', label: '-- Select a Published WhatsApp Form --' },
                                ...publishedNativeFlows.map((f: any) => ({
                                  value: f._id,
                                  label: `${f.name} (Meta ID: ${f.metaFlowId || 'N/A'})`
                                }))
                              ]}
                            />
                          )}
                          <small style={{ fontSize: '10px', color: '#64748b', marginTop: '4px', display: 'block' }}>
                            Only Published forms registered on your Meta WhatsApp Account can be sent.
                          </small>
                        </div>

                        {/* Header Text Input */}
                        <div className="form-group-flows">
                          <label style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span>Header Title</span>
                            <small style={{ color: '#00a884', fontWeight: 600 }}>Supports {`{{variables}}`}</small>
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. Basic Information"
                            value={headerText}
                            onChange={(e) => updateSelectedNodeData({ flowHeaderText: e.target.value, flowTitle: e.target.value })}
                            style={{ borderColor: headerText ? '#00a884' : undefined, fontWeight: 600 }}
                          />
                        </div>

                        {/* Body Message */}
                        <div className="form-group-flows">
                          <label style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span>Body Message *</span>
                            <small style={{ color: '#00a884', fontWeight: 600 }}>Supports {`{{variables}}`}</small>
                          </label>
                          <textarea
                            rows={3}
                            placeholder="Please fill out the form below to proceed."
                            value={bodyText}
                            onChange={(e) => updateSelectedNodeData({ flowBodyText: e.target.value })}
                            style={{ borderColor: bodyText ? '#00a884' : undefined, resize: 'vertical' }}
                          />
                        </div>

                        {/* Button CTA Label */}
                        <div className="form-group-flows">
                          <label style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span>Button Label (Max 20 chars)</span>
                            <small style={{ color: '#64748b' }}>{ctaText.length}/20</small>
                          </label>
                          <input
                            type="text"
                            maxLength={20}
                            placeholder="e.g. Open Form, Start Quiz"
                            value={ctaText}
                            onChange={(e) => updateSelectedNodeData({ flowCtaText: e.target.value })}
                            style={{ borderColor: ctaText ? '#00a884' : undefined, fontWeight: 600 }}
                          />
                        </div>

                        {/* Footer Text */}
                        <div className="form-group-flows">
                          <label>Footer Text (Optional, Max 60 chars)</label>
                          <input
                            type="text"
                            maxLength={60}
                            placeholder="e.g. Managed by CRM"
                            value={footerText}
                            onChange={(e) => updateSelectedNodeData({ flowFooterText: e.target.value })}
                          />
                        </div>

                        {/* Wait for Submission Toggle */}
                        <div className="form-group-flows" style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px' }}>
                          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer', margin: 0 }}>
                            <span style={{ fontWeight: 600, fontSize: '12px', color: '#1e293b' }}>
                              Wait for submission before continuing
                            </span>
                            <input
                              type="checkbox"
                              checked={waitForSubmit}
                              onChange={(e) => updateSelectedNodeData({ flowWaitForSubmission: e.target.checked })}
                              style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#00a884' }}
                            />
                          </label>
                          <p style={{ margin: '6px 0 0', fontSize: '11px', color: '#64748b', lineHeight: 1.4 }}>
                            {waitForSubmit
                              ? '⏳ The workflow will pause here until the customer submits the form. When submitted, all answers are saved into session variables and the workflow advances to the next node.'
                              : '⏩ The workflow will send the form card and immediately proceed to the next node without waiting.'}
                          </p>
                        </div>

                        {/* Live WhatsApp Preview */}
                        <div style={{ background: '#0b141a', borderRadius: '10px', padding: '12px', marginTop: '12px' }}>
                          <span style={{ fontSize: '10px', color: '#8696a0', fontWeight: 600, textTransform: 'uppercase', display: 'block', marginBottom: '8px' }}>
                            WhatsApp Message Preview:
                          </span>
                          <div style={{
                            background: '#005c4b',
                            borderRadius: '8px',
                            padding: '10px 12px',
                            color: '#e9edef'
                          }}>
                            {headerText && (
                              <div style={{ fontWeight: 700, fontSize: '13px', color: '#ffffff', marginBottom: '4px' }}>
                                {headerText}
                              </div>
                            )}
                            <div style={{ fontSize: '12px', lineHeight: 1.4, marginBottom: '10px', whiteSpace: 'pre-wrap' }}>
                              {bodyText || 'Please fill out the form below.'}
                            </div>
                            <div style={{
                              background: '#00a884',
                              color: '#ffffff',
                              padding: '8px 12px',
                              borderRadius: '6px',
                              textAlign: 'center',
                              fontSize: '12px',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px'
                            }}>
                              <span>📋</span>
                              <span>{ctaText || 'Open Form'}</span>
                            </div>
                            {footerText && (
                              <div style={{ fontSize: '10px', color: 'rgba(255,255,255,0.6)', marginTop: '6px' }}>
                                {footerText}
                              </div>
                            )}
                          </div>
                        </div>
                      </>
                    );
                  })()}

                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#64748b', textAlign: 'center' }}>
                <HelpCircle size={40} style={{ marginBottom: '12px', color: 'rgba(30,77,59,0.15)' }} />
                <h4 style={{ color: '#334155', fontWeight: 600 }}>No node selected</h4>
                <p style={{ fontSize: '12px', padding: '0 20px', marginTop: '4px', color: '#64748b' }}>Click any node on the canvas to configure its messaging details or logic paths.</p>
              </div>
            )}
          </div>

          {/* SIMULATOR FLOATING DRAWER PANEL */}
          {showSimulator && (
            <div className="simulator-panel">
              <div className="simulator-header">
                <h3>
                  <div style={{
                    width: 32, height: 32, borderRadius: '50%',
                    background: '#25d366', display: 'flex', alignItems: 'center',
                    justifyContent: 'center', fontSize: '14px', flexShrink: 0
                  }}>🤖</div>
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontSize: '14px', fontWeight: 600, lineHeight: 1.2 }}>Chatbot Preview</span>
                    <span style={{ fontSize: '11px', color: 'rgba(255,255,255,0.7)', fontWeight: 400 }}>online</span>
                  </div>
                </h3>
                <button onClick={() => setShowSimulator(false)} style={{ color: 'rgba(255,255,255,0.85)', border: 'none', background: 'transparent', cursor: 'pointer', padding: '4px' }}>
                  <X size={18} />
                </button>
              </div>
              <div className="simulator-chat-area">
                {simMessages.map((m, idx) => (
                  <div key={idx} className={`chat-bubble ${m.sender}`}>
                    <div style={{ whiteSpace: 'pre-wrap' }}>{m.text}</div>

                    {/* Buttons Quick Replies */}
                    {m.buttons && m.buttons.length > 0 && (
                      <div className="chat-bubble-buttons">
                        {m.buttons.map((btn) => (
                          <div
                            key={btn.id}
                            className="chat-bubble-button"
                            onClick={() => handleSimButtonClick(btn.id, btn.title)}
                          >
                            {btn.title}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* List Menu Bubble */}
                    {m.listMenu && (
                      <div className="sim-list-menu-container">
                        <div style={{ borderTop: '1px solid rgba(0,0,0,0.1)', marginTop: '8px', paddingTop: '6px' }}>
                          {m.listMenu.sections.map((sec: any) => (
                            <div key={sec.id} style={{ marginBottom: '6px' }}>
                              {sec.title && (
                                <div style={{ fontSize: '10px', fontWeight: 700, color: '#8696a0', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
                                  {sec.title}
                                </div>
                              )}
                              {(sec.rows || []).map((row: any) => (
                                <div
                                  key={row.id}
                                  className="sim-list-row"
                                  onClick={() => handleSimListRowClick(row.id, row.title)}
                                >
                                  <div style={{ fontWeight: 500, fontSize: '13px', color: '#111b21' }}>{row.title}</div>
                                  {row.description && (
                                    <div style={{ fontSize: '11px', color: '#667781', marginTop: '1px' }}>{row.description}</div>
                                  )}
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <div className="simulator-input-area">
                <input
                  type="text"
                  placeholder="Type message..."
                  value={simInput}
                  onChange={(e) => setSimInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSimSendMessage(simInput)}
                />
                <button
                  onClick={() => handleSimSendMessage(simInput)}
                  style={{
                    width: 36, height: 36, borderRadius: '50%',
                    background: '#00a884', border: 'none', cursor: 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    flexShrink: 0, transition: 'background 0.2s'
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = '#007a62')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = '#00a884')}
                >
                  <Send size={15} color="white" />
                </button>
              </div>
            </div>
          )}

        </div>
      )}

      {/* CREATE WORKFLOW MODAL DIALOG */}
      {showCreateModal && createPortal(
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 9999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'rgba(15, 23, 42, 0.45)',
          backdropFilter: 'blur(6px)',
          padding: '24px'
        }} onClick={() => setShowCreateModal(false)}>
          <div className="glass-panel-flows" style={{ width: '400px', display: 'flex', flexDirection: 'column', gap: '16px' }} onClick={(e) => e.stopPropagation()}>
            <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0, fontFamily: 'var(--font-display)' }}>
              Create New {newFlowType === 'schedule' ? 'Schedule' : 'Chatbot'} Workflow
            </h2>
            <form onSubmit={handleCreateWorkflow} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="form-group-flows">
                <label>Workflow Name</label>
                <input
                  type="text"
                  placeholder={newFlowType === 'schedule' ? "e.g. Weekly Campaign Broadcast" : "e.g. Sales Funnel"}
                  value={newFlowName}
                  onChange={(e) => setNewFlowName(e.target.value)}
                  required
                />
              </div>

              {newFlowType === 'bot' && (
                <div className="form-group-flows">
                  <label>Triggers Keywords (comma separated)</label>
                  <input
                    type="text"
                    placeholder="e.g. hi, start, demo"
                    value={newFlowTrigger}
                    onChange={(e) => setNewFlowTrigger(e.target.value)}
                    style={checkDuplicateTriggers(newFlowTrigger) ? { borderColor: '#ef4444' } : {}}
                  />
                  {checkDuplicateTriggers(newFlowTrigger) && (
                    <span style={{ fontSize: '11px', color: '#ef4444', marginTop: '4px', display: 'block' }}>
                      Trigger keywords must be unique to support multiple workflows.
                    </span>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
                <button type="submit" className="btn-primary-flows" style={{ flex: 1 }}>
                  Create Workflow
                </button>
                <button type="button" className="btn-secondary-flows" style={{ background: '#f1f5f9', color: '#334155', border: '1px solid #cbd5e1' }} onClick={() => setShowCreateModal(false)}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* TRIGGER RULES & CONDITIONS MODAL */}
      {isTriggerModalOpen && createPortal(
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 10000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(6px)',
            padding: '20px'
          }}
          onClick={() => setIsTriggerModalOpen(false)}
        >
          <div
            className="glass-panel-flows"
            style={{
              width: '820px',
              maxWidth: '96vw',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              padding: 0,
              overflow: 'hidden',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              borderRadius: '16px'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '18px 24px',
              borderBottom: '1px solid #f1f5f9',
              background: 'linear-gradient(135deg, #faf5ff 0%, #ffffff 100%)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '10px',
                  background: 'rgba(124, 58, 237, 0.1)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#7c3aed'
                }}>
                  <SlidersHorizontal size={18} />
                </div>
                <div>
                  <h2 style={{ fontSize: '17px', fontWeight: 700, margin: 0, color: '#1e293b' }}>
                    Dynamic Trigger Rules &amp; Match Conditions
                  </h2>
                  <p style={{ fontSize: '12px', margin: '2px 0 0 0', color: '#64748b' }}>
                    Match incoming user messages using contains, exact match, or patterns with variable extraction.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsTriggerModalOpen(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#94a3b8',
                  cursor: 'pointer',
                  padding: '6px',
                  borderRadius: '6px',
                  display: 'flex',
                  alignItems: 'center'
                }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Scrollable Content */}
            <div style={{ padding: '20px 24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '18px' }}>
              
              {/* Rules List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '12px', fontWeight: 700, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    Configured Rules ({modalRules.length})
                  </span>
                  <span style={{ fontSize: '11px', color: '#94a3b8' }}>
                    Priority: Exact &gt; Pattern &gt; Starts/Ends With &gt; Contains &gt; Not Equal
                  </span>
                </div>

                {modalRules.map((rule, idx) => {
                  const getRulePlaceholder = (op: string) => {
                    switch (op) {
                      case 'contains': return 'e.g. support, help, agent';
                      case 'starts_with': return 'e.g. track, order, book';
                      case 'ends_with': return 'e.g. please, urgent, now';
                      case 'not_equals': return 'e.g. cancel, exit, stop';
                      case 'pattern': return 'e.g. order {order_id} or track {tracking_number}';
                      case 'exact':
                      default: return 'e.g. hi, hello, demo';
                    }
                  };

                  const isPattern = rule.operator === 'pattern' || rule.value.includes('{');

                  return (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: '10px',
                        padding: '12px 14px'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', minWidth: '22px' }}>
                          #{idx + 1}
                        </span>

                        {/* Operator Select */}
                        <select
                          value={rule.operator}
                          onChange={(e) => handleUpdateTriggerRule(idx, { operator: e.target.value as any })}
                          style={{
                            padding: '7px 10px',
                            borderRadius: '8px',
                            border: '1px solid #cbd5e1',
                            fontSize: '12px',
                            fontWeight: 600,
                            color: '#1e293b',
                            background: '#ffffff',
                            minWidth: '170px'
                          }}
                        >
                          <option value="exact">Exact Match (Equals)</option>
                          <option value="contains">Contains (Includes)</option>
                          <option value="starts_with">Starts With</option>
                          <option value="ends_with">Ends With</option>
                          <option value="not_equals">Does Not Equal</option>
                          <option value="pattern">Dynamic Pattern (Variables)</option>
                        </select>

                        {/* Value Input */}
                        <div style={{ flex: 1, position: 'relative' }}>
                          <input
                            type="text"
                            value={rule.value}
                            onChange={(e) => handleUpdateTriggerRule(idx, { value: e.target.value })}
                            placeholder={getRulePlaceholder(rule.operator)}
                            style={{
                              width: '100%',
                              padding: '7px 12px',
                              borderRadius: '8px',
                              border: '1px solid #cbd5e1',
                              fontSize: '13px',
                              color: '#1e293b',
                              boxSizing: 'border-box'
                            }}
                          />
                        </div>

                        {/* Case Sensitive Toggle */}
                        <label
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '5px',
                            fontSize: '11px',
                            color: rule.caseSensitive ? '#059669' : '#64748b',
                            fontWeight: 600,
                            cursor: 'pointer',
                            userSelect: 'none',
                            whiteSpace: 'nowrap',
                            padding: '6px 8px',
                            borderRadius: '6px',
                            background: rule.caseSensitive ? 'rgba(16, 185, 129, 0.1)' : 'transparent',
                            border: rule.caseSensitive ? '1px solid rgba(16, 185, 129, 0.2)' : '1px solid transparent'
                          }}
                          title="Match exact casing (uppercase/lowercase)"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(rule.caseSensitive)}
                            onChange={(e) => handleUpdateTriggerRule(idx, { caseSensitive: e.target.checked })}
                            style={{ margin: 0 }}
                          />
                          <span>Aa Match Case</span>
                        </label>

                        {/* Delete Button */}
                        <button
                          type="button"
                          onClick={() => handleDeleteTriggerRule(idx)}
                          disabled={modalRules.length <= 1}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: modalRules.length <= 1 ? '#cbd5e1' : '#ef4444',
                            cursor: modalRules.length <= 1 ? 'not-allowed' : 'pointer',
                            padding: '6px',
                            borderRadius: '6px',
                            display: 'flex',
                            alignItems: 'center'
                          }}
                          title={modalRules.length <= 1 ? 'At least one rule is required' : 'Delete rule'}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>

                      {/* Pattern Variable Hint */}
                      {isPattern && (
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontSize: '11px',
                          color: '#7c3aed',
                          marginLeft: '32px'
                        }}>
                          <Sparkles size={12} />
                          <span>
                            Variables inside <code>{'{variable_name}'}</code> will be extracted into session variables.
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={handleAddTriggerRule}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    border: '1px dashed #cbd5e1',
                    borderRadius: '10px',
                    padding: '10px',
                    background: '#f8fafc',
                    color: '#475569',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    transition: 'all 0.2s ease'
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.borderColor = '#7c3aed')}
                  onMouseLeave={(e) => (e.currentTarget.style.borderColor = '#cbd5e1')}
                >
                  <Plus size={14} /> Add Another Trigger Rule
                </button>
              </div>

              {/* Informative Guide Card */}
              <div style={{
                background: 'rgba(124, 58, 237, 0.05)',
                border: '1px solid rgba(124, 58, 237, 0.15)',
                borderRadius: '10px',
                padding: '12px 16px',
                fontSize: '12px',
                color: '#4c1d95',
                lineHeight: 1.5
              }}>
                <div style={{ fontWeight: 700, marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Sparkles size={14} color="#7c3aed" /> Dynamic Variable Extraction Guide
                </div>
                <div>
                  Use <code>{'{param_name}'}</code> syntax in patterns like <code>order {'{order_id}'}</code> or <code>track {'{tracking_number}'}</code>.
                  When a customer sends a message matching that format, the parameter is saved directly into <strong>session variables</strong> and can be used in:
                  <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                    <li><strong>Text &amp; Template Messages:</strong> <code>Your order {'{{order_id}}'} is confirmed!</code></li>
                    <li><strong>Google Sheets Lookup:</strong> search row with column matching <code>{'{{order_id}}'}</code></li>
                    <li><strong>HTTP API Requests:</strong> pass <code>{'{{order_id}}'}</code> in query params or JSON body</li>
                  </ul>
                </div>
              </div>

              {/* Live Interactive Tester */}
              <div style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '10px',
                padding: '14px 16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '12px', fontWeight: 700, color: '#1e293b' }}>
                    🧪 Live Match Simulator
                  </span>
                  <span style={{ fontSize: '11px', color: '#64748b' }}>
                    Test your trigger rules against sample customer messages
                  </span>
                </div>

                <div style={{ display: 'flex', gap: '8px' }}>
                  <input
                    type="text"
                    value={testTriggerInput}
                    onChange={(e) => setTestTriggerInput(e.target.value)}
                    placeholder="Type sample customer message (e.g. order 10420 or support)..."
                    style={{
                      flex: 1,
                      padding: '8px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '13px',
                      color: '#1e293b'
                    }}
                  />
                  {testTriggerInput && (
                    <button
                      type="button"
                      onClick={() => setTestTriggerInput('')}
                      style={{
                        background: '#f1f5f9',
                        border: '1px solid #cbd5e1',
                        borderRadius: '8px',
                        padding: '0 12px',
                        fontSize: '12px',
                        cursor: 'pointer',
                        color: '#64748b'
                      }}
                    >
                      Clear
                    </button>
                  )}
                </div>

                {/* Tester Result */}
                {testTriggerInput.trim() ? (() => {
                  const result = evaluateMultipleTriggerRules(modalRules, testTriggerInput.trim());
                  if (result.matched) {
                    const varKeys = Object.keys(result.variables || {});
                    return (
                      <div style={{
                        background: 'rgba(16, 185, 129, 0.08)',
                        border: '1px solid rgba(16, 185, 129, 0.3)',
                        borderRadius: '8px',
                        padding: '10px 14px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#065f46', fontSize: '12px', fontWeight: 600 }}>
                          <CheckCircle2 size={16} color="#10b981" />
                          <span>
                            Trigger Matched! Rule: <strong>{result.matchedRule?.operator}</strong> "{result.matchedRule?.value}"
                          </span>
                        </div>
                        {varKeys.length > 0 && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '2px' }}>
                            <span style={{ fontSize: '11px', color: '#047857', fontWeight: 600 }}>Extracted Variables:</span>
                            {varKeys.map((k) => (
                              <span
                                key={k}
                                style={{
                                  background: '#ffffff',
                                  border: '1px solid rgba(16, 185, 129, 0.4)',
                                  borderRadius: '6px',
                                  padding: '2px 8px',
                                  fontSize: '11px',
                                  color: '#065f46',
                                  fontFamily: 'monospace',
                                  fontWeight: 600
                                }}
                              >
                                {k} = "{result.variables[k]}"
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  }
                  return (
                    <div style={{
                      background: 'rgba(239, 68, 68, 0.06)',
                      border: '1px solid rgba(239, 68, 68, 0.2)',
                      borderRadius: '8px',
                      padding: '10px 14px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      color: '#991b1b',
                      fontSize: '12px'
                    }}>
                      <X size={16} color="#ef4444" />
                      <span>No trigger rules matched this test message.</span>
                    </div>
                  );
                })() : (
                  <div style={{ fontSize: '11px', color: '#94a3b8', fontStyle: 'italic' }}>
                    Type a message above to verify if your rules match and extract variables correctly.
                  </div>
                )}
              </div>

            </div>

            {/* Footer */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: '10px',
              padding: '14px 24px',
              borderTop: '1px solid #f1f5f9',
              background: '#f8fafc'
            }}>
              <button
                type="button"
                className="btn-secondary-flows"
                onClick={() => setIsTriggerModalOpen(false)}
                style={{ padding: '8px 16px', fontSize: '12px' }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary-flows"
                onClick={handleApplyTriggerRules}
                style={{ padding: '8px 18px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <CheckCircle2 size={15} /> Apply Trigger Rules
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

    </div>
  );
}
