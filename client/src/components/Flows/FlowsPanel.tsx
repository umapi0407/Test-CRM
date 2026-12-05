import React, { useState, useEffect } from 'react';
import {
  FileText,
  Plus,
  Trash2,
  Send,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  Table,
  ExternalLink,
  ChevronRight,
  RefreshCw,
  Sparkles,
  Calendar,
  Layers,
  FileSpreadsheet,
  PauseCircle
} from 'lucide-react';

export interface WhatsAppFlowField {
  fieldId: string;
  label: string;
  type: 'DATE_PICKER' | 'TEXT_INPUT' | 'NUMBER_INPUT' | 'TEXT_AREA' | 'DROPDOWN' | 'RADIO';
  required: boolean;
  helperText?: string;
  placeholder?: string;
  options?: Array<{ id: string; title: string; description?: string }>;
}

export interface WhatsAppFlow {
  _id?: string;
  name: string;
  title: string;
  description?: string;
  ctaText?: string;
  headerText?: string;
  bodyText?: string;
  footerText?: string;
  categories?: string[];
  status: 'DRAFT' | 'PUBLISHED' | 'DEPRECATED';
  metaFlowId?: string;
  fields: WhatsAppFlowField[];
  googleSheets?: {
    enabled: boolean;
    spreadsheetId: string;
    sheetName: string;
    columnMapping?: Record<string, string>;
  };
  createdAt?: string;
  updatedAt?: string;
}

export interface WhatsAppFlowSubmission {
  _id: string;
  flowId?: string;
  metaFlowId?: string;
  contactPhone: string;
  contactName?: string;
  answers: Record<string, any>;
  googleSheetsStatus: 'NOT_CONFIGURED' | 'PENDING' | 'SYNCED' | 'FAILED';
  googleSheetsError?: string;
  submittedAt: string;
}

interface FlowsPanelProps {
  token: string;
  API_BASE: string;
  showToastMsg: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

export const FlowsPanel: React.FC<FlowsPanelProps> = ({ token, API_BASE, showToastMsg }) => {
  const [flows, setFlows] = useState<WhatsAppFlow[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [editingFlow, setEditingFlow] = useState<WhatsAppFlow | null>(null);

  // Submissions state
  const [viewingSubmissionsFlow, setViewingSubmissionsFlow] = useState<WhatsAppFlow | null>(null);
  const [submissions, setSubmissions] = useState<WhatsAppFlowSubmission[]>([]);
  const [isSubmissionsLoading, setIsSubmissionsLoading] = useState(false);

  // Quick Send Modal State
  const [quickSendFlow, setQuickSendFlow] = useState<WhatsAppFlow | null>(null);
  const [quickSendPhone, setQuickSendPhone] = useState('');
  const [isSending, setIsSending] = useState(false);

  // Builder form state
  const [formName, setFormName] = useState('');
  const [formTitle, setFormTitle] = useState('Basic Information');
  const [formDescription, setFormDescription] = useState('');
  const [formCta, setFormCta] = useState('Open Form');
  const [formHeader, setFormHeader] = useState('Basic Information');
  const [formBody, setFormBody] = useState('Please fill out the form below to proceed.');
  const [formFooter, setFormFooter] = useState('');
  const [formFields, setFormFields] = useState<WhatsAppFlowField[]>([]);
  const [gsEnabled, setGsEnabled] = useState(false);
  const [gsSpreadsheetId, setGsSpreadsheetId] = useState('');
  const [gsSheetName, setGsSheetName] = useState('Sheet1');
  const [gsColumnMapping, setGsColumnMapping] = useState<Record<string, string>>({});
  const [availableSheets, setAvailableSheets] = useState<string[]>([]);
  const [isLoadingSheets, setIsLoadingSheets] = useState(false);
  const [availableColumns, setAvailableColumns] = useState<string[]>([]);
  const [isLoadingColumns, setIsLoadingColumns] = useState(false);
  const [isManualSheetName, setIsManualSheetName] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);

  // Helper to extract Spreadsheet ID if a full Google Sheets URL is pasted
  const extractSpreadsheetId = (input: string) => {
    const trimmed = (input || '').trim();
    const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    return match ? match[1] : trimmed;
  };

  // Fetch sheet tabs from spreadsheet
  const handleFetchSheets = async (targetId?: string) => {
    const rawId = targetId || gsSpreadsheetId;
    const cleanId = extractSpreadsheetId(rawId);
    if (!cleanId) {
      showToastMsg('Please enter a Google Spreadsheet ID or URL', 'warning');
      return;
    }

    if (cleanId !== gsSpreadsheetId) {
      setGsSpreadsheetId(cleanId);
    }

    setIsLoadingSheets(true);
    try {
      const res = await fetch(`${API_BASE}/flows/sheets/meta/${cleanId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to fetch spreadsheet. Check ID and Google Service Account permissions.');
      }

      const sheets = Array.isArray(data.sheets) ? data.sheets : [];
      setAvailableSheets(sheets);

      if (sheets.length > 0) {
        showToastMsg(`Loaded ${sheets.length} sheet tab(s) from spreadsheet`, 'success');
        const selectedSheet = (sheets.includes(gsSheetName) && gsSheetName) ? gsSheetName : sheets[0];
        setGsSheetName(selectedSheet);
        // Automatically fetch columns for this sheet
        handleFetchColumns(cleanId, selectedSheet);
      } else {
        showToastMsg('No sheets found in this spreadsheet', 'warning');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Error fetching spreadsheet tabs', 'error');
    } finally {
      setIsLoadingSheets(false);
    }
  };

  // Fetch column headers from row 1 of the chosen sheet
  const handleFetchColumns = async (sheetId?: string, tabName?: string) => {
    const cleanId = extractSpreadsheetId(sheetId || gsSpreadsheetId);
    const targetSheet = tabName || gsSheetName;
    if (!cleanId || !targetSheet) return;

    setIsLoadingColumns(true);
    try {
      const res = await fetch(`${API_BASE}/flows/sheets/columns/${cleanId}/${encodeURIComponent(targetSheet)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to fetch columns');
      }

      const cols = Array.isArray(data.columns) ? data.columns : [];
      setAvailableColumns(cols);

      // Auto-suggest mappings for unmapped columns if applicable
      setGsColumnMapping(prev => {
        const next = { ...prev };
        cols.forEach((col: string) => {
          if (!next[col]) {
            const clean = col.trim().toLowerCase();
            if (clean.includes('submitted') || clean.includes('timestamp') || clean.includes('date & time')) {
              next[col] = '__submitted_at';
            } else if (clean.includes('phone') || clean.includes('mobile')) {
              next[col] = '__contact_phone';
            } else if (clean.includes('name') && !clean.includes('first') && !clean.includes('last')) {
              next[col] = '__contact_name';
            } else {
              const matched = formFields.find(f =>
                f.label.trim().toLowerCase() === clean ||
                f.fieldId.trim().toLowerCase() === clean
              );
              if (matched) {
                next[col] = matched.fieldId;
              }
            }
          }
        });
        return next;
      });
    } catch (err: any) {
      console.error('Error fetching sheet columns:', err);
    } finally {
      setIsLoadingColumns(false);
    }
  };

  // Fetch all flows
  const fetchFlows = async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`${API_BASE}/flows/native`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success && data.flows) {
        setFlows(data.flows);
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Failed to load WhatsApp Flows', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchFlows();
  }, [token]);

