import React, { useState } from 'react';
import { X, Mail, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';
import { CustomDropdown } from '../CustomDropdown';

interface EmailAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  token: string;
  API_BASE: string;
  showToastMsg: (msg: string, type?: 'success' | 'error') => void;
  onAccountAdded: () => void;
}

export const EmailAccountModal: React.FC<EmailAccountModalProps> = ({
  isOpen,
  onClose,
  token,
  API_BASE,
  showToastMsg,
  onAccountAdded
}) => {
  const [accountName, setAccountName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [provider, setProvider] = useState<'IMAP/SMTP' | 'Gmail' | 'Outlook'>('Gmail');
  const [imapHost, setImapHost] = useState('imap.gmail.com');
  const [imapPort, setImapPort] = useState(993);
  const [imapSecure, setImapSecure] = useState(true);
  const [smtpHost, setSmtpHost] = useState('smtp.gmail.com');
  const [smtpPort, setSmtpPort] = useState(465);
  const [smtpSecure, setSmtpSecure] = useState(true);
  const [username] = useState('');

  const [isTesting, setIsTesting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  if (!isOpen) return null;

  const handleProviderChange = (p: 'IMAP/SMTP' | 'Gmail' | 'Outlook') => {
    setProvider(p);
    setTestResult(null);
    if (p === 'Gmail') {
      setImapHost('imap.gmail.com');
      setImapPort(993);
      setImapSecure(true);
      setSmtpHost('smtp.gmail.com');
      setSmtpPort(465);
      setSmtpSecure(true);
    } else if (p === 'Outlook') {
      setImapHost('outlook.office365.com');
      setImapPort(993);
      setImapSecure(true);
      setSmtpHost('smtp.office365.com');
      setSmtpPort(587);
      setSmtpSecure(false);
    }
  };

  const handleTestConnection = async () => {
    if (!email || !password) {
      showToastMsg('Please enter email and app password.', 'error');
      return;
    }
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await fetch(`${API_BASE}/emails/accounts/test`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          accountName,
          email,
          provider,
          imapHost,
          imapPort,
          imapSecure,
          smtpHost,
          smtpPort,
          smtpSecure,
          username: username || email,
          password
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Connection failed.');
      }
      setTestResult({ success: true, message: 'IMAP & SMTP connection successful!' });
      showToastMsg('IMAP & SMTP Connection test passed!', 'success');
    } catch (err: any) {
      setTestResult({ success: false, message: err.message });
      showToastMsg(err.message, 'error');
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountName || !email || !password) {
      showToastMsg('Account Name, Email, and App Password are required.', 'error');
      return;
    }
    setIsSaving(true);
    try {
      const res = await fetch(`${API_BASE}/emails/accounts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          accountName,
          email,
          provider,
          imapHost,
          imapPort,
          imapSecure,
          smtpHost,
          smtpPort,
          smtpSecure,
          username: username || email,
          password
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to save email account.');
      }

      showToastMsg('Email Account connected successfully!', 'success');
      onAccountAdded();
      onClose();
    } catch (err: any) {
      showToastMsg(err.message, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="account-modal-overlay"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.55)',
        backdropFilter: 'blur(6px)',
        zIndex: 10000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px'
      }}
      onClick={onClose}
    >
      <div
        className="account-modal-container"
        style={{
          width: '100%',
          maxWidth: '560px',
          backgroundColor: '#fbf9f5',
          border: '1px solid #cbd5e1',
          borderRadius: '16px',
          color: '#0f172a',
          overflow: 'hidden',
          boxShadow: '0 20px 40px rgba(0,0,0,0.15)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="account-modal-header"
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: '#ffffff'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '32px', height: '32px', borderRadius: '8px', backgroundColor: '#e0f2fe', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Mail size={18} style={{ color: '#0284c7' }} />
            </div>
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f382c' }}>Connect Email Account</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '4px', borderRadius: '6px' }}
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSave} className="account-modal-form" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
              Account Label / Name *
            </label>
            <input
              type="text"
              placeholder="e.g. IndiaMART Leads Email"
              value={accountName}
              onChange={(e) => setAccountName(e.target.value)}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: '6px',
                backgroundColor: '#ffffff',
                border: '1px solid #cbd5e1',
                color: '#0f172a',
                fontSize: '13px',
                boxSizing: 'border-box'
              }}
              required
            />
          </div>

          <div className="account-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                Provider Preset
              </label>
              <CustomDropdown
                value={provider}
                onChange={(e) => handleProviderChange(e.target.value as any)}
                options={[
                  { value: 'Gmail', label: 'Gmail / Google Workspace' }
                ]}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                Email Address *
              </label>
              <input
                type="email"
                placeholder="sales@yourcompany.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '6px',
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  color: '#0f172a',
                  fontSize: '13px',
                  boxSizing: 'border-box'
                }}
                required
              />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '4px', fontWeight: 600 }}>
              App Password / Password *
            </label>
            <input
              type="password"
              placeholder="e.g. 16-character Gmail App Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: '6px',
                backgroundColor: '#ffffff',
                border: '1px solid #cbd5e1',
                color: '#0f172a',
                fontSize: '13px',
                boxSizing: 'border-box'
              }}
              required
            />
            <span style={{ fontSize: '11px', color: '#64748b', marginTop: '6px', display: 'block' }}>
              For Gmail, use a 16-character <strong style={{ color: '#0284c7' }}>App Password</strong> generated from Google Account Security.
            </span>
          </div>

          {/* Advanced IMAP / SMTP Host Settings */}
          <div className="account-smtp-box" style={{ backgroundColor: '#ffffff', padding: '14px', borderRadius: '10px', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '10px', width: '100%', boxSizing: 'border-box' }}>
            <div style={{ fontSize: '12px', fontWeight: 700, color: '#0f172a' }}>IMAP (Incoming) & SMTP (Outgoing) Settings</div>
            <div className="account-smtp-row" style={{ display: 'grid', gridTemplateColumns: '1fr 75px auto', gap: '8px', alignItems: 'center', width: '100%', boxSizing: 'border-box' }}>
              <input
                type="text"
                placeholder="IMAP Host"
                value={imapHost}
                onChange={(e) => setImapHost(e.target.value)}
                style={{ padding: '8px 10px', borderRadius: '6px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', color: '#0f172a', fontSize: '12px', width: '100%', minWidth: 0, boxSizing: 'border-box' }}
              />
              <input
                type="number"
                placeholder="Port"
                value={imapPort}
                onChange={(e) => setImapPort(parseInt(e.target.value) || 993)}
                style={{ padding: '8px 10px', borderRadius: '6px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', color: '#0f172a', fontSize: '12px', width: '75px', minWidth: 0, boxSizing: 'border-box' }}
              />
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: '#475569', fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0 }}>
                <input type="checkbox" checked={imapSecure} onChange={(e) => setImapSecure(e.target.checked)} style={{ borderRadius: '4px' }} /> SSL/TLS
              </label>
            </div>
            <div className="account-smtp-row" style={{ display: 'grid', gridTemplateColumns: '1fr 75px auto', gap: '8px', alignItems: 'center', width: '100%', boxSizing: 'border-box' }}>
              <input
                type="text"
                placeholder="SMTP Host"
                value={smtpHost}
                onChange={(e) => setSmtpHost(e.target.value)}
                style={{ padding: '8px 10px', borderRadius: '6px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', color: '#0f172a', fontSize: '12px', width: '100%', minWidth: 0, boxSizing: 'border-box' }}
              />
              <input
                type="number"
                placeholder="Port"
                value={smtpPort}
                onChange={(e) => setSmtpPort(parseInt(e.target.value) || 465)}
                style={{ padding: '8px 10px', borderRadius: '6px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', color: '#0f172a', fontSize: '12px', width: '75px', minWidth: 0, boxSizing: 'border-box' }}
              />
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: '#475569', fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0 }}>
                <input type="checkbox" checked={smtpSecure} onChange={(e) => setSmtpSecure(e.target.checked)} style={{ borderRadius: '4px' }} /> SSL/TLS
              </label>
            </div>
          </div>

          {testResult && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: '6px',
                fontSize: '12px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                backgroundColor: testResult.success ? '#d1fae5' : '#fee2e2',
                color: testResult.success ? '#059669' : '#dc2626',
                border: `1px solid ${testResult.success ? '#a7f3d0' : '#fca5a5'}`,
                fontWeight: 600
              }}
            >
              {testResult.success ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              {testResult.message}
            </div>
          )}

          {/* Footer Actions */}
          <div className="account-footer-actions" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '10px' }}>
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={isTesting}
              style={{
                padding: '8px 14px',
                fontSize: '12px',
                backgroundColor: '#ffffff',
                color: '#0f172a',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontWeight: 600
              }}
            >
              {isTesting ? <RefreshCw className="spin" size={14} /> : <Mail size={14} />}
              {isTesting ? 'Testing IMAP & SMTP...' : 'Test Connection'}
            </button>

            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: '8px 14px',
                  fontSize: '12px',
                  backgroundColor: 'transparent',
                  color: '#64748b',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontWeight: 600
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                style={{
                  padding: '8px 16px',
                  fontSize: '12px',
                  backgroundColor: '#2563eb',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '6px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                {isSaving ? 'Connecting...' : 'Connect Account'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
