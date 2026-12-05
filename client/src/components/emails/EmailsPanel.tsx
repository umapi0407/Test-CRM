import React, { useState, useEffect, Suspense } from 'react';
import {
  Mail,
  Plus,
  Pause,
  Play,
  Copy,
  Trash2,
  Edit,
  Clock,
  Search,
  Sparkles,
  Server,
  Inbox
} from 'lucide-react';
const EmailAccountModal = React.lazy(() => import('./EmailAccountModal').then(m => ({ default: m.EmailAccountModal })));
const EmailWorkflowCanvasModal = React.lazy(() => import('./EmailWorkflowCanvasModal').then(m => ({ default: m.EmailWorkflowCanvasModal })));
const EmailExecutionLogsModal = React.lazy(() => import('./EmailExecutionLogsModal').then(m => ({ default: m.EmailExecutionLogsModal })));
const GmailInboxView = React.lazy(() => import('./GmailInboxView').then(m => ({ default: m.GmailInboxView })));

interface EmailsPanelProps {
  token: string;
  API_BASE: string;
  showToastMsg: (msg: string, type?: 'success' | 'error') => void;
}

export const EmailsPanel: React.FC<EmailsPanelProps> = ({ token, API_BASE, showToastMsg }) => {
  const [activeSubTab, setActiveSubTab] = useState<'agents' | 'accounts' | 'logs'>('agents');
  
  // Workflows & Accounts State
  const [workflows, setWorkflows] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');


  // Modals State
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [isCanvasModalOpen, setIsCanvasModalOpen] = useState(false);
  const [isLogsModalOpen, setIsLogsModalOpen] = useState(false);
  const [isGmailOpen, setIsGmailOpen] = useState(false);
  const [selectedWorkflow, setSelectedWorkflow] = useState<any | null>(null);
  const [selectedLogWfId, setSelectedLogWfId] = useState<string | undefined>(undefined);

  // Fetch Workflows & Accounts
  const fetchData = async () => {
    setLoading(true);
    try {
      const [wfRes, accRes] = await Promise.all([
        fetch(`${API_BASE}/emails/workflows`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_BASE}/emails/accounts`, { headers: { Authorization: `Bearer ${token}` } })
      ]);

      const wfData = await wfRes.json();
      const accData = await accRes.json();

      if (wfData.success) setWorkflows(wfData.data || []);
      if (accData.success) setAccounts(accData.data || []);
    } catch (err) {
      console.error('Failed to fetch Emails panel data:', err);
    } finally {
      setLoading(false);
      console.log(loading)
      console.log(setSelectedLogWfId("iaihsish"))
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Create New Workflow Agent
  const handleCreateAgent = async () => {
    try {
      const res = await fetch(`${API_BASE}/emails/workflows`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          name: 'New IndiaMART Email Agent',
          description: 'Extracts customer lead info from email and sends WhatsApp message & email response.'
        })
      });

      const data = await res.json();
      if (data.success && data.data) {
        showToastMsg('Email Agent created successfully!', 'success');
        setSelectedWorkflow(data.data);
        setIsCanvasModalOpen(true);
        fetchData();
      } else {
        throw new Error(data.error || 'Failed to create agent');
      }
    } catch (err: any) {
      showToastMsg(err.message, 'error');
    }
  };

  // Toggle Active State
  const handleToggleActive = async (id: string) => {
    try {
      const res = await fetch(`${API_BASE}/emails/workflows/${id}/toggle`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        showToastMsg(data.message, 'success');
        fetchData();
      }
    } catch (err: any) {
      showToastMsg(err.message, 'error');
    }
  };

  // Duplicate Workflow
  const handleDuplicate = async (id: string) => {
    try {
      const res = await fetch(`${API_BASE}/emails/workflows/${id}/duplicate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        showToastMsg('Workflow duplicated successfully!', 'success');
        fetchData();
      }
    } catch (err: any) {
      showToastMsg(err.message, 'error');
    }
  };

  // Delete Workflow
  const handleDeleteWorkflow = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this Email Agent Workflow?')) return;
    try {
      const res = await fetch(`${API_BASE}/emails/workflows/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        showToastMsg('Workflow deleted', 'success');
        fetchData();
      }
    } catch (err: any) {
      showToastMsg(err.message, 'error');
    }
  };

  // Delete Email Account
  const handleDeleteAccount = async (id: string) => {
    if (!window.confirm('Are you sure you want to remove this email account?')) return;
    try {
      const res = await fetch(`${API_BASE}/emails/accounts/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        showToastMsg('Email account removed', 'success');
        fetchData();
      }
    } catch (err: any) {
      showToastMsg(err.message, 'error');
    }
  };

  const filteredWorkflows = workflows.filter((w) =>
    w.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (w.description && w.description.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  return (
    <div style={{ flex: 1, backgroundColor: 'var(--bg-main, #f4eee7)', color: '#1e293b', display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      {/* Top Header */}
      <div className="emails-panel-header">
        <div className="emails-header-title">
          <div className="emails-header-icon">
            <Mail size={22} style={{ color: '#2563eb' }} />
          </div>
          <div>
            <h2>Emails & Email Agents</h2>
            <span className="emails-header-subtitle">Visual Email Automation Workflows, Lead Extraction & Connected Accounts</span>
          </div>
        </div>

        <div className="emails-header-actions">
          <button
            onClick={() => setIsLogsModalOpen(true)}
            className="emails-action-btn"
            title="Execution Logs"
          >
            <Clock size={14} style={{ color: '#059669' }} /> <span>Execution Logs</span>
          </button>

          <button
            onClick={() => setIsGmailOpen(true)}
            className="emails-action-btn gmail-btn"
            title="Gmail Inbox"
          >
            <Inbox size={14} style={{ color: '#dc2626' }} /> <span>Gmail</span>
          </button>

          <button
            onClick={() => setIsAccountModalOpen(true)}
            className="emails-action-btn account-btn"
            title="Connect Email Account"
          >
            <Server size={14} style={{ color: '#0284c7' }} /> <span>Connect Account</span>
          </button>

          <button
            onClick={handleCreateAgent}
            className="emails-action-btn create-btn"
            title="Create Email Agent"
          >
            <Plus size={16} /> <span>Create Agent</span>
          </button>
        </div>
      </div>

      {/* Sub-Tab Navigation Bar */}
      <div className="emails-subtabs-bar" style={{ padding: '0 24px', borderBottom: '1px solid #e2e8f0', backgroundColor: '#ffffff', display: 'flex', gap: '20px' }}>
        <button
          onClick={() => setActiveSubTab('agents')}
          style={{
            padding: '12px 4px',
            fontSize: '13px',
            fontWeight: 600,
            background: 'none',
            border: 'none',
            borderBottom: activeSubTab === 'agents' ? '2px solid #2563eb' : '2px solid transparent',
            color: activeSubTab === 'agents' ? '#2563eb' : '#64748b',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <Sparkles size={16} /> Email Agents ({workflows.length})
        </button>

        <button
          onClick={() => setActiveSubTab('accounts')}
          style={{
            padding: '12px 4px',
            fontSize: '13px',
            fontWeight: 600,
            background: 'none',
            border: 'none',
            borderBottom: activeSubTab === 'accounts' ? '2px solid #2563eb' : '2px solid transparent',
            color: activeSubTab === 'accounts' ? '#2563eb' : '#64748b',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <Server size={16} /> Connected Accounts ({accounts.length})
        </button>
      </div>

      {/* Main SubTab Content View */}
      <div className="emails-content-body" style={{ flex: 1, padding: '24px', overflowY: 'auto' }}>
        {activeSubTab === 'agents' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {/* Search Bar */}
            <div className="emails-search-container" style={{ display: 'flex', alignItems: 'center', gap: '10px', backgroundColor: '#ffffff', padding: '10px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', maxWidth: '400px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
              <Search size={16} style={{ color: '#64748b' }} />
              <input
                type="text"
                placeholder="Search Email Agents..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ background: 'none', border: 'none', color: '#0f172a', fontSize: '13px', outline: 'none', width: '100%' }}
              />
            </div>

            {/* Email Agents Grid Cards */}
            {filteredWorkflows.length === 0 ? (
              <div style={{ padding: '60px 20px', textAlign: 'center', backgroundColor: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(0,0,0,0.04)' }}>
                <Mail size={40} style={{ color: '#94a3b8', marginBottom: '12px' }} />
                <h4 style={{ margin: '0 0 6px 0', fontSize: '16px', color: '#0f172a' }}>No Email Agents Found</h4>
                <p style={{ margin: 0, fontSize: '13px', color: '#64748b', marginBottom: '16px' }}>Create your first Email Agent to automate lead extraction from IndiaMART or customer emails.</p>
                <button
                  onClick={handleCreateAgent}
                  style={{ padding: '8px 16px', fontSize: '12px', backgroundColor: '#2563eb', color: '#fff', border: 'none', borderRadius: '6px', fontWeight: 600, cursor: 'pointer' }}
                >
                  + Create Email Agent
                </button>
              </div>
            ) : (
              <div className="emails-grid-container" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '20px' }}>
                {filteredWorkflows.map((wf) => {
                  const isActive = wf.isActive || wf.status === 'Active';
                  const statusColor = isActive ? '#059669' : wf.status === 'Error' ? '#dc2626' : '#64748b';

                  return (
                    <div
                      key={wf._id}
                      className="emails-agent-card"
                      style={{
                        backgroundColor: '#ffffff',
                        border: '1px solid #e2e8f0',
                        borderRadius: '12px',
                        padding: '20px',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: '16px',
                        boxShadow: '0 2px 10px rgba(0,0,0,0.04)',
                        transition: 'transform 0.15s ease'
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                          <span style={{ fontSize: '11px', fontWeight: 600, padding: '2px 8px', borderRadius: '4px', backgroundColor: `${statusColor}18`, color: statusColor }}>
                            {wf.status || (isActive ? 'Active' : 'Paused')}
                          </span>
                          <span style={{ fontSize: '11px', color: '#64748b' }}>
                            Runs: {wf.executionCount || 0}
                          </span>
                        </div>

                        <h3 style={{ margin: '0 0 6px 0', fontSize: '15px', fontWeight: 600, color: '#0f172a' }}>
                          {wf.name}
                        </h3>
                        <p style={{ margin: 0, fontSize: '12px', color: '#64748b', lineHeight: 1.4 }}>
                          {wf.description || 'Email lead extraction & WhatsApp automation'}
                        </p>
                      </div>

                      {/* Workflow Flow Steps Preview Tags */}
                      <div className="emails-card-tags" style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '10px', backgroundColor: '#f0f9ff', border: '1px solid #bae6fd', padding: '3px 8px', borderRadius: '4px', color: '#0284c7', fontWeight: 500 }}>Mail Trigger</span>
                        <span style={{ fontSize: '10px', backgroundColor: '#f3e8ff', border: '1px solid #e9d5ff', padding: '3px 8px', borderRadius: '4px', color: '#7c3aed', fontWeight: 500 }}>Code JS</span>
                        <span style={{ fontSize: '10px', backgroundColor: '#f0fdf4', border: '1px solid #bbf7d0', padding: '3px 8px', borderRadius: '4px', color: '#16a34a', fontWeight: 500 }}>WhatsApp</span>
                        <span style={{ fontSize: '10px', backgroundColor: '#fff7ed', border: '1px solid #ffedd5', padding: '3px 8px', borderRadius: '4px', color: '#ea580c', fontWeight: 500 }}>Email Reply</span>
                      </div>

                      {/* Card Actions Footer */}
                      <div className="emails-card-footer" style={{ borderTop: '1px solid #f1f5f9', paddingTop: '14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <button
                          onClick={() => {
                            setSelectedWorkflow(wf);
                            setIsCanvasModalOpen(true);
                          }}
                          style={{
                            padding: '6px 14px',
                            fontSize: '12px',
                            backgroundColor: '#2563eb',
                            color: '#fff',
                            border: 'none',
                            borderRadius: '6px',
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px'
                          }}
                        >
                          <Edit size={14} /> Edit Canvas
                        </button>

                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            onClick={() => handleToggleActive(wf._id)}
                            title={isActive ? 'Pause Agent' : 'Activate Agent'}
                            style={{ padding: '6px', borderRadius: '6px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', color: isActive ? '#dc2626' : '#059669', cursor: 'pointer' }}
                          >
                            {isActive ? <Pause size={14} /> : <Play size={14} />}
                          </button>

                          <button
                            onClick={() => handleDuplicate(wf._id)}
                            title="Duplicate Agent"
                            style={{ padding: '6px', borderRadius: '6px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', color: '#64748b', cursor: 'pointer' }}
                          >
                            <Copy size={14} />
                          </button>

                          <button
                            onClick={() => handleDeleteWorkflow(wf._id)}
                            title="Delete Agent"
                            style={{ padding: '6px', borderRadius: '6px', backgroundColor: '#fef2f2', border: '1px solid #fca5a5', color: '#dc2626', cursor: 'pointer' }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Connected Email Accounts Tab */}
        {activeSubTab === 'accounts' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div className="emails-accounts-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: '0 0 4px 0', fontSize: '15px', color: '#0f172a' }}>Connected IMAP & SMTP Accounts</h3>
                <span style={{ fontSize: '12px', color: '#64748b' }}>Securely connect lead inboxes to trigger email agents and send responses.</span>
              </div>
              <button
                onClick={() => setIsAccountModalOpen(true)}
                className="emails-add-account-btn"
                style={{ padding: '8px 16px', fontSize: '12px', backgroundColor: '#0284c7', color: '#ffffff', fontWeight: 600, border: 'none', borderRadius: '6px', cursor: 'pointer' }}
              >
                + Add Connected Email Account
              </button>
            </div>

            {accounts.length === 0 ? (
              <div style={{ padding: '40px', textAlign: 'center', backgroundColor: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(0,0,0,0.04)' }}>
                <Server size={36} style={{ color: '#94a3b8', marginBottom: '10px' }} />
                <div style={{ fontSize: '14px', color: '#0f172a', marginBottom: '4px', fontWeight: 600 }}>No Connected Email Accounts</div>
                <div style={{ fontSize: '12px', color: '#64748b' }}>Connect your Gmail, Outlook, or custom IMAP inbox to monitor incoming lead emails.</div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {accounts.map((acc) => (
                  <div
                    key={acc._id}
                    className="emails-account-card"
                    style={{
                      backgroundColor: '#ffffff',
                      padding: '16px 20px',
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      boxShadow: '0 2px 6px rgba(0,0,0,0.03)'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                      <div style={{ width: '36px', height: '36px', borderRadius: '8px', backgroundColor: '#f0f9ff', border: '1px solid #bae6fd', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Mail size={18} style={{ color: '#0284c7' }} />
                      </div>
                      <div>
                        <div style={{ fontSize: '14px', fontWeight: 600, color: '#0f172a' }}>{acc.accountName}</div>
                        <div style={{ fontSize: '12px', color: '#64748b' }}>{acc.email} ({acc.provider})</div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                      <span style={{ fontSize: '11px', padding: '3px 8px', borderRadius: '4px', backgroundColor: '#dcfce7', color: '#15803d', fontWeight: 600 }}>
                        CONNECTED
                      </span>
                      <button
                        onClick={() => handleDeleteAccount(acc._id)}
                        style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '6px' }}
                        title="Remove Account"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modals Integration (lazy-mounted only when opened so @xyflow/react loads on demand) */}
      {isAccountModalOpen && (
        <Suspense fallback={null}>
          <EmailAccountModal
            isOpen={isAccountModalOpen}
            onClose={() => setIsAccountModalOpen(false)}
            token={token}
            API_BASE={API_BASE}
            showToastMsg={showToastMsg}
            onAccountAdded={fetchData}
          />
        </Suspense>
      )}

      {isCanvasModalOpen && (
        <Suspense fallback={null}>
          <EmailWorkflowCanvasModal
            isOpen={isCanvasModalOpen}
            onClose={() => setIsCanvasModalOpen(false)}
            workflow={selectedWorkflow}
            accounts={accounts}
            token={token}
            API_BASE={API_BASE}
            showToastMsg={showToastMsg}
            onSaved={fetchData}
          />
        </Suspense>
      )}

      {isLogsModalOpen && (
        <Suspense fallback={null}>
          <EmailExecutionLogsModal
            isOpen={isLogsModalOpen}
            onClose={() => setIsLogsModalOpen(false)}
            workflowId={selectedLogWfId}
            token={token}
            API_BASE={API_BASE}
          />
        </Suspense>
      )}

      {isGmailOpen && (
        <Suspense fallback={null}>
          <GmailInboxView
            isOpen={isGmailOpen}
            onClose={() => setIsGmailOpen(false)}
            token={token}
            API_BASE={API_BASE}
            showToastMsg={showToastMsg}
          />
        </Suspense>
      )}
    </div>
  );
};