  // Open Builder for New or Edit
  const handleOpenCreate = () => {
    setEditingFlow(null);
    setFormName('travel_inquiry_' + Math.floor(Math.random() * 1000));
    setFormTitle('Basic Information');
    setFormDescription('Collect user travel inquiries and booking preferences');
    setFormCta('Open Form');
    setFormHeader('Basic Information');
    setFormBody('Please fill out the form below to proceed.');
    setFormFooter('Managed by CRM');

    // Default template fields (matches Thrillophilia reference screenshot)
    setFormFields([
      {
        fieldId: 'travel_date',
        label: 'Travel Date',
        type: 'DATE_PICKER',
        required: true
      },
      {
        fieldId: 'travellers_count',
        label: 'Number Of Travellers',
        type: 'NUMBER_INPUT',
        required: true,
        placeholder: 'e.g. 2'
      },
      {
        fieldId: 'additional_details',
        label: 'Additional Details',
        type: 'TEXT_AREA',
        required: false,
        helperText: 'Optional'
      },
      {
        fieldId: 'schedule_call',
        label: 'Schedule a Call 📞',
        type: 'DROPDOWN',
        required: false,
        options: [
          { id: 'slot_1', title: '11:00 AM - 12:00 PM' },
          { id: 'slot_2', title: '3:00 PM - 4:00 PM' },
          { id: 'slot_3', title: '5:00 PM - 6:00 PM' }
        ]
      }
    ]);

    setGsEnabled(false);
    setGsSpreadsheetId('');
    setGsSheetName('Sheet1');
    setGsColumnMapping({});
    setAvailableSheets([]);
    setAvailableColumns([]);
    setIsManualSheetName(false);
    setIsBuilderOpen(true);
  };

  const handleOpenEdit = (flow: WhatsAppFlow) => {
    setEditingFlow(flow);
    setFormName(flow.name);
    setFormTitle(flow.title || 'Basic Information');
    setFormDescription(flow.description || '');
    setFormCta(flow.ctaText || 'Open Form');
    setFormHeader(flow.headerText || flow.title || 'Basic Information');
    setFormBody(flow.bodyText || '');
    setFormFooter(flow.footerText || '');
    setFormFields(flow.fields || []);
    setGsEnabled(!!flow.googleSheets?.enabled);
    setGsSpreadsheetId(flow.googleSheets?.spreadsheetId || '');
    setGsSheetName(flow.googleSheets?.sheetName || 'Sheet1');
    setGsColumnMapping(flow.googleSheets?.columnMapping || {});
    setAvailableSheets([]);
    setAvailableColumns([]);
    setIsManualSheetName(false);

    if (flow.googleSheets?.enabled && flow.googleSheets?.spreadsheetId) {
      setTimeout(() => {
        handleFetchSheets(flow.googleSheets!.spreadsheetId);
      }, 100);
    }

    setIsBuilderOpen(true);
  };

  // Add a new blank field
  const handleAddField = () => {
    const newFieldId = `field_${Date.now()}`;
    setFormFields(prev => [
      ...prev,
      {
        fieldId: newFieldId,
        label: 'New Question',
        type: 'TEXT_INPUT',
        required: false
      }
    ]);
  };

  // Remove a field
  const handleRemoveField = (index: number) => {
    setFormFields(prev => prev.filter((_, idx) => idx !== index));
  };

  // Update a field property
  const handleUpdateField = (index: number, updates: Partial<WhatsAppFlowField>) => {
    setFormFields(prev => prev.map((fld, idx) => (idx === index ? { ...fld, ...updates } : fld)));
  };

  // Save Flow (Draft)
  const handleSaveFlow = async () => {
    if (!formName.trim()) {
      showToastMsg('Identifier name is required', 'warning');
      return;
    }
    if (formFields.length === 0) {
      showToastMsg('Please add at least one form field', 'warning');
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        name: formName,
        title: formTitle,
        description: formDescription,
        ctaText: formCta,
        headerText: formHeader,
        bodyText: formBody,
        footerText: formFooter,
        fields: formFields,
        googleSheets: {
          enabled: gsEnabled,
          spreadsheetId: extractSpreadsheetId(gsSpreadsheetId),
          sheetName: gsSheetName.trim() || 'Sheet1',
          columnMapping: gsColumnMapping
        }
      };

      const url = editingFlow?._id ? `${API_BASE}/flows/native/${editingFlow._id}` : `${API_BASE}/flows/native`;
      const method = editingFlow?._id ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to save flow');
      }

      showToastMsg('Flow saved successfully!', 'success');
      setIsBuilderOpen(false);
      fetchFlows();
    } catch (err: any) {
      showToastMsg(err.message, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // Publish Flow to Meta
  const handlePublishFlow = async (flowId?: string) => {
    const idToPublish = flowId || editingFlow?._id;
    if (!idToPublish) {
      showToastMsg('Please save the flow first before publishing.', 'warning');
      return;
    }

    setIsPublishing(true);
    try {
      const res = await fetch(`${API_BASE}/flows/native/${idToPublish}/publish`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to publish to Meta');
      }

      showToastMsg('🎉 Flow published to Meta WhatsApp successfully!', 'success');
      if (editingFlow && editingFlow._id === idToPublish) {
        setEditingFlow(data.flow);
      }
      fetchFlows();
    } catch (err: any) {
      showToastMsg(err.message, 'error');
    } finally {
      setIsPublishing(false);
    }
  };

  // Unpublish / Inactivate Flow
  const handleUnpublishFlow = async (flowId?: string) => {
    const idToUnpublish = flowId || editingFlow?._id;
    if (!idToUnpublish) return;
    if (!confirm('Are you sure you want to unpublish / make this flow inactive? Customers will no longer be able to submit this form until republished.')) return;

    setIsPublishing(true);
    try {
      const res = await fetch(`${API_BASE}/flows/native/${idToUnpublish}/unpublish`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to unpublish flow');
      }

      showToastMsg('Flow unpublished and set to Draft/Inactive successfully!', 'success');
      if (editingFlow && editingFlow._id === idToUnpublish) {
        setEditingFlow(data.flow);
      }
      fetchFlows();
    } catch (err: any) {
      showToastMsg(err.message, 'error');
    } finally {
      setIsPublishing(false);
    }
  };

  // Delete Flow
  const handleDeleteFlow = async (flowId: string) => {
    if (!confirm('Are you sure you want to delete this flow?')) return;
    try {
      const res = await fetch(`${API_BASE}/flows/native/${flowId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        showToastMsg('Flow deleted successfully', 'success');
        fetchFlows();
      } else {
        throw new Error(data.error);
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Failed to delete flow', 'error');
    }
  };

  // View Submissions
  const handleOpenSubmissions = async (flow: WhatsAppFlow) => {
    setViewingSubmissionsFlow(flow);
    setIsSubmissionsLoading(true);
    try {
      const res = await fetch(`${API_BASE}/flows/native/${flow._id}/submissions`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success && data.submissions) {
        setSubmissions(data.submissions);
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Failed to fetch submissions', 'error');
    } finally {
      setIsSubmissionsLoading(false);
    }
  };

  // Quick Send Flow to Contact
  const handleQuickSend = async () => {
    if (!quickSendFlow || !quickSendPhone.trim()) {
      showToastMsg('Phone number is required', 'warning');
      return;
    }

    setIsSending(true);
    try {
      const res = await fetch(`${API_BASE}/flows/native/${quickSendFlow._id}/send`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          phone: quickSendPhone.trim()
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to send form');
      }

      showToastMsg(`🚀 Form sent to ${quickSendPhone}!`, 'success');
      setQuickSendFlow(null);
      setQuickSendPhone('');
    } catch (err: any) {
      showToastMsg(err.message, 'error');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto', color: '#1e293b' }}>
      {/* Top Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ background: '#00a884', color: '#fff', padding: '8px', borderRadius: '10px', display: 'flex' }}>
              <FileText size={22} />
            </div>
            <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 800, color: 'var(--text-main, #0f172a)' }}>
              WhatsApp Native Forms (Flows)
            </h1>
          </div>
          <p style={{ margin: '6px 0 0 0', fontSize: '14px', color: 'var(--text-muted, #64748b)' }}>
            Send interactive native form popups to customers inside WhatsApp and automatically record submissions into Google Sheets.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            onClick={fetchFlows}
            className="btn btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 16px', borderRadius: '10px' }}
            disabled={isLoading}
          >
            <RefreshCw size={16} className={isLoading ? 'spin' : ''} />
            <span>Refresh</span>
          </button>
          <button
            onClick={handleOpenCreate}
            className="btn btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 20px', borderRadius: '10px', background: '#00a884', border: 'none', fontWeight: 600 }}
          >
            <Plus size={18} />
            <span>Create New Form</span>
          </button>
        </div>
      </div>

      {/* Flows Grid */}
      {isLoading ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: '#64748b' }}>
          <RefreshCw size={28} className="spin" style={{ margin: '0 auto 12px auto' }} />
          <p>Loading WhatsApp Flows...</p>
        </div>
      ) : flows.length === 0 ? (
        <div style={{
          background: 'var(--bg-card, #ffffff)',
          borderRadius: '16px',
          border: '1.5px dashed var(--border-color, #cbd5e1)',
          padding: '48px 24px',
          textAlign: 'center'
        }}>
          <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: 'rgba(0, 168, 132, 0.1)', color: '#00a884', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px auto' }}>
            <Sparkles size={32} />
          </div>
          <h3 style={{ margin: '0 0 8px 0', fontSize: '18px', fontWeight: 700 }}>No WhatsApp Forms Created Yet</h3>
          <p style={{ margin: '0 0 20px 0', fontSize: '14px', color: '#64748b', maxWidth: '500px', marginLeft: 'auto', marginRight: 'auto' }}>
            Build your first interactive form (like <strong>Basic Information</strong>) to collect travel dates, traveller counts, or custom inquiries directly inside WhatsApp without opening external browsers.
          </p>
          <button
            onClick={handleOpenCreate}
            className="btn btn-primary"
            style={{ padding: '10px 24px', borderRadius: '10px', background: '#00a884', border: 'none', fontWeight: 600 }}
          >
            + Create First Form
          </button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: '20px' }}>
          {flows.map((flow) => {
            const isPublished = flow.status === 'PUBLISHED';
            const gsActive = flow.googleSheets?.enabled && flow.googleSheets?.spreadsheetId;

            return (
              <div
                key={flow._id}
                style={{
                  background: 'var(--bg-card, #ffffff)',
                  borderRadius: '16px',
                  border: '1px solid var(--border-color, #e2e8f0)',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.03)',
                  padding: '20px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  transition: 'all 0.2s ease'
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
                    <div>
                      <span style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontSize: '11px',
                        fontWeight: 700,
                        padding: '3px 8px',
                        borderRadius: '12px',
                        background: isPublished ? '#dcfce7' : '#fef3c7',
                        color: isPublished ? '#15803d' : '#b45309'
                      }}>
                        {isPublished ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
                        {flow.status}
                      </span>
                      <h3 style={{ margin: '8px 0 2px 0', fontSize: '17px', fontWeight: 700, color: 'var(--text-main, #0f172a)' }}>
                        {flow.title || flow.name}
                      </h3>
                      <span style={{ fontSize: '12px', color: '#64748b' }}>
                        ID: <code>{flow.name}</code>
                      </span>
                    </div>

                    <div style={{ display: 'flex', gap: '4px' }}>
                      <button
                        onClick={() => handleDeleteFlow(flow._id!)}
                        title="Delete Flow"
                        style={{ border: 'none', background: 'transparent', color: '#94a3b8', cursor: 'pointer', padding: '6px', borderRadius: '6px' }}
                        onMouseEnter={e => e.currentTarget.style.color = '#ef4444'}
                        onMouseLeave={e => e.currentTarget.style.color = '#94a3b8'}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>

                  {flow.description && (
                    <p style={{ margin: '0 0 14px 0', fontSize: '13px', color: '#64748b', lineHeight: 1.4 }}>
                      {flow.description}
                    </p>
                  )}

                  <div style={{ background: 'var(--bg-secondary, #f8fafc)', borderRadius: '10px', padding: '12px', marginBottom: '16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px' }}>
                      <span style={{ color: '#64748b', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Layers size={14} /> Fields Configured:
                      </span>
                      <strong>{flow.fields?.length || 0} fields</strong>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px' }}>
                      <span style={{ color: '#64748b', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <FileSpreadsheet size={14} /> Google Sheets Sync:
                      </span>
                      <span style={{ color: gsActive ? '#059669' : '#94a3b8', fontWeight: 600 }}>
                        {gsActive ? 'Enabled ✅' : 'Off'}
                      </span>
                    </div>

                    {flow.metaFlowId && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#64748b' }}>
                        <span>Meta Flow ID:</span>
                        <code style={{ fontSize: '11px', color: '#0284c7' }}>{flow.metaFlowId}</code>
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', borderTop: '1px solid #f1f5f9', paddingTop: '14px' }}>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      onClick={() => handleOpenEdit(flow)}
                      className="btn btn-secondary"
                      style={{ flex: 1, padding: '8px', borderRadius: '8px', fontSize: '13px', fontWeight: 600 }}
                    >
                      Edit Form
                    </button>
                    <button
                      onClick={() => handleOpenSubmissions(flow)}
                      className="btn btn-secondary"
                      style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 12px', borderRadius: '8px', fontSize: '13px', fontWeight: 600 }}
                    >
                      <Table size={14} /> Submissions
                    </button>
                  </div>

                  {isPublished ? (
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        onClick={() => {
                          setQuickSendFlow(flow);
                          setQuickSendPhone('');
                        }}
                        className="btn btn-primary"
                        style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '9px', borderRadius: '8px', fontSize: '13px', fontWeight: 600, background: '#00a884', border: 'none' }}
                      >
                        <Send size={14} /> Test Send Form
                      </button>
                      <button
                        onClick={() => handleUnpublishFlow(flow._id)}
                        className="btn btn-secondary"
                        disabled={isPublishing}
                        title="Unpublish / Inactivate this form"
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '9px 12px', borderRadius: '8px', fontSize: '12.5px', fontWeight: 600, color: '#dc2626', borderColor: '#fca5a5', background: '#fef2f2', cursor: 'pointer' }}
                      >
                        <PauseCircle size={14} /> Unpublish
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => handlePublishFlow(flow._id)}
                      className="btn btn-primary"
                      disabled={isPublishing}
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '9px', borderRadius: '8px', fontSize: '13px', fontWeight: 600, background: '#2563eb', border: 'none' }}
                    >
                      <UploadCloud size={14} /> {isPublishing ? 'Publishing to Meta...' : 'Publish to WhatsApp'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ========================================================= */}
      {/* VISUAL FORM BUILDER & LIVE MOBILE PREVIEW MODAL           */}
      {/* ========================================================= */}
      {isBuilderOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(15, 23, 42, 0.75)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          padding: '20px'
        }}>
          <div style={{
            background: 'var(--bg-main, #ffffff)',
            borderRadius: '20px',
            width: '100%',
            maxWidth: '1200px',
            height: '90vh',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)'
          }}>
            {/* Modal Header */}
            <div style={{
              padding: '16px 24px',
              borderBottom: '1px solid var(--border-color, #e2e8f0)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>
                  {editingFlow ? `Edit Form: ${formTitle}` : 'Create WhatsApp Native Form (Flow)'}
                </h2>
                <span style={{ fontSize: '12px', color: '#64748b' }}>
                  Interactive mobile screen configuration with instant Google Sheets sync
                </span>
              </div>

              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setIsBuilderOpen(false)}
                  className="btn btn-secondary"
                  style={{ padding: '8px 16px', borderRadius: '8px' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveFlow}
                  disabled={isSaving}
                  className="btn btn-primary"
                  style={{ padding: '8px 20px', borderRadius: '8px', background: '#00a884', border: 'none', fontWeight: 600 }}
                >
                  {isSaving ? 'Saving...' : 'Save Form'}
                </button>

                {editingFlow?._id && (
                  editingFlow.status === 'PUBLISHED' ? (
                    <button
                      type="button"
                      onClick={() => handleUnpublishFlow(editingFlow._id)}
                      disabled={isPublishing}
                      className="btn btn-secondary"
                      title="Unpublish or make this form inactive on WhatsApp"
                      style={{ padding: '8px 14px', borderRadius: '8px', color: '#dc2626', borderColor: '#fca5a5', background: '#fef2f2', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
                    >
                      <PauseCircle size={15} /> {isPublishing ? 'Unpublishing...' : 'Unpublish / Deactivate'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handlePublishFlow(editingFlow._id)}
                      disabled={isPublishing}
                      className="btn btn-primary"
                      title="Publish form to Meta WhatsApp"
                      style={{ padding: '8px 14px', borderRadius: '8px', background: '#2563eb', border: 'none', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
                    >
                      <UploadCloud size={15} /> {isPublishing ? 'Publishing...' : 'Publish to WhatsApp'}
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Modal Body: Two Columns (Left Editor, Right Live Phone Preview) */}
            <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
              {/* Left Column: Form Fields & Settings */}
              <div style={{ flex: 1, overflowY: 'auto', padding: '24px', borderRight: '1px solid var(--border-color, #e2e8f0)' }}>
                {/* General Settings */}
                <div style={{ marginBottom: '24px' }}>
                  <h4 style={{ margin: '0 0 12px 0', fontSize: '14px', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#64748b' }}>
                    1. Form Information
                  </h4>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '14px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px' }}>
                        Screen Title (Displayed at top of Form) *
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        value={formTitle}
                        onChange={e => {
                          setFormTitle(e.target.value);
                          if (!formHeader) setFormHeader(e.target.value);
                        }}
                        placeholder="Basic Information"
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px' }}>
                        Internal Name / Identifier *
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        value={formName}
                        onChange={e => setFormName(e.target.value)}
                        placeholder="basic_travel_info"
                        disabled={!!editingFlow}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px' }}>
                        Button CTA Text (On chat card)
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        value={formCta}
                        onChange={e => setFormCta(e.target.value)}
                        placeholder="Open Form"
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px' }}>
                        Chat Message Header
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        value={formHeader}
                        onChange={e => setFormHeader(e.target.value)}
                        placeholder="Basic Information"
                      />
                    </div>
                  </div>
                </div>

                {/* Form Fields Section */}
                <div style={{ marginBottom: '24px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                    <h4 style={{ margin: 0, fontSize: '14px', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#64748b' }}>
                      2. Form Questions & Fields ({formFields.length})
                    </h4>
                    <button
                      type="button"
                      onClick={handleAddField}
                      className="btn btn-secondary"
                      style={{ fontSize: '12px', padding: '5px 12px', borderRadius: '6px', display: 'flex', alignItems: 'center', gap: '4px' }}
                    >
                      <Plus size={14} /> Add Field
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {formFields.map((field, idx) => (
                      <div
                        key={idx}
                        style={{
                          background: 'var(--bg-secondary, #f8fafc)',
                          borderRadius: '12px',
                          border: '1px solid var(--border-color, #e2e8f0)',
                          padding: '14px'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                          <span style={{ fontSize: '12px', fontWeight: 700, color: '#00a884' }}>
                            Field #{idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveField(idx)}
                            style={{ border: 'none', background: 'transparent', color: '#ef4444', cursor: 'pointer', padding: '4px' }}
                            title="Remove field"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1.5fr', gap: '10px', marginBottom: '10px' }}>
                          <div>
                            <label style={{ fontSize: '11px', color: '#64748b', display: 'block', marginBottom: '2px' }}>
                              Field Label
                            </label>
                            <input
                              type="text"
                              className="form-control"
                              value={field.label}
                              onChange={e => handleUpdateField(idx, { label: e.target.value })}
                              placeholder="e.g. Travel Date"
                            />
                          </div>

                          <div>
                            <label style={{ fontSize: '11px', color: '#64748b', display: 'block', marginBottom: '2px' }}>
                              Input Type
                            </label>
                            <select
                              className="form-control"
                              value={field.type}
                              onChange={e => handleUpdateField(idx, { type: e.target.value as any })}
                            >
                              <option value="DATE_PICKER">📅 Date Picker</option>
                              <option value="NUMBER_INPUT">🔢 Number Input</option>
                              <option value="TEXT_INPUT">🔤 Short Text</option>
                              <option value="TEXT_AREA">📝 Multi-line Text</option>
                              <option value="DROPDOWN">⌄ Dropdown Selection</option>
                              <option value="RADIO">🔘 Radio Choice</option>
                            </select>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                          <div style={{ flex: 1 }}>
                            <input
                              type="text"
                              className="form-control"
                              style={{ fontSize: '12px', padding: '6px 10px' }}
                              value={field.helperText || ''}
                              onChange={e => handleUpdateField(idx, { helperText: e.target.value })}
                              placeholder="Helper text / placeholder (e.g. Optional)"
                            />
                          </div>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer', userSelect: 'none' }}>
                            <input
                              type="checkbox"
                              checked={field.required}
                              onChange={e => handleUpdateField(idx, { required: e.target.checked })}
                            />
                            Required
                          </label>
                        </div>

                        {/* Dropdown Options Editor */}
                        {(field.type === 'DROPDOWN' || field.type === 'RADIO') && (
                          <div style={{ marginTop: '10px', borderTop: '1px dashed #cbd5e1', paddingTop: '8px' }}>
                            <label style={{ fontSize: '11px', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '4px' }}>
                              Options List:
                            </label>
                            {(field.options || []).map((opt, optIdx) => (
                              <div key={optIdx} style={{ display: 'flex', gap: '6px', marginBottom: '6px' }}>
                                <input
                                  type="text"
                                  className="form-control"
                                  style={{ fontSize: '12px', padding: '4px 8px' }}
                                  value={opt.title}
                                  onChange={e => {
                                    const nextOpts = [...(field.options || [])];
                                    nextOpts[optIdx] = { ...opt, title: e.target.value };
                                    handleUpdateField(idx, { options: nextOpts });
                                  }}
                                  placeholder={`Option ${optIdx + 1}`}
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextOpts = (field.options || []).filter((_, i) => i !== optIdx);
                                    handleUpdateField(idx, { options: nextOpts });
                                  }}
                                  style={{ border: 'none', background: 'transparent', color: '#94a3b8', cursor: 'pointer' }}
                                >
                                  ×
                                </button>
                              </div>
                            ))}
                            <button
                              type="button"
                              onClick={() => {
                                const nextOpts = [...(field.options || []), { id: `opt_${Date.now()}`, title: 'New Option' }];
                                handleUpdateField(idx, { options: nextOpts });
                              }}
                              style={{ fontSize: '11px', color: '#00a884', background: 'transparent', border: 'none', cursor: 'pointer', padding: 0 }}
                            >
                              + Add Option
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Google Sheets Sync Settings */}
                <div style={{ background: 'rgba(16, 185, 129, 0.05)', border: '1px solid rgba(16, 185, 129, 0.2)', borderRadius: '14px', padding: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <FileSpreadsheet size={18} color="#059669" />
                      <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 700, color: '#065f46' }}>
                        Google Sheets Auto-Sync
                      </h4>
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer', color: '#065f46' }}>
                      <input
                        type="checkbox"
                        checked={gsEnabled}
                        onChange={e => setGsEnabled(e.target.checked)}
                        style={{ accentColor: '#059669', width: '16px', height: '16px' }}
                      />
                      Enable Auto-Append
                    </label>
                  </div>

                  {gsEnabled && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '12px' }}>
                      {/* Spreadsheet ID with Fetch Button */}
                      <div>
                        <label style={{ fontSize: '11.5px', color: '#334155', fontWeight: 600, display: 'block', marginBottom: '4px' }}>
                          Google Spreadsheet ID or URL *
                        </label>
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <input
                            type="text"
                            className="form-control"
                            style={{ fontSize: '12.5px', flex: 1 }}
                            value={gsSpreadsheetId}
                            onChange={e => setGsSpreadsheetId(e.target.value)}
                            placeholder="e.g. 1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms (or paste full URL)"
                          />
                          <button
                            type="button"
                            onClick={() => handleFetchSheets()}
                            disabled={isLoadingSheets || !gsSpreadsheetId.trim()}
                            style={{
                              background: '#059669',
                              color: '#ffffff',
                              border: 'none',
                              borderRadius: '8px',
                              padding: '0 14px',
                              fontSize: '12px',
                              fontWeight: 600,
                              cursor: (isLoadingSheets || !gsSpreadsheetId.trim()) ? 'not-allowed' : 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '6px',
                              opacity: (isLoadingSheets || !gsSpreadsheetId.trim()) ? 0.6 : 1,
                              whiteSpace: 'nowrap',
                              boxShadow: '0 2px 6px rgba(5, 150, 105, 0.25)'
                            }}
                          >
                            <RefreshCw size={13} className={isLoadingSheets ? 'animate-spin' : ''} />
                            <span>{isLoadingSheets ? 'Loading...' : 'Fetch Sheets'}</span>
                          </button>
                        </div>
                        <span style={{ fontSize: '10.5px', color: '#64748b', marginTop: '3px', display: 'block' }}>
                          Paste your Google Spreadsheet ID or link, then click <strong>Fetch Sheets</strong> to load tabs automatically.
                        </span>
                      </div>

                      {/* Sheet / Tab Name Dropdown */}
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                          <label style={{ fontSize: '11.5px', color: '#334155', fontWeight: 600, margin: 0 }}>
                            Sheet / Tab Name *
                          </label>
                          {availableSheets.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setIsManualSheetName(!isManualSheetName)}
                              style={{
                                background: 'transparent',
                                border: 'none',
                                color: '#059669',
                                fontSize: '11px',
                                fontWeight: 600,
                                cursor: 'pointer',
                                textDecoration: 'underline'
                              }}
                            >
                              {isManualSheetName ? '📋 Pick from Loaded Tabs' : '✏️ Type Custom Sheet Name'}
                            </button>
                          )}
                        </div>

                        {availableSheets.length > 0 && !isManualSheetName ? (
                          <div style={{ position: 'relative' }}>
                            <select
                              className="form-control"
                              style={{ fontSize: '12.5px', fontWeight: 600, color: '#065f46', borderColor: '#10b981' }}
                              value={gsSheetName}
                              onChange={e => {
                                const newSheet = e.target.value;
                                setGsSheetName(newSheet);
                                handleFetchColumns(gsSpreadsheetId, newSheet);
                              }}
                            >
                              {availableSheets.map(sName => (
                                <option key={sName} value={sName}>
                                  📄 {sName}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <input
                            type="text"
                            className="form-control"
                            style={{ fontSize: '12.5px' }}
                            value={gsSheetName}
                            onChange={e => setGsSheetName(e.target.value)}
                            placeholder="Sheet1"
                          />
                        )}
                        <span style={{ fontSize: '10.5px', color: '#64748b', marginTop: '3px', display: 'block' }}>
                          Submissions will be appended as new rows into this sheet tab.
                        </span>
                      </div>

                      {/* Column-wise Data Mapping Section */}
                      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px', marginTop: '4px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                          <div>
                            <span style={{ fontSize: '12px', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span>📊</span> Column-wise Data Mapping
                            </span>
                            <span style={{ fontSize: '10.5px', color: '#64748b' }}>
                              Choose what customer response is saved into each Google Sheet column:
                            </span>
                          </div>
                          {gsSheetName && (
                            <button
                              type="button"
                              onClick={() => handleFetchColumns(gsSpreadsheetId, gsSheetName)}
                              disabled={isLoadingColumns}
                              style={{
                                background: 'rgba(5, 150, 105, 0.08)',
                                color: '#059669',
                                border: '1px solid rgba(5, 150, 105, 0.3)',
                                borderRadius: '6px',
                                padding: '4px 8px',
                                fontSize: '11px',
                                fontWeight: 600,
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                            >
                              <RefreshCw size={11} className={isLoadingColumns ? 'animate-spin' : ''} />
                              <span>{isLoadingColumns ? 'Refreshing...' : 'Refresh Columns'}</span>
                            </button>
                          )}
                        </div>

                        {isLoadingColumns ? (
                          <div style={{ padding: '16px', textAlign: 'center', color: '#64748b', fontSize: '11.5px' }}>
                            <RefreshCw size={16} className="animate-spin" style={{ margin: '0 auto 6px', color: '#059669' }} />
                            Fetching sheet header columns from Google Sheets...
                          </div>
                        ) : availableColumns.length > 0 ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '260px', overflowY: 'auto', paddingRight: '4px' }}>
                            {availableColumns.map((colName, idx) => {
                              const colLetter = String.fromCharCode(65 + (idx % 26)) + (idx >= 26 ? Math.floor(idx / 26) : '');
                              const currentMapping = gsColumnMapping[colName] || '';
                              return (
                                <div
                                  key={idx}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '10px',
                                    background: '#f8fafc',
                                    border: '1px solid #e2e8f0',
                                    borderRadius: '8px',
                                    padding: '8px 10px'
                                  }}
                                >
                                  {/* Left: Column Name & Letter */}
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: 0 }}>
                                    <span style={{
                                      background: '#e2e8f0',
                                      color: '#475569',
                                      fontSize: '10px',
                                      fontWeight: 700,
                                      padding: '2px 6px',
                                      borderRadius: '4px'
                                    }}>
                                      Col {colLetter}
                                    </span>
                                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#1e293b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={colName}>
                                      {colName}
                                    </span>
                                  </div>

                                  <span style={{ color: '#94a3b8', fontSize: '12px' }}>➔</span>

                                  {/* Right: Select what to save */}
                                  <div style={{ flex: 1.2 }}>
                                    <select
                                      className="form-control"
                                      style={{
                                        fontSize: '11.5px',
                                        padding: '4px 8px',
                                        height: '32px',
                                        borderColor: currentMapping ? '#059669' : '#cbd5e1',
                                        background: currentMapping ? '#f0fdf4' : '#ffffff',
                                        color: currentMapping ? '#065f46' : '#64748b',
                                        fontWeight: currentMapping ? 600 : 400
                                      }}
                                      value={currentMapping}
                                      onChange={e => {
                                        const val = e.target.value;
                                        setGsColumnMapping(prev => ({
                                          ...prev,
                                          [colName]: val
                                        }));
                                      }}
                                    >
                                      <option value="">-- Skip / Leave Blank --</option>
                                      <optgroup label="📋 Form Questions">
                                        {formFields.map(f => (
                                          <option key={f.fieldId} value={f.fieldId}>
                                            📝 {f.label} ({f.type})
                                          </option>
                                        ))}
                                      </optgroup>
                                      <optgroup label="⚙️ Standard CRM Details">
                                        <option value="__submitted_at">📅 Submission Date & Time</option>
                                        <option value="__contact_phone">📞 Customer Phone Number</option>
                                        <option value="__contact_name">👤 Customer Name</option>
                                        <option value="__submission_id">🆔 Submission ID</option>
                                      </optgroup>
                                    </select>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div style={{ background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: '8px', padding: '12px', fontSize: '11px', color: '#64748b', lineHeight: 1.5 }}>
                            {availableSheets.length > 0 ? (
                              <span>
                                ℹ️ No column headers were detected in Row 1 of <strong>{gsSheetName}</strong>.
                                <br />
                                Add your column names in Row 1 of your Google Sheet and click <strong>Refresh Columns</strong>, or leave as-is and standard headers will be created automatically on first submission.
                              </span>
                            ) : (
                              <span>
                                💡 Click <strong>Fetch Sheets</strong> above to load the sheets and columns from your Google Spreadsheet automatically.
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Live WhatsApp Mobile Simulator */}
              <div style={{
                width: '420px',
                background: '#0c1317',
                padding: '24px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                overflowY: 'auto'
              }}>
                <span style={{ color: '#8696a0', fontSize: '12px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '12px' }}>
                  Live WhatsApp Mobile Preview
                </span>

                {/* iPhone / Android WhatsApp Frame */}
                <div style={{
                  width: '320px',
                  background: '#111b21',
                  borderRadius: '32px',
                  border: '8px solid #202c33',
                  boxShadow: '0 20px 40px rgba(0,0,0,0.6)',
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                  position: 'relative'
                }}>
                  {/* Status Bar */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 16px', fontSize: '11px', color: '#ffffff', fontWeight: 600 }}>
                    <span>9:41</span>
                    <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                      <span>5G</span>
                      <span>100%</span>
                    </div>
                  </div>

                  {/* Flow Header Modal Bar */}
                  <div style={{
                    padding: '10px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    borderBottom: '1px solid rgba(255,255,255,0.06)'
                  }}>
                    <span style={{ color: '#00a884', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>
                      Cancel
                    </span>
                    <span style={{ color: '#e9edef', fontSize: '14px', fontWeight: 700 }}>
                      {formTitle || 'Basic Information'}
                    </span>
                    <span style={{ color: '#8696a0', fontSize: '16px' }}>•••</span>
                  </div>

                  {/* Flow Body Preview */}
                  <div style={{ padding: '16px 14px', minHeight: '340px', maxHeight: '420px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {formFields.map((field, idx) => (
                      <div
                        key={idx}
                        style={{
                          background: '#202c33',
                          borderRadius: '12px',
                          padding: '12px 14px',
                          border: '1px solid rgba(255,255,255,0.05)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between'
                        }}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                          <span style={{ color: '#e9edef', fontSize: '13px', fontWeight: 600 }}>
                            {field.label}
                          </span>
                          {field.helperText && (
                            <span style={{ color: '#8696a0', fontSize: '11px', marginTop: '2px' }}>
                              {field.helperText}
                            </span>
                          )}
                        </div>

                        {field.type === 'DATE_PICKER' && (
                          <Calendar size={16} color="#8696a0" />
                        )}
                        {field.type === 'DROPDOWN' && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#8696a0', fontSize: '11px' }}>
                            <span>Select</span>
                            <ChevronRight size={14} />
                          </div>
                        )}
                        {field.type === 'NUMBER_INPUT' && (
                          <span style={{ color: '#8696a0', fontSize: '11px' }}>123</span>
                        )}
                      </div>
                    ))}

                    {/* Submit Button */}
                    <div style={{ marginTop: 'auto', paddingTop: '16px' }}>
                      <button
                        type="button"
                        style={{
                          width: '100%',
                          background: '#00a884',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '24px',
                          padding: '12px',
                          fontSize: '14px',
                          fontWeight: 700,
                          cursor: 'default'
                        }}
                      >
                        Submit
                      </button>
                      <div style={{ textAlign: 'center', marginTop: '8px', fontSize: '10px', color: '#8696a0' }}>
                        Managed by Thrillophilia. <span style={{ color: '#00a884' }}>Learn more</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SUBMISSIONS TABLE MODAL                                   */}
      {/* ========================================================= */}
      {viewingSubmissionsFlow && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(15, 23, 42, 0.75)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          padding: '20px'
        }}>
          <div style={{
            background: 'var(--bg-main, #ffffff)',
            borderRadius: '20px',
            width: '100%',
            maxWidth: '1000px',
            maxHeight: '85vh',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden'
          }}>
            <div style={{ padding: '16px 24px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>
                  Submissions: {viewingSubmissionsFlow.title}
                </h3>
                <span style={{ fontSize: '12px', color: '#64748b' }}>
                  {submissions.length} responses recorded
                </span>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                {viewingSubmissionsFlow.googleSheets?.spreadsheetId && (
                  <a
                    href={`https://docs.google.com/spreadsheets/d/${viewingSubmissionsFlow.googleSheets.spreadsheetId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-secondary"
                    style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', borderRadius: '8px', textDecoration: 'none' }}
                  >
                    <ExternalLink size={14} /> Open in Google Sheets
                  </a>
                )}
                <button
                  onClick={() => setViewingSubmissionsFlow(null)}
                  className="btn btn-secondary"
                  style={{ padding: '6px 14px', borderRadius: '8px' }}
                >
                  Close
                </button>
              </div>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '20px' }}>
              {isSubmissionsLoading ? (
                <div style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                  <RefreshCw size={24} className="spin" style={{ margin: '0 auto 8px auto' }} />
                  <p>Loading submissions...</p>
                </div>
              ) : submissions.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                  <p>No submissions recorded yet for this form.</p>
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0', textAlign: 'left' }}>
                      <th style={{ padding: '10px 12px' }}>Customer</th>
                      <th style={{ padding: '10px 12px' }}>Submitted At</th>
                      <th style={{ padding: '10px 12px' }}>Answers</th>
                      <th style={{ padding: '10px 12px' }}>Google Sheets</th>
                    </tr>
                  </thead>
                  <tbody>
                    {submissions.map(sub => (
                      <tr key={sub._id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '12px' }}>
                          <strong>{sub.contactName || 'Customer'}</strong>
                          <div style={{ color: '#64748b', fontSize: '12px' }}>+{sub.contactPhone}</div>
                        </td>
                        <td style={{ padding: '12px', color: '#64748b' }}>
                          {new Date(sub.submittedAt).toLocaleString()}
                        </td>
                        <td style={{ padding: '12px' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                            {Object.entries(sub.answers || {}).map(([k, v]) => (
                              <span key={k}>
                                <strong style={{ color: '#475569' }}>{k}:</strong> {String(v)}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td style={{ padding: '12px' }}>
                          <span style={{
                            padding: '3px 8px',
                            borderRadius: '10px',
                            fontSize: '11px',
                            fontWeight: 700,
                            background: sub.googleSheetsStatus === 'SYNCED' ? '#dcfce7' : '#fee2e2',
                            color: sub.googleSheetsStatus === 'SYNCED' ? '#15803d' : '#b91c1c'
                          }}>
                            {sub.googleSheetsStatus}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* QUICK TEST SEND MODAL                                     */}
      {/* ========================================================= */}
      {quickSendFlow && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(15, 23, 42, 0.75)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          padding: '20px'
        }}>
          <div style={{
            background: 'var(--bg-main, #ffffff)',
            borderRadius: '20px',
            width: '100%',
            maxWidth: '460px',
            padding: '24px',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)'
          }}>
            <h3 style={{ margin: '0 0 6px 0', fontSize: '18px', fontWeight: 700 }}>
              Send Form: {quickSendFlow.title}
            </h3>
            <p style={{ margin: '0 0 16px 0', fontSize: '13px', color: '#64748b' }}>
              Enter the recipient's WhatsApp phone number with country code (e.g. 919876543210).
            </p>

            <div style={{ marginBottom: '20px' }}>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
                Recipient Phone Number *
              </label>
              <input
                type="text"
                className="form-control"
                value={quickSendPhone}
                onChange={e => setQuickSendPhone(e.target.value)}
                placeholder="919876543210"
                autoFocus
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setQuickSendFlow(null)}
                className="btn btn-secondary"
                style={{ padding: '8px 16px', borderRadius: '8px' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleQuickSend}
                disabled={isSending || !quickSendPhone.trim()}
                className="btn btn-primary"
                style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 20px', borderRadius: '8px', background: '#00a884', border: 'none', fontWeight: 600 }}
              >
                <Send size={14} /> {isSending ? 'Sending...' : 'Send WhatsApp Form'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FlowsPanel;
